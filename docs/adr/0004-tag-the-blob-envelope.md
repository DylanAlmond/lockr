# ADR-0004: Tag the blob envelope with a format version

- **Status:** Accepted
- **Date:** 2026-12-01
- **Deciders:** DylanAlmond

## Context

Audit row 11.2.2 asks that algorithms can be swapped. Vault and profile blobs were
`Base64(salt(32) ‖ nonce(12) ‖ ciphertext)` with AES-256-GCM implied by position, and the only
version stamp was `schema_version` — inside the ciphertext, where it cannot select a cipher, because
decrypting is what you would need it for.

`crypto-inventory.md` recorded that absence as deliberate: a cipher change is a schema migration, not a
per-file tag. That holds only while there is exactly one cipher and the app is the only reader. It
leaves a future swap with no way to tell an old file from a corrupt one.

## Decision

### 1. A magic and a version byte, outside the ciphertext

A blob is now `Base64("LKRV" ‖ version(1) ‖ salt(32) ‖ nonce(12) ‖ ciphertext)`. Version `2` means
AES-256-GCM with those salt and nonce lengths. The reader accepts `2` and refuses any other version
rather than guessing, so a future cipher is a new version plus a dispatch branch, not a migration.

### 2. A four-byte magic, not a bare version byte

`"LKRV"` is checked before the version byte. A bare version byte would collide with the first salt
byte of about 1 in 256 pre-tag files, which would then be misparsed and fail to open. Five fixed
leading bytes make the fallback collision probability 2⁻⁴⁰ per file.

### 3. The old layout is read, never written

A blob without the magic is treated as the pre-tag layout and decrypts as before. A read does not
rewrite the vault file; the next save writes the tagged form. There is no eager migration pass, so
in-place rollback keeps working exactly as before.

### 4. One envelope for vaults and profiles

Both blobs share `split_envelope` and `encode_envelope`. They differ only in how the key is obtained
(cached master key versus Argon2id from the master password).

## Alternatives rejected

- **A bare version byte.** Cheap, but misreads ~0.4% of existing vaults as tagged.
- **Try v2, fall back to v1 on authentication failure.** Unambiguous at the cost of a second
  Argon2id derivation on the profile path at every login, and it makes "unknown version" and "wrong
  password" indistinguishable.
- **Keep relying on `schema_version`.** It is inside the ciphertext, so it cannot choose a cipher.

## Consequences

- Files grow by 5 bytes; the tag is the only plaintext added.
- `schema_version` keeps describing the JSON payload. The two versions are independent, and both are
  in `GLOSSARY.md` to keep them apart.
- Every new save is tagged, including one that also migrates the payload, so a file is tagged as soon
  as anything writes it.
- Pre-tag support lives until every file has been re-saved; nothing forces that, so it stays
  indefinitely. It is one fallback branch and four pins (`rust:format-version`).
- A pre-tag blob whose salt starts with `LKRV` followed by `0x02` is misread and fails authentication
  (2⁻⁴⁰). `crypto-inventory.md` §3 records it.
- Rollback to a pre-#97 build fails on tagged files: the old reader has no tag handling. The
  migration backup does not help here, because it is a payload-size rollback, not an envelope one.
