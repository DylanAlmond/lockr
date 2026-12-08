//! Compliance checks for the cryptographic parameters.
//!
//! This pins the values the audit names. It is a source assertion, not
//! cryptanalysis; correctness of the scheme remains ADR-0001's authority.

const CRYPTO: &str = include_str!("../src/crypto.rs");

/// rust:crypto-attrs — Argon2id v0x13 at m=64 MiB, t=3, p=4; AES-256-GCM with
/// a 12-byte nonce and a 32-byte salt.
#[test]
fn rust_crypto_attrs_pin_the_audited_parameters() {
    assert!(CRYPTO.contains("Argon2id"), "Argon2id is not the configured algorithm");
    assert!(CRYPTO.contains("Version::V0x13"), "Argon2 version is not v0x13");
    assert!(CRYPTO.contains("64 * 1024"), "Argon2 memory cost is not 64 MiB");
    assert!(
        CRYPTO.contains("3,         // 3 iterations"),
        "Argon2 time cost is not 3"
    );
    assert!(
        CRYPTO.contains("4,         // 4 threads"),
        "Argon2 parallelism is not 4"
    );
    assert!(CRYPTO.contains("Aes256Gcm"), "AES-256-GCM is not the AEAD");
    assert!(CRYPTO.contains("NONCE_LEN: usize = 12"), "nonce is not 12 bytes");
    assert!(CRYPTO.contains("SALT_LEN: usize = 32"), "salt is not 32 bytes");
}
