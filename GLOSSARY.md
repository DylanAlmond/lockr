# Glossary

The settled vocabulary of Lockr. Use these terms exactly as defined here — don't drift to synonyms. Terms in code use the exact identifiers noted.

## Vault

The top-level container a user owns. A vault holds items of every kind and the secrets belonging to those items. A user may own multiple vaults; each is stored as a separate encrypted file.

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

## Envelope

The outer, always-plaintext frame of a vault or profile blob: `Base64("LKRV" ‖ version ‖ salt ‖ nonce ‖ ciphertext)`. The magic and version are the only bytes readable without a key (ADR-0004). Files written before the tag have no envelope and keep the bare `salt ‖ nonce ‖ ciphertext` layout.

## Envelope Version

The one-byte version inside the envelope tag (currently `2`). It selects how the body is read — version 2 is AES-256-GCM — and is distinct from the [Schema Version](#schema-version), which describes the decrypted JSON. The reader refuses a version it does not implement rather than guessing.

## Session

The in-memory state between login and logout: the active user, the cached master password and secret key, and the unlocked vaults. A session ends at logout, at user deletion, at the start of any successful login or registration (a rejected registration leaves the current session intact), and when the idle (15 min) or absolute (12 h) timeout expires (`auth-policy.md`). Switching users never leaves the previous session's vaults unlocked. Ending a session flushes unsaved changes (best-effort when a timeout forces it), drops every unlocked vault, zeroizes the cached password and secret key, and clears the clipboard.

## Migration Backup

The copy of a vault's encrypted file written immediately before a schema migration persists. Named `<vault_id>.vault.OLD`, sitting beside the vault file. It is the rollback path for a migration: the app itself never reads, rewrites, or deletes it — restoring it manually rolls the vault back.

## Write Temp File

The sibling file `<vault_id>.vault.tmp` a save writes before replacing the live vault file (ADR-0003). It holds the same encrypted payload, is never read, is ignored by `list_vault_ids`, and is truncated by the next save if a crash left it behind.

## Tombstone

The renamed file a deleted vault leaves behind: `<vault_id>.vault.deleted`, with a numbered suffix when the same vault is deleted again. Deletion moves the encrypted file out of the live `.vault` set instead of unlinking it, so its bytes can be recovered from disk out of band. The app never lists, unlocks, reads, or deletes a tombstone, and there is no in-app restore.

## Safe View Pattern

The rule that secrets never leave the backend except through an explicit per-field fetch:

- List and detail results sent to the UI are **safe views** — models that structurally cannot carry secret values (`SafeUser`, `SafeVault`, `SafeItem`). `SafeUser` also omits the vault ACL (`vault_ids`).
- A secret value reaches the UI only when requested, one field key at a time, via the on-demand secret fetch (`get_item_secret`). An unset field key fetches as null — 'no value exists' — while a failed fetch is an error; the two states are never conflated.
- Nothing deletes or exposes secrets as a side effect: listing, searching, and editing metadata never touch secret values.

The UI shows masked placeholders until a secret is explicitly revealed or copied.
