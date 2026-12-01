# Cryptographic inventory

What Lockr uses, with what parameters, and where. Decision record for F-22.
The correctness of these primitives is not assessed here; the parameters and
uses are.

## 1. Primitives

| Primitive | Parameters | Where | Purpose |
|---|---|---|---|
| Argon2id (v0x13) | m = 64 MiB, t = 3, p = 4, 32-byte output; 32-byte salt | `crypto.rs` `argon2_params` (used by `derive_master_key`) | Derive a vault master key from `master password ‖ secret key` |
| Argon2id (v0x13) | Same parameters; 32-byte salt | `crypto.rs` `derive_key` | Derive the profile key that wraps the secret key (`(old)` in the comment, but live) |
| AES-256-GCM | 256-bit key, 12-byte random nonce, 128-bit tag | `crypto.rs` `encrypt` / `decrypt` | Encrypt the 32-byte secret key in the user profile |
| AES-256-GCM | 256-bit key, 12-byte random nonce, 128-bit tag | `crypto.rs` `encrypt_with_key` / `decrypt_with_key` | Encrypt the vault blob with the cached master key |
| OS CSPRNG (`OsRng`) | 32 bytes / 12 bytes | `crypto.rs`, `user_manager.rs` | Salt, nonce and secret key generation |
| `zeroize` | — | `MasterKey` (`Zeroizing<[u8; 32]>`), cached password/key, secret key copies | Drop key material on lock/logout; renderer strings cannot be zeroized |

There is no other cryptography: no hashing for integrity outside GCM, no
signatures, no key exchange, no network TLS.

## 2. Key hierarchy

```
master password ─┐
secret key ──────┼─ Argon2id(…, vault salt) ─→ vault master key ─→ AES-256-GCM(vault blob)
                 ┘

master password ─── Argon2id(…, profile salt) ─→ profile key ─→ AES-256-GCM(secret key)
```

- The secret key is random per user and stored only encrypted under the master
  password.
- A vault's salt is random per vault; the profile's salt is random per profile.
- The vault master key is cached in RAM while the vault is unlocked and
  zeroized when it is locked.

## 3. Vault and profile file format

`Base64("LKRV" ‖ version(1) ‖ salt(32) ‖ nonce(12) ‖ ciphertext)`

The magic and the version byte are the envelope tag: the only plaintext in the
file. Version `2` is AES-256-GCM with the salt and nonce lengths above.
`split_envelope` accepts that version and refuses any other rather than
guessing, so a future cipher can be added as a new version without ambiguity.
Nothing is dispatched to a second cipher today; the point is that the selector
is outside the ciphertext, which `schema_version` — inside it — can never be.
This reverses the earlier decision to rely on schema migration alone (ADR-0004).

A file written before the tag has no magic and keeps the original
`salt(32) ‖ nonce(12) ‖ ciphertext` layout. The reader falls back to it, and the
next save writes the tagged form. A read never rewrites the vault file itself;
a payload that still needs a schema migration does take its `.vault.OLD` backup
at unlock, as ADR-0001 specifies, independently of the envelope.

The fallback has one ambiguity worth recording: a pre-tag blob whose random salt
begins with `LKRV` followed by `0x02` would be read as a tagged blob and fail
authentication — a 2⁻⁴⁰ chance per file. That is the price of not carrying a
tag in the old format.

The reverse direction is not supported: a build from before the tag reads the
magic as salt, derives the wrong key and reports a wrong password. The file is
intact, but downgrading is one-way for any vault that has been saved
(`release-verification.md` §1, *Format compatibility*).

The decrypted payload carries a `schema_version` (currently 2), which describes
the JSON, not the envelope.

## 4. Parameters and rationale

- Argon2id at m = 64 MiB, t = 3, p = 4 is above the OWASP minimum
  (m = 19 MiB, t = 2, p = 1). Each vault unlock pays this once; further saves
  use the cached key.
- AES-256-GCM is an approved AEAD mode. A fresh 12-byte nonce is generated for
  every encryption, including every save.
- `OsRng` is the only randomness source for values that must be unguessable.

## 5. Checks

`static:deps-crypto` asserts that `argon2` and `aes-gcm` resolve in
`src-tauri/Cargo.lock`. The parameter values are asserted by `rust:crypto-attrs`,
implemented as `crypto::tests::rust_crypto_attrs_match_the_inventory`.

The envelope is pinned by `test_envelope_carries_magic_and_version`; the legacy
format and unknown-version handling by
`test_untagged_blob_decrypts_and_yields_its_salt` and
`test_unknown_envelope_version_is_rejected`; the no-rewrite-on-read rule and the
save-side upgrade by
`vault_manager::tests::test_untagged_vault_opens_untouched_and_upgrades_on_save`
(`rust:format-version`).
