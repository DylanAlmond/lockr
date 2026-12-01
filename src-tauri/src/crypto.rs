use crate::VaultError;
use aes_gcm::{
    aead::{Aead, KeyInit},
    Aes256Gcm, Nonce,
};
use argon2::password_hash::rand_core::{OsRng, RngCore};
use argon2::{Argon2, Params, Version};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use zeroize::{Zeroize, Zeroizing};

pub const SALT_LEN: usize = 32;
pub const NONCE_LEN: usize = 12;

/// Envelope tag written ahead of the salt: `"LKRV" ‖ version`. A blob without
/// it predates the tag and stays readable. See `docs/adr/0004-tag-the-blob-envelope.md`.
pub const ENVELOPE_MAGIC: [u8; 4] = *b"LKRV";
pub const ENVELOPE_VERSION: u8 = 2;

const ENVELOPE_HEADER_LEN: usize = ENVELOPE_MAGIC.len() + 1;

/// Argon2id parameters, recorded in `docs/security/crypto-inventory.md`.
/// Argon2id v0x13, m=64 MiB, t=3, p=4, 32-byte output.
pub const ARGON2_M_COST: u32 = 64 * 1024;
pub const ARGON2_T_COST: u32 = 3;
pub const ARGON2_P_COST: u32 = 4;
pub const KEY_LEN: usize = 32;

fn argon2_params() -> Result<Params, VaultError> {
    Params::new(ARGON2_M_COST, ARGON2_T_COST, ARGON2_P_COST, Some(KEY_LEN))
        .map_err(|e| VaultError::Encryption(e.to_string()))
}

/// A derived 256-bit master key. Held in memory only while the vault is
/// unlocked. Automatically zeroized when dropped.
pub struct MasterKey(Zeroizing<[u8; 32]>);

impl MasterKey {
    #[inline]
    pub fn as_bytes(&self) -> &[u8; 32] {
        &self.0
    }
}

/// Generates a cryptographically random salt for a new vault.
pub fn generate_salt() -> [u8; SALT_LEN] {
    let mut salt = [0u8; SALT_LEN];
    OsRng.fill_bytes(&mut salt);
    salt
}

/// Derives a MasterKey from master password + secret key + salt.
/// This is an expensive Argon2id call — should be called once per vault
pub fn derive_master_key(
    master_password: &str,
    secret_key: &[u8],
    salt: &[u8],
) -> Result<MasterKey, VaultError> {
    let mut combined = Vec::with_capacity(master_password.len() + secret_key.len());
    combined.extend_from_slice(master_password.as_bytes());
    combined.extend_from_slice(secret_key);

    let params = argon2_params()?;

    let argon2 = Argon2::new(argon2::Algorithm::Argon2id, Version::V0x13, params);

    let mut key = Zeroizing::new([0u8; 32]);
    argon2
        .hash_password_into(&combined, salt, key.as_mut_slice())
        .map_err(|e| VaultError::Encryption(e.to_string()))?;

    // Wipe the combined bytes from memory immediately
    combined.zeroize();

    Ok(MasterKey(key))
}

/// Turns a master password into a 256-bit key (old)
pub fn derive_key(master_password: &str, salt: &[u8]) -> Result<[u8; 32], VaultError> {
    let params = argon2_params()?;

    let argon2 = Argon2::new(argon2::Algorithm::Argon2id, Version::V0x13, params);

    let mut key = [0u8; 32];
    argon2
        .hash_password_into(master_password.as_bytes(), salt, &mut key)
        .map_err(|e| VaultError::Encryption(e.to_string()))?;

    Ok(key)
}

/// Writes the envelope: `"LKRV" ‖ version ‖ salt ‖ nonce ‖ ciphertext`,
/// Base64-encoded.
fn encode_envelope(
    salt: &[u8; SALT_LEN],
    nonce: &[u8; NONCE_LEN],
    ciphertext: &[u8],
) -> String {
    let mut combined =
        Vec::with_capacity(ENVELOPE_HEADER_LEN + SALT_LEN + NONCE_LEN + ciphertext.len());
    combined.extend_from_slice(&ENVELOPE_MAGIC);
    combined.push(ENVELOPE_VERSION);
    combined.extend_from_slice(salt);
    combined.extend_from_slice(nonce);
    combined.extend_from_slice(ciphertext);

    BASE64.encode(&combined)
}

/// Encrypts plaintext using an already-derived MasterKey.
/// Format: `"LKRV" ‖ version ‖ salt(32) ‖ nonce(12) ‖ ciphertext` → Base64
pub fn encrypt_with_key(
    key: &MasterKey,
    salt: &[u8; SALT_LEN],
    plaintext: &[u8],
) -> Result<String, VaultError> {
    let cipher = Aes256Gcm::new_from_slice(key.as_bytes())
        .map_err(|e| VaultError::Encryption(e.to_string()))?;

    let mut nonce_bytes = [0u8; NONCE_LEN];
    OsRng.fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::try_from(nonce_bytes.as_slice())
        .map_err(|e| VaultError::Encryption(e.to_string()))?;

    let ciphertext = cipher
        .encrypt(&nonce, plaintext)
        .map_err(|e| VaultError::Encryption(e.to_string()))?;

    Ok(encode_envelope(salt, &nonce_bytes, &ciphertext))
}

/// A decoded blob, split into its fields. The salt is copied out so callers
/// can cache it; the rest borrows the decoded buffer.
struct Envelope<'a> {
    salt: [u8; SALT_LEN],
    nonce: &'a [u8],
    ciphertext: &'a [u8],
}

/// Splits a decoded blob into salt, nonce and ciphertext, dispatching on the
/// envelope tag. A blob without the tag predates it and keeps the original
/// `salt ‖ nonce ‖ ciphertext` layout, so existing vaults still open; the next
/// save writes the tagged form.
fn split_envelope(combined: &[u8]) -> Result<Envelope<'_>, VaultError> {
    let body = match combined.strip_prefix(ENVELOPE_MAGIC.as_slice()) {
        Some(tagged) => {
            let (version, body) = tagged
                .split_first()
                .ok_or_else(|| VaultError::Decryption("Data too short".into()))?;
            if *version != ENVELOPE_VERSION {
                return Err(VaultError::Decryption("Unsupported envelope version".into()));
            }
            body
        }
        None => combined,
    };

    if body.len() < SALT_LEN + NONCE_LEN {
        return Err(VaultError::Decryption("Data too short".into()));
    }

    let mut salt = [0u8; SALT_LEN];
    salt.copy_from_slice(&body[..SALT_LEN]);

    Ok(Envelope {
        salt,
        nonce: &body[SALT_LEN..SALT_LEN + NONCE_LEN],
        ciphertext: &body[SALT_LEN + NONCE_LEN..],
    })
}

/// Decrypts one envelope with a raw key. Shared by the password and cached-key
/// paths so the AEAD choice and its error mapping live in one place.
fn open_envelope(key: &[u8], envelope: &Envelope<'_>) -> Result<Vec<u8>, VaultError> {
    let nonce = Nonce::try_from(envelope.nonce)
        .map_err(|e| VaultError::Encryption(e.to_string()))?;

    let cipher =
        Aes256Gcm::new_from_slice(key).map_err(|e| VaultError::Decryption(e.to_string()))?;

    cipher
        .decrypt(&nonce, envelope.ciphertext)
        .map_err(|_| VaultError::AuthenticationFailed)
}

/// Decrypts a Base64 payload using an already-derived MasterKey.
/// Returns `(plaintext, salt)` so the caller can cache the salt for
/// future `encrypt_with_key` calls.
pub fn decrypt_with_key(
    key: &MasterKey,
    encrypted_b64: &str,
) -> Result<(Vec<u8>, [u8; SALT_LEN]), VaultError> {
    let combined = BASE64
        .decode(encrypted_b64)
        .map_err(|e| VaultError::Decryption(e.to_string()))?;

    let envelope = split_envelope(&combined)?;

    Ok((open_envelope(key.as_bytes(), &envelope)?, envelope.salt))
}

/// Extracts just the salt from an encrypted payload without decrypting.
/// Used at unlock time to derive the MasterKey before decryption.
pub fn extract_salt(encrypted_b64: &str) -> Result<[u8; SALT_LEN], VaultError> {
    let combined = BASE64
        .decode(encrypted_b64)
        .map_err(|e| VaultError::Decryption(e.to_string()))?;

    Ok(split_envelope(&combined)?.salt)
}

/// Encrypts plaintext bytes, returns a Base64 string
pub fn encrypt(master_password: &str, plaintext: &[u8]) -> Result<String, VaultError> {
    let mut salt = [0u8; SALT_LEN];
    OsRng.fill_bytes(&mut salt);

    let key = derive_key(master_password, &salt)?;

    let cipher =
        Aes256Gcm::new_from_slice(&key).map_err(|e| VaultError::Encryption(e.to_string()))?;

    let mut nonce_bytes = [0u8; NONCE_LEN];
    OsRng.fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::try_from(nonce_bytes.as_slice())
        .map_err(|e| VaultError::Encryption(e.to_string()))?;

    let ciphertext = cipher
        .encrypt(&nonce, plaintext)
        .map_err(|e| VaultError::Encryption(e.to_string()))?;

    Ok(encode_envelope(&salt, &nonce_bytes, &ciphertext))
}

/// Decrypts a Base64 string back to plaintext bytes
pub fn decrypt(master_password: &str, encrypted_b64: &str) -> Result<Vec<u8>, VaultError> {
    let combined = BASE64
        .decode(encrypted_b64)
        .map_err(|e| VaultError::Encryption(e.to_string()))?;

    let envelope = split_envelope(&combined)?;

    let key = derive_key(master_password, &envelope.salt)?;

    open_envelope(&key, &envelope)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_encrypt_decrypt_roundtrip() {
        let password = "my-super-secret-master-password";
        let secret_data = b"{\"username\": \"admin\", \"password\": \"hunter2\"}";

        let encrypted = encrypt(password, secret_data).unwrap();
        assert!(encrypted.is_ascii());

        let decrypted = decrypt(password, &encrypted).unwrap();
        assert_eq!(secret_data.to_vec(), decrypted);
    }

    #[test]
    fn test_wrong_password_fails() {
        let password = "correct-password";
        let wrong_password = "wrong-password";
        let secret_data = b"secret stuff";

        let encrypted = encrypt(password, secret_data).unwrap();
        let result = decrypt(wrong_password, &encrypted);

        assert!(result.is_err());
        assert!(matches!(result, Err(VaultError::AuthenticationFailed)));
    }

    #[test]
    fn test_master_key_roundtrip() {
        let mp = "my_master_password";
        let sk = [42u8; 32];
        let salt = generate_salt();
        let secret_data = b"Super secret vault data";

        // Derive key once (expensive)
        let key = derive_master_key(mp, &sk, &salt).unwrap();

        // Encrypt with cached key (fast)
        let encrypted = encrypt_with_key(&key, &salt, secret_data).unwrap();

        // Decrypt with cached key (fast)
        let (decrypted, extracted_salt) = decrypt_with_key(&key, &encrypted).unwrap();

        assert_eq!(secret_data.to_vec(), decrypted);
        assert_eq!(salt, extracted_salt);
    }

    #[test]
    fn test_envelope_carries_magic_and_version() {
        // rust:format-version — every save writes the tagged envelope.
        let encrypted = encrypt("envelope-password", b"payload").unwrap();
        let raw = BASE64.decode(&encrypted).unwrap();

        assert_eq!(&raw[..4], b"LKRV", "the blob must start with the magic");
        assert_eq!(raw[4], 2, "the current envelope version");
        assert_eq!(
            raw.len(),
            5 + SALT_LEN + NONCE_LEN + 7 + 16,
            "header + salt + nonce + ciphertext + tag"
        );
    }

    #[test]
    fn test_unknown_envelope_version_is_rejected() {
        // rust:format-version — an unimplemented version is refused, not guessed.
        let password = "envelope-password";
        let mut raw = BASE64.decode(encrypt(password, b"payload").unwrap()).unwrap();
        raw[4] = 9; // a version this build does not implement

        let error = decrypt(password, &BASE64.encode(&raw)).unwrap_err();

        assert!(
            matches!(error, VaultError::Decryption(_)),
            "an unknown envelope version must be refused, not guessed: {error:?}"
        );
        assert_eq!(error.to_string(), "Decryption failed", "generic over IPC");
    }

    #[test]
    fn test_untagged_blob_decrypts_and_yields_its_salt() {
        // rust:format-version — a blob written before the tag still opens.
        // Format: salt ‖ nonce ‖ ciphertext, as the app wrote it before #97.
        let password = "legacy-password";
        let plaintext = b"legacy payload";
        let salt = [7u8; SALT_LEN];
        let nonce_bytes = [9u8; NONCE_LEN];

        let key = derive_key(password, &salt).unwrap();
        let cipher = Aes256Gcm::new_from_slice(&key).unwrap();
        let nonce = Nonce::try_from(nonce_bytes.as_slice()).unwrap();
        let ciphertext = cipher.encrypt(&nonce, &plaintext[..]).unwrap();

        let mut raw = Vec::new();
        raw.extend_from_slice(&salt);
        raw.extend_from_slice(&nonce_bytes);
        raw.extend_from_slice(&ciphertext);
        let legacy = BASE64.encode(&raw);

        assert_eq!(decrypt(password, &legacy).unwrap(), plaintext);
        assert_eq!(extract_salt(&legacy).unwrap(), salt);
    }

    #[test]
    fn test_extract_salt_matches() {
        let mp = "test_password";
        let sk = [99u8; 32];
        let salt = generate_salt();
        let key = derive_master_key(mp, &sk, &salt).unwrap();

        let encrypted = encrypt_with_key(&key, &salt, b"data").unwrap();

        let extracted = extract_salt(&encrypted).unwrap();
        assert_eq!(salt, extracted);
    }

    #[test]
    fn test_different_salts_produce_different_keys() {
        let mp = "my_master_password";
        let sk = [42u8; 32];
        let salt1 = generate_salt();
        let salt2 = generate_salt();

        let key1 = derive_master_key(mp, &sk, &salt1).unwrap();
        let key2 = derive_master_key(mp, &sk, &salt2).unwrap();

        assert_ne!(
            key1.as_bytes(),
            key2.as_bytes(),
            "Different salts must produce different keys"
        );
    }

    #[test]
    fn test_fresh_nonce_each_encryption() {
        let mp = "test";
        let sk = [0u8; 32];
        let salt = generate_salt();
        let key = derive_master_key(mp, &sk, &salt).unwrap();

        let enc1 = encrypt_with_key(&key, &salt, b"same data").unwrap();
        let enc2 = encrypt_with_key(&key, &salt, b"same data").unwrap();

        // Same plaintext + same key, but different nonce → different ciphertext
        assert_ne!(enc1, enc2, "Each encryption must use a fresh nonce");

        // Both should decrypt back to the same plaintext
        let (dec1, _) = decrypt_with_key(&key, &enc1).unwrap();
        let (dec2, _) = decrypt_with_key(&key, &enc2).unwrap();
        assert_eq!(dec1, dec2);
    }

    #[test]
    fn rust_crypto_attrs_match_the_inventory() {
        // rust:crypto-attrs — configuration facts, not cryptanalysis
        // (`docs/security/crypto-inventory.md`).
        let params = argon2_params().unwrap();
        assert_eq!(params.m_cost(), 64 * 1024, "Argon2id m=64 MiB");
        assert_eq!(params.t_cost(), 3, "Argon2id t=3");
        assert_eq!(params.p_cost(), 4, "Argon2id p=4");
        assert_eq!(params.output_len(), Some(32), "32-byte output");

        // The AEAD is AES-256-GCM: it accepts a 32-byte key and rejects a
        // 16-byte one (AES-128), and appends a 16-byte tag.
        assert!(Aes256Gcm::new_from_slice(&[0u8; KEY_LEN]).is_ok());
        assert!(Aes256Gcm::new_from_slice(&[0u8; 16]).is_err());

        // OsRng produces a fresh 32-byte salt and a fresh 12-byte nonce per
        // call, so equal plaintexts never repeat a (key, nonce) pair.
        let salt_a = generate_salt();
        let salt_b = generate_salt();
        assert_eq!(salt_a.len(), SALT_LEN);
        assert_ne!(salt_a, salt_b, "each salt must be fresh");

        let key = derive_master_key("pw", &[7u8; 32], &salt_a).unwrap();
        let enc_a = encrypt_with_key(&key, &salt_a, b"five!").unwrap();
        let enc_b = encrypt_with_key(&key, &salt_a, b"five!").unwrap();
        assert_ne!(enc_a, enc_b, "each nonce must be fresh");

        let raw = BASE64.decode(enc_a).unwrap();
        assert_eq!(raw.len(), 5 + SALT_LEN + NONCE_LEN + 5 + 16);
    }
}
