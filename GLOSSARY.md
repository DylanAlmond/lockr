# Glossary

The settled vocabulary of Lockr. Use these terms exactly as defined here — don't drift to synonyms. Terms in code use the exact identifiers noted.

## Vault

The top-level container a user owns. A vault holds items of every kind and the secrets belonging to those items. A user may own multiple vaults; each is stored as a separate encrypted file.

## Session

The bounded period from a successful login or registration until the active User's vaults lock. One session covers every vault owned by that User; it ends on logout, profile switch, profile deletion, the idle timeout or the absolute lifetime. **Locking a single vault does not end the session** - `lock_vault` ends access to that vault only - while logout or expiry ends the session, locks every vault and clears the cached master password and secret key. The core's background monitor expires a session even if no command arrives. In code: the `SessionClock` in `session.rs`.

## Item

A single entry in a vault — a login, a card, a note, an identity. Items carry common metadata (display name, favourite, tags, icon, colour, timestamps) plus kind-specific data determined by their item kind. In code: `VaultItem`.

**Avoid:** "Account" for the generic thing a user stores in a vault — that is an **item**. "Account" names only the item *kind* (the login), surviving in kind-typed code (`AccountData`, `SafeItem::Account`, the `"account"` wire tag, `SecretInput`-keyed `password`) and as the legacy v1 wire format. Account items are created, updated, deleted, listed, and secret-fetched through the same generic item surface as every other kind.

## Item Kind

The category of an item, fixed at creation. The kinds are:

- **account** — a login: username, email, password
- **card** — a payment card
- **note** — freeform text
- **identity** — a personal identity: name, contact details, address

In code: the `ItemKind` enum, serialized on the wire as `"kind": "account" | "card" | "note" | "identity"`. A kind is fixed for an item's lifetime and determines which field keys the item accepts.

## Field Key

The name under which a single secret value is stored for an item — for example `password` on an account item, or `card_number`, `security_code`, `pin` on a card item. A field key maps to exactly one secret value; together a key and its value form a **secret field**. Secret fields live in the vault blob alongside the items they belong to, but are never sent to the UI except through the on-demand secret fetch (see [Safe View Pattern](#safe-view-pattern)).

## Schema Version

The version stamp on a vault's on-disk format (`schema_version`). It tells the app which shape the decrypted vault content has, so old files can be recognized and migrated instead of failing to parse. Files written before versioning existed omit the field and default to version 1.

## Migration Backup

The copy of a vault's encrypted file written immediately before a schema migration persists. Named `<vault_id>.vault.OLD`, sitting beside the vault file. It is the rollback path for a migration: the app itself never reads, rewrites, or deletes it — restoring it manually rolls the vault back.

## Vault Temp File

The transient sibling a save writes before the live vault is replaced: `<vault_id>.vault.tmp`. The save writes and flushes the temp file, then renames it over the live file, so a crash or full disk before the rename leaves the previous vault intact. A failed save removes it best-effort; an orphan left by a hard kill is overwritten by the next save. It is never read as a vault and is not a recovery path.

## Vault Tombstone

The file a deleted vault is renamed to: `<vault_id>.vault.deleted`, beside the live vault file. Deletion never unlinks the encrypted file; the tombstone is the recovery path. The app never lists or reads tombstones and never overwrites an existing one. See ADR-0002.

## Security Log

The local, append-only record of authentication outcomes, authorisation denials and unexpected error classes: `auth.log`, in the app data directory beside the profiles and vaults. One RFC 3339-stamped line per event, carrying ids and class names only — never a secret, payload, path or error detail. It rotates at 1 MiB to `auth.log.1` and keeps two files. Writing is **fail-open**: a failed write never changes an authentication or authorisation decision. In code: the `SecurityLog` in `logging.rs`. Policy: `docs/security/logging-policy.md`.

## SBOM

The CycloneDX 1.5 document generated from `yarn.lock` and `src-tauri/Cargo.lock` by `scripts/sbom.mjs`. It lists every resolved npm and Cargo component with a unique package URL, and its root component uses the Tauri app version from `src-tauri/tauri.conf.json`. It is a build/release artefact, not a committed file: `yarn sbom` writes the gitignored `docs/security/sbom.json`, CI uploads it as the `lockr-sbom` artifact, and the release attaches it as `lockr-sbom.cdx.json`. Policy: `docs/security/supply-chain.md`.

## Dependency Inventory

The answer to "what ships": the two committed lockfiles plus the generated **SBOM**. The lockfiles are authoritative; the SBOM is the assessor-facing rendering. Neither the SBOM nor any other generated inventory is committed. See `docs/security/supply-chain.md`.

## Remediation Window

The maximum time between an advisory being published or first reported by CI and the affected component being patched, upgraded or removed. Critical and high: 7 days; moderate: 30 days; low: 90 days. A direct-dependency advisory fails `yarn npm audit`; a RustSec vulnerability fails `cargo audit`. Warnings without an advisory are reviewed but do not fail the gate. See `docs/security/supply-chain.md` §4.

## Capability

A Tauri ACL file that grants permissions to a window or webview. Lockr has one `default`
capability for the `main` window; it holds eight core permissions (event, app version and six
window permissions) plus the `allow-*` entries for the application commands. Permissions with the
`core:` prefix come from Tauri; a bare `allow-*` entry is an application command permission. See
`src-tauri/capabilities/default.json`.

## Command Allowlist

The application command set declared in `const COMMANDS` in `src-tauri/build.rs` and passed to
`AppManifest::commands`. Each entry generates an `allow-<kebab-case-command>` permission, which the
`default` capability grants. Tauri 2.11's ACL runtime is the enforcement point once the manifest
exists; the manual denied invoke was not performed, so this is a framework citation rather than an
observed run (`compliance-tests.md` §6). The list must match `generate_handler!` and the capability
exactly; `static:command-scope` fails otherwise. The command→caller matrix is
`docs/security/command-matrix.md`.

## Safe View Pattern

The rule that secrets never leave the backend except through an explicit per-field fetch:

- List and detail results sent to the UI are **safe views** — models that structurally cannot carry secret values (`SafeVault`, `SafeItem`).
- A secret value reaches the UI only when requested, one field key at a time, via the on-demand secret fetch (`get_item_secret`). An unset field key fetches as null — 'no value exists' — while a failed fetch is an error; the two states are never conflated.
- Nothing deletes or exposes secrets as a side effect: listing, searching, and editing metadata never touch secret values.

The UI shows masked placeholders until a secret is explicitly revealed or copied.
