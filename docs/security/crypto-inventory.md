# Cryptographic inventory

F-22 / ASVS 11.1.2 and 11.2.2. This is the inventory the audit asked for: every key, algorithm,
parameter, use and storage location, plus the envelope choice and its consequences. It is a
configuration and usage record, not cryptanalysis. Vault-format correctness remains ADR-0001's
authority.

Source of truth: `src-tauri/src/crypto.rs`, `src-tauri/src/user_manager.rs`,
`src-tauri/src/vault_manager.rs` and `src-tauri/src/models.rs`. The parameter values are pinned by
`rust:crypto-attrs` (`src-tauri/tests/compliance_crypto.rs`); the format version by
`rust:format-version`.

## 1. Key hierarchy

Lockr has no server and no key escrow. A profile's secret key is wrapped under a key derived from
the master password alone, and each vault is encrypted under a key derived from the master password
and that secret key.

```
master password (A1) ──┐
                       ├─ Argon2id(profile salt) ─→ profile wrapping key ─→ AES-256-GCM
profile salt (32 B) ───┘                                                        │
                                                                                ▼
                                                              encrypted_secret_key in <user>.json
                                                                                │
                                                                      decrypt at login
                                                                                ▼
                                                                       secret key (A2, 32 B)

master password (A1) ──┐
secret key (A2, 32 B) ─┼─ Argon2id(vault salt) ─→ vault master key (32 B) ─→ AES-256-GCM
vault salt (32 B) ─────┘                                                          │
                                                                                  ▼
                                                                       <vault-id>.vault
```

The secret key is therefore **offline-guessing material** (A2): an attacker with a profile file can
attack the master password against the wrapped key. It is never sent over IPC; `SafeUser` omits it
(F-30).

## 2. Keys

| Key | Size | Origin | Stored where | Lifetime | Zeroized |
|---|---|---|---|---|---|
| Master password (A1) | User-chosen; 12–1024 characters by policy | User input | Never stored | Entered at register/login/re-auth | Cached copy in `ManagerState` is `zeroize`d on every session teardown |
| Secret key (A2) | 32 bytes (256 bits) | `OsRng` at registration | Encrypted in `<user-id>.json` as `encrypted_secret_key` | Decrypted at login; cached for the session | Decrypted copy is `zeroize`d on teardown; the transient generation buffer is zeroized immediately |
| Profile wrapping key | 32 bytes (256 bits) | `Argon2id(master password, profile salt)` | Never stored | Only while wrapping/unwrapping the secret key | Not explicitly; a plain `[u8; 32]` dropped after use (see §6) |
| Vault master key | 32 bytes (256 bits) | `Argon2id(master password ‖ secret key, vault salt)` | Never stored | Held in `MasterKey(Zeroizing<[u8; 32]>)` while the vault is unlocked | Dropped when the vault locks; `Zeroizing` zeroizes it |
| Profile salt | 32 bytes (256 bits) | `OsRng` at registration | Prefix of `encrypted_secret_key` | Life of the profile | n/a — public value |
| Vault salt | 32 bytes (256 bits) | `OsRng` at vault creation | Prefix of every vault ciphertext | Life of the vault | n/a — public value |
| AES-GCM nonce (profile) | 12 bytes (96 bits) | `OsRng` per wrap | Prefix of `encrypted_secret_key` | One ciphertext | n/a — public value |
| AES-GCM nonce (vault) | 12 bytes (96 bits) | `OsRng` per save | Prefix of each vault ciphertext | One save | n/a — public value |

There is no per-item key, no per-field key, no key-encryption key beyond the profile wrapping key,
and no password-derived verifier stored separately. The AES-GCM tag is the only password check.

## 3. Algorithms and parameters

| Purpose | Algorithm | Parameters | Implementation |
|---|---|---|---|
| Password KDF | Argon2id, version `0x13` | memory 64 MiB, iterations 3, parallelism 4, output 32 bytes | `argon2` 0.5 (`static:deps-crypto`) |
| Authenticated encryption | AES-256-GCM | 256-bit key, 96-bit nonce, 128-bit tag, no additional authenticated data | `aes-gcm` 0.11 (`static:deps-crypto`) |
| Randomness | OS CSPRNG | 32-byte salt, 12-byte nonce, 32-byte secret key | `OsRng` via `argon2`'s `rand_core` |
| Clipboard compare-and-clear | BLAKE2s | Unkeyed digest of the copied value, used only for equality | `blake2` 0.10 (`src-tauri/src/clipboard.rs`) |
| Memory scrubbing (Rust) | `zeroize` | Keys, cached password, secret fields | `zeroize` crate |

No MD5, SHA-1, ECB, CBC or unauthenticated mode is used. There is no TLS surface because the
shipped app makes no network call; see `security-level.md` §4.1.

## 4. File formats

Both formats are Base64 (standard alphabet, padded) over the same byte layout:

```
base64( salt[32] ‖ nonce[12] ‖ ciphertext ‖ tag[16] )
```

| File | Plaintext | Salt | Nonce | Re-encryption |
|---|---|---|---|---|
| `<vault-id>.vault` | JSON `Vault` (items, per-field secrets, `schema_version`) | Fresh per vault; reused for every save | Fresh per save | Same salt, new nonce each save |
| `encrypted_secret_key` in `<user-id>.json` | 32-byte secret key | Fresh per wrap | Fresh per wrap | No password-change path in 1.2.0 |

The vault salt is part of every vault ciphertext rather than a separate header file. `unlock_vault`
extracts it before deriving the key (`extract_salt`), then derives once and decrypts.

### No per-file algorithm identifier

`Vault.schema_version` is inside the encrypted JSON, not the outer format. The file carries no
algorithm or KDF identifier. A cipher, KDF or parameter change therefore requires a schema-version
migration (ADR-0001), not a per-file tag. This is a deliberate choice: the format is fixed for a
schema generation, and the version lets the app migrate on unlock. It is recorded here and in the
checklist so a reviewer can find it (ASVS 11.2.2).

## 5. Envelope choice

Lockr uses a **single symmetric data key per vault, derived directly from the master password and
secret key** — not a two-level data-key/key-wrapping-key envelope for vault contents. The profile
provides the only wrapping step: the secret key is wrapped under a password-derived key so that a
correct master password can recover it.

Consequences, stated rather than hidden:

- **One KDF per vault per unlock.** Argon2id runs once when a vault is created or unlocked; saves use
  the cached vault master key.
- **Password change is not a re-wrap.** Because the vault key includes the secret key and the vault
  salt, changing the master password would require re-wrapping the secret key and re-encrypting every
  vault. Lockr 1.2.0 has no password-change command; if one is added it must do both atomically.
- **A stolen profile plus a stolen vault is enough for an offline attack** once the master password
  is guessed. The secret key raises the work but is not an independent second factor (6.3.3
  deviation, `security-level.md` §4.2).
- **Nonce reuse is avoided by randomness, not a counter.** Each save draws a fresh 96-bit nonce from
  `OsRng`; the same salt is reused with a new nonce. This is the standard random-nonce construction
  for AES-GCM within the 2^32-message safety margin; the vault is written rarely.
- **No key rotation.** There is no rekey command and no scheduled rotation.

## 6. Non-encryption primitives

- **Secret-field zeroization.** `SecretField` and `ItemSecrets` implement `Zeroize`/`ZeroizeOnDrop`,
  so decrypted secret values are scrubbed when dropped. The cached master password, the vault master
  key (via `MasterKey(Zeroizing<[u8; 32]>)`) and the combined password‖key buffer are zeroized.
- **Not every buffer is scrubbed.** The profile wrapping key is a plain `[u8; 32]` returned by
  `derive_key` and is dropped, not explicitly zeroized; the decrypted vault JSON buffer and the
  in-memory `Vault` metadata are also dropped rather than scrubbed. This is a bounded-lifetime
  caveat, not a claim of complete memory erasure; a future hardening pass should wrap those buffers.
  The renderer's limitation is separate and stricter (R-S7).
- **Clipboard digest.** BLAKE2s is not a password hash or an authentication control. It lets the core
  compare the current clipboard with the value it copied without storing that value, so the
  30-second compare-and-clear can avoid clobbering later user content (`secret-lifetime.md` R-S4).
- **UUIDs.** Item, vault and user identifiers are random v4 UUIDs used as names and path components;
  they are not keys and are parsed before any path use (`rust:uuid-traversal`).

## 7. Verification

| Claim | Evidence |
|---|---|
| Argon2id v0x13, m=64 MiB, t=3, p=4, 32-byte output | `rust:crypto-attrs` (`src-tauri/tests/compliance_crypto.rs`) |
| AES-256-GCM, 12-byte nonce, 32-byte salt | `rust:crypto-attrs`; `crypto::tests::test_fresh_nonce_each_encryption` |
| Fresh nonce per encryption | `crypto::tests::test_fresh_nonce_each_encryption` |
| Salt is part of the payload and recovered on unlock | `crypto::tests::test_extract_salt_matches`; `vault_manager.rs` `unlock_vault` |
| Wrong password fails authentication | `crypto::tests::test_wrong_password_fails` |
| `schema_version` is written | `rust:format-version` (`src-tauri/tests/compliance_models.rs`) |
| Approved crates are resolved | `static:deps-crypto` |
| Secret key stays in Rust | `rust:secret-surface` (`src-tauri/tests/compliance_models.rs`); `SafeUser` omits `encrypted_secret_key` |
| No external TLS surface | `static:bundle-external-hosts`; `security-level.md` §4.1 |

`rust:crypto-attrs` is a source pin of the audited parameters, not cryptanalysis. Correctness of the
scheme and its migration path remains ADR-0001's authority.
