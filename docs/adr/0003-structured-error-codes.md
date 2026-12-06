# ADR-0003: Structured error codes over IPC

- **Status:** Proposed
- **Date:** 2026-12-06
- **Deciders:** DylanAlmond

## Context

`VaultError` currently serialises as its English `Display` string. Every command converts errors with `map_err(|e| e.to_string())`, and `LoginView` renders `String(e)` directly. The same variant carries different meanings through prose (`UserNotFound("User not registered")` versus `UserNotFound("No user is active")`), `Validation(String)` covers six distinct causes, and OS/serialization detail can reach the renderer. A translated UI cannot localise a string it did not author, and the renderer cannot distinguish causes without parsing English.

## Decision

Errors cross the Tauri IPC boundary as:

```json
{ "code": "validation.card_expiry_range", "params": { "min": 1, "max": 12, "value": 13 } }
```

- Every command returns `Result<T, ApiError>`; no prose crosses the boundary.
- `VaultError` becomes a typed error whose variants map one-to-one to codes. `UserNotFound` splits into `UserNotRegistered` and `SessionNone`; `Validation(String)` becomes `Validation(ValidationError)`.
- `ApiError` serialises `code` plus an allowlisted `params` map (`field`, `kind`, `min`, `max`, `value`, `argument`). Never UUIDs, names, paths, IO/serde text, key lengths or secrets.
- Unexpected failures collapse to `internal.unexpected`; detail goes to stderr, not the wire.
- The renderer owns all human text: `ERROR_MESSAGES: Record<ErrorCode, MessageDescriptor>`, `tError`, a central error store and one dismissible banner. Local validation and upload failures use the same shape with renderer-constructed codes.
- Startup failures remain fatal panics; they are not user-facing errors.

## Consequences

- The backend is language-agnostic; adding a locale never touches Rust.
- Error coverage is a compile-time check (`Record<ErrorCode, MessageDescriptor>`) plus a Rust table test; string matching disappears.
- The refactor touches every command, the managers, crypto, and tests that assert on message substrings.
- Error codes become a stable contract; renames are breaking.
- The security map's error-surface normalisation (G8) reconciles against this contract rather than inventing a second one.
- `auth.wrong_password` intentionally covers a corrupt blob as well as a wrong password; that indistinguishability is deliberate.

## Alternatives considered

- **Localise in Rust** with `rust-i18n`: duplicates catalogues, needs a locale on every call, and contradicts the renderer-as-display-layer split.
- **Map English strings in the renderer**: couples UI to backend prose and cannot survive copy edits.
- **One generic error for everything**: safe but useless; users cannot tell a wrong password from a locked vault.
