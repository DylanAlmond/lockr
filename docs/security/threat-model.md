# Renderer threat model

**Status:** accepted 2026-11-27 · **Scope:** Lockr 1.3.0, the Vue renderer and the renderer↔Rust
seam · **Companions:** `docs/archive/security/1.2.0/audit-checklist.md`, `docs/archive/security/1.2.0/findings.md`

Every finding in this audit must cite a node from this document: an asset (`A#`), an entry point
(`E#`), and an adversary (`ADV#`). A finding that cannot name all three is not yet a finding.

Vocabulary follows `GLOSSARY.md` — **Vault**, **Item**, **Item Kind**, **Field Key**, **Safe View
Pattern**. There is no Device, Pairing or sync in 1.3.0; see §10.

---

## 1. What the product is, as built

- A Tauri 2 desktop app with one window (`main`), a Vue 3 renderer, and a Rust core.
- Each **Vault** is one encrypted file (`AES-256-GCM`), keyed from
  `Argon2id(master password ‖ secret key, salt)`.
- **Multiple Users per installation.** Each User has a name, icon, colour, a master password, a
  secret key, and `vault_ids` — documented in code as "IDs of all vaults this user owns"
  (`src-tauri/src/models.rs:87`). One User is active at a time.
- `login_user` caches the derived secret key and unlocks **every** vault in the active User's
  `vault_ids` (`src-tauri/src/commands.rs:193`).
- No network code: no sync, no Device pairing, no updater, no deep links, no single-instance
  plugin. ADR-0002 and its vocabulary were reverted before any implementation landed.

The README makes three security claims this model exists to test:

1. "The Vue frontend acts strictly as a 'dumb' display layer, ensuring sensitive data is handled
   safely."
2. "Memory Safety: uses the `zeroize` crate … passwords and encryption keys are securely wiped
   from RAM when vaults are locked or swapped."
3. "Local-First & Offline: No servers, no cloud, no network requests."

---

## 2. Assets

Tiers: **T1** compromise means immediate credential loss · **T2** means targeting or enumeration ·
**T3** means reconnaissance.

| ID | Asset | Tier | Where it lives today |
|---|---|---|---|
| **A1** | Master password | T1 | Typed into the renderer by construction; cached in Rust RAM (`master_password` state) while any session is open |
| **A2** | User secret key (32 bytes) | T1 | Rust RAM (`secret_key` state), and the encrypted profile blob on disk. The encrypted blob no longer crosses IPC: G1/F-30 returns `SafeUser` from `get_users`/`get_user`/`get_user_by_id` |
| **A3** | Secret field values — account `password`; card `card_number`, `security_code`, `pin` | T1 | Decrypted vault JSON in Rust RAM. Only egress is `get_item_secret` (`commands.rs:754`) |
| **A4** | Item metadata — display name, username/email, URLs, tags, icon, colour, timestamps | T2 | Safe views in the renderer |
| **A5** | User and Vault metadata - user name, icon, colour, vault names, vault count | T2 | Renderer; profile JSON on disk is unencrypted |
| **A6** | Diagnostics — error strings, console output, dev fixtures, build artefacts | T3 | Renderer console, `src/seed.ts`, `dist/` |

Two classification choices are deliberate and should be re-examined if challenged:

- **`encrypted_secret_key` is an asset (A2), not packaging.** It is offline-guessing material for
  the master password. Before G1 it was handed to the renderer; `get_users`, `get_user` and
  `get_user_by_id` now return `SafeUser`, so it stays in the profile and on disk. A renderer
  compromise therefore no longer yields a durable offline attack against every profile.
- **Note bodies are T2, not T1.** A note Item's body travels in safe views because the product
  models only *field keys* as secrets. That is a product decision, not a security property, and the
  audit records it as a model choice rather than an endorsement.

### 2.1 Per-tier protection requirements

F-23 / ASVS 14.1.2. Every future asset is classified into one of these tiers before it is stored,
sent over IPC, shown, logged or retained. The table is the template: a new asset inherits its tier's
row, and a departure is a finding or an explicit product decision, not an omission.

| Requirement | T1 — immediate credential loss | T2 — targeting or enumeration | T3 — reconnaissance |
|---|---|---|---|
| **Assets** | A1 master password, A2 secret key, A3 secret field values | A4 item metadata, A5 user/vault metadata (including note bodies and identity PII, by product decision) | A6 diagnostics |
| **Encryption at rest** | A1 is never stored. A2 is wrapped under a password-derived key in the profile. A3 lives inside the AES-256-GCM vault blob. | A4 lives inside the encrypted vault blob. A5 user name, colour, icon, `encrypted_secret_key` and `vault_ids` are plaintext profile JSON by design; vault name/colour live in the encrypted vault. | Not an at-rest asset. Build artefacts and logs are covered by the rows below. |
| **IPC exposure** | Only through a named egress: A1 as a bounded `register_user`/`login_user`/`delete_vault` argument and the bounded advisory password-meter inputs (`get_password_strength`, `check_master_password`; A1 or A3 by caller); A2 never crosses IPC (`SafeUser`); A3 full values only through `get_item_secret` (reveal) and `copy_item_secret` (no value returned); `get_item_password_strength` reads the stored password to score it and returns only an entropy estimate; the card number's last four are the deliberate masked derivative in `SafeCard.card_number_last4` (R-S6). | `SafeItem`/`SafeVault`/`SafeUser` views carry the fields the UI needs. No secret-valued field is present. | Error strings are `<code>: <generic message>`; ids/classes only in logs; no path, OS text, parser detail or secret. |
| **Masking / display** | Masked by default (`type=password`, structural masks). Reveal is explicit, bounded to 10 s or blur/visibility, and drops the reference; the card-number mask may show the last four (R-S6). Never in storage, URL, logs, `aria-label`, `title` or placeholder. | Displayed by design: note bodies, identity PII, usernames, tags and URLs are not masked. The product decision is recorded, not presented as a security property (`secret-lifetime.md` §7). | Not displayed as user content. Dev-only diagnostics never ship; release builds carry no source maps or fixtures. |
| **Logging** | Never logged, never in an error string, never in a panic message. `SecurityEvent` has no field that can hold a T1 value. | Only ids that are operationally necessary: profile id on login events, vault id on denials. Names, notes, PII, URLs and item payloads are not logged. | Class names only (`io_error`, `serialization_error`, `encryption_failed`, `decryption_failed`, `flush`, `profile_parse`). |
| **Retention on lock / teardown** | Vaults lock, the cached master password and secret key are zeroized, and secret-field values drop at logout, expiry, profile switch or deletion. The clipboard compare-and-clears at 30 s and on teardown. Renderer refs are dropped, not zeroized (R-S7). | Safe views live for the session/navigation; the encrypted vault stays on disk. Profile metadata is not cleared on lock beyond what the renderer drops. | Build artefacts are regenerated per build; `auth.log` keeps one previous 1 MiB generation. |
| **Integrity** | AES-GCM tag authenticates the vault and the wrapped secret key. A failed tag is `AuthenticationFailed`; the file is not rewritten. | Same vault blob and tag; profile JSON has no signature (hand-editable by design, sanitised on load). | Coded/generic errors and the log are fail-open for writes, fail-closed for decisions; the log is not tamper-evident. |

Two consequences worth stating plainly:

- **T2 is not “safe”.** A note body or identity record is sensitive to its owner even though the
  product does not model it as a field-key secret. It is classified T2 so it can be shown and
  searched, not because disclosure is harmless.
- **T1 erasure is bounded, not absolute.** The Rust core zeroizes the cached master password, the
  vault master key and secret-field values. The profile wrapping key and decrypted vault JSON buffer
  are dropped rather than explicitly scrubbed (`crypto-inventory.md` §6). The renderer can only drop
  references; JavaScript strings cannot be scrubbed (R-S7). The claim is reachability, not memory
  residency.

---

## 3. Trust zones and the boundary rule

| Zone | Contents | Trust |
|---|---|---|
| **Z1 Hostile input** | Vault files on disk, user profile JSON, uploaded images, clipboard contents pasted into the app | Untrusted |
| **Z2 Renderer** | Webview, Vue app, bundled JavaScript, npm runtime code | **Compromisable.** Not assumed hostile by default, but never relied upon |
| **Z3 Rust core** | `commands.rs`, managers, `crypto.rs`, models | Reference monitor |
| **Z4 Platform** | OS file permissions, webview engine, user session | Trusted by assumption — see §6 |

**Rule R1 — the boundary rule.** No security property may depend on the renderer behaving
correctly. Properties may depend only on Z3 and Z4.

**Corollary R1a.** Any property currently enforced only in Vue is a finding, even if no exploit is
known — the property is absent, not merely untested.

**Rule R2.** Z3 is trusted only for what it validates. An argument arriving over IPC is Z1 data
until the Rust side proves otherwise, regardless of what the renderer "would" send. Typed
deserialization proves shape, not authorisation.

---

## 4. Entry points

| ID | Entry point | Reaches | Notes |
|---|---|---|---|
| **E1** | IPC — 30 commands registered in `lib.rs:45-80` | Z3 | The entire native surface. Capabilities grant the least-privilege event/app/window set only; no `opener`, `fs`, `shell` or `http` plugin (G2, `abd37db`) |
| **E2** | Vault file at rest | Z3 parsing, Z2 via safe views | Attacker-modified, restored from `.OLD`, or copied between machines |
| **E3** | User profile JSON | Z2 directly | Plaintext on disk: `id`, `name`, `color`, `icon`, `encrypted_secret_key`, `vault_ids`. Hand-editable |
| **E4** | Uploaded image | Z2 | Rasterised through a canvas to PNG/WebP; the stored value is a `data:` URL |
| **E5** | Clipboard | Z2 outbound | Secrets are copied with no clear-on-timeout today |
| **E6** | OS URL/file handlers | Z4 → external | Not reachable: `opener:default` and the plugin registration were removed in G2 (`abd37db`), and there is no call site. Kept as a row so a future opener feature has to re-enter the checklist |
| **E7** | Migration backup (`.vault.OLD`) | Z3 | Rollback path; never read by the app |
| **E8** | Absent entry points | — | No network listener, no deep links, no updater, no `argv`/second-instance handling, no drag-and-drop import |

E8 is recorded on purpose: the audit asserts absence, so a later addition inherits the checklist
instead of silently widening the surface.

---

## 5. Adversaries

Ordered by weight. Severity follows this order, not CVSS.

| ID | Adversary | Can | Cannot | Assets at risk |
|---|---|---|---|---|
| **ADV1** | **Renderer compromise** — injected script, or a malicious package executing in the webview | Call any of the 30 commands with arbitrary arguments; read everything the renderer can read; copy to the clipboard; beacon out | Break AES-GCM; read the disk beyond what `fs` permissions allow (no such plugin is granted) | A1–A5 |
| **ADV2** | **Malicious vault or profile content** — a crafted, tampered, or restored file the User opens | Control every string in A4/A5: names, usernames, tags, icons, colours, note bodies; influence rendering | Execute code (no HTML sink exists today); call IPC | A4, A5; A3 only through what the User then does |
| **ADV3** | **Local observer** — another process in the User's OS session, or another OS user where permissions allow | Read the clipboard; capture the screen; read `app_data_dir`; read process memory of the same session | Decrypt vault files without the master password | A1–A5 |
| **ADV4** | **Supply chain** — a malicious or compromised npm or crate dependency, or a build step | Ship code into the bundle; at build time, inline environment values | Modify a release already installed and signed | A1–A5 |

**Explicitly out of scope as adversaries:** a network attacker (there is no network surface), disk
forensics or memory dumping at rest, a compromised OS or webview engine, and physical access to an
unlocked machine. These defeat any application-level control; pretending otherwise produces
findings no fix can satisfy.

---

## 6. Assumptions

Each assumption is either *held* (with how to check) or becomes a finding.

| ID | Assumption | How it is checked |
|---|---|---|
| **AS1** | The OS enforces per-user permissions on `app_data_dir` | Inspect the directory ACL on each target platform |
| **AS2** | The User's OS account is not shared with anyone they do not trust | Product assumption; stated in the public document, not testable in-app |
| **AS3** | Only one Lockr instance writes vault files at a time | No single-instance plugin exists; verify behaviour with two instances |
| **AS4** | The Rust core is memory-safe | `rg -n "unsafe" src-tauri/src` → no matches (holds at time of writing) |
| **AS5** | The webview engine is unmodified and current | OS-provided WebView2 / WKWebView; out of app control |
| **AS6** | Vault encryption and format correctness are not assessed here | ADR-0001 and the existing crypto tests are the authority |

AS2 and AS5 are the two the public security-level document must state plainly, because a reader
will otherwise assume the audit covered them.

---

## 7. Session model

A **session** is the bounded period from a successful login or registration until the active User's
vaults lock. Exactly one User is active; one session covers every Vault that User owns.

- A User may have several Vaults, all part of the one session.
- Locking a single Vault (`lock_vault`) ends access to that Vault but does **not** end the session.
  `logout`, a profile switch or expiry ends the session, locks every Vault and zeroizes the cached
  master password and secret key.
- **Switching the active User must end every prior session.** G4 implements it: `login_user` and
  `register_user` run the shared teardown (flush, lock, zeroize, clear the active User) before
  adopting new credentials.
- A session is also bounded in time: 15 minutes without an authenticated command or reported
  interaction and 8 hours from login, enforced by the core. A background monitor tears an expired
  session down within 5 seconds even if no command arrives, and the session cannot be refreshed by
  renderer activity. See `auth-policy.md`.
- A secret's lifetime is bounded by its Vault's session; the exact bounds belong to the
  secret-lifetime policy ticket.

Why this matters: before G1, "vault unlocked" was the only gate the core applied. G1 adds the
ownership ACL; the session still bounds the authorisation lifetime.

---

## 8. Ownership model

- `User.vault_ids` is the access-control list: the only record of which Vaults a User owns.
- The caller identity is the active User.
- **Every** Vault- or Item-bearing command must establish `vault_id ∈ active_user.vault_ids`
  before acting.
- G1 enforces this: `UserManager::require_vault_ownership` is the single ACL lookup, and every
  Vault/Item/secret command calls it before touching the unlocked map; bulk reads and
  `get_unlocked_vaults` are filtered to the same list. Before G1 the gate was "Vault is present in
  the RAM map" (`vault_manager.rs:83-99`), not "Vault belongs to the caller".
- F-13 (profile switch without locking) is closed in G4: the shared teardown locks every prior vault
  and zeroizes the cached credentials before a new session starts.

This section is the direct consequence of treating multiple Users as supported. It is not a
hypothetical: the product ships a profile picker and a per-User `vault_ids` list.

---

## 9. Claims under test

| Claim | Source | Node that tests it |
|---|---|---|
| The renderer is a "dumb display layer" | README | R1; §8 - G1 moved vault/item authorisation into the core; the renderer still initiates commands, but its ids gain no access |
| Secrets are wiped on lock or swap | README | §7; A1–A3 |
| No network requests | README | E1, E4, A4 — vault-controlled icon URLs can fetch; G3 validates/sanitises the stored value and G10/F-26 removed the dead logo.dev path, so no other renderer path exists |
| Safe views cannot carry secrets | `GLOSSARY.md` | A3/A4 — true for field keys; note bodies are not field keys |

---

## 10. Changes that invalidate this model

Revisit before relying on it if any of these lands:

- sync, Device pairing, or any network listener (re-introduces a network adversary and a third
  input zone);
- deep links, `argv` handling, single-instance activation (new Z1 entry points);
- an updater (artifact integrity becomes a control);
- import/export of vault files (new file-handling rows);
- sharing a Vault between Users (per-vault key wrapping; the current model has none);
- any HTML, markdown, or inline-SVG rendering in the renderer (would make ADV2 script-capable and
  promote the missing CSP to an exploit).

---

## 11. Finding citation format

```
F-<n>  [P0–P3]  A<asset>  ← E<entry>  ADV<n>
Rule/assumption broken: R1 | R2 | AS<n> | §7 | §8
Evidence: <file:line, command output, or reproduction steps>
```

Two examples of what the existing research already supports:

```
F-1  [P0]  A3, A4  ← E1  ADV1
Broken: §8, R2 — no command checks vault_id ∈ active_user.vault_ids
Evidence: vault_manager.rs:89; commands.rs:754
```

```
F-2  [P2]  A2  ← E3  ADV3
Broken: A2 exposure via get_users; encrypted_secret_key is offline-guessing material
Evidence: models.rs:87-99; user_manager.rs:42-65
```
