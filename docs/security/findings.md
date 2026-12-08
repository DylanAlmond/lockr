# Findings

Prioritised findings from the renderer security audit. One section per sweep group; this document
fills in as the sweeps run.

Severity follows the map's scheme, not CVSS:

| | |
|---|---|
| **P0** | Renderer compromise leads to vault read, write, or exfiltration |
| **P1** | Secret exposure to a local observer, or vault-derived data leaving the machine |
| **P2** | Hardening gap that raises the likelihood of P0/P1 |
| **P3** | Hygiene |

Each finding follows `threat-model.md` §11: asset (`A#`), entry point (`E#`), adversary (`ADV#`),
rule broken, evidence, fix reference, status. Status vocabulary is in `evidence-standard.md` §3.

**State: complete.** G2 has closed F-01–F-04, F-06 and F-07; G1 has closed F-12, F-14 and F-30;
G3 has closed F-09 and F-21; G4 has closed F-13, F-19 and F-20; G5 has closed F-15 and F-18; G6 has
closed F-10 and F-11; G7 has closed F-17; G8 has closed F-28 and F-29; G9 has closed F-27; G10 has
closed F-24, F-25 and F-26; G11 has closed F-05; G12 has closed F-08, F-16, F-22 and F-23. All 30
findings are fixed. The sweep was re-run at the final head `572fd8b` (G11 review follow-up plus the
1.3.0 version bump); G12 itself is documentation and the version bump.

---

## Group 1 — Configuration, capabilities and build settings

### F-01 — No Content Security Policy in either build mode · P2

```
A1–A5  ← E1  ADV1
Rule broken: threat-model R1 (no security property may depend on the renderer behaving)
```

`app.security.csp` is `null` and `devCsp` is unset. Tauri therefore injects no policy, so the
webview is the only thing preventing injected content from reaching the 30-command IPC surface. The
injection sweep found no HTML or script sink today, which is why this is P2 rather than P0 — but the
property is absent, not merely untested.

**Evidence:** `src-tauri/tauri.conf.json` (`"csp": null`); config schema defaults `devCsp` to the
production value, so dev mode is equally unprotected.
**Fix:** `tauri-config-baseline.md` §1. **Status:** fixed — `abd37db`, follow-up `e0544cb`. Pinned
by `static:csp` and `static:csp-dev` (every production and dev directive is asserted exactly, and
the dev policy pins the loopback HMR ports), `static:csp-injection`, and
`static:source-inline-style` (the inline SVG style that `style-src 'self'` would block is gone).

### F-02 — Dormant `opener` capability grants an unscoped filesystem surface · P2

```
A4, A5  ← E6  ADV1
Rule broken: least privilege (T-04, 13.2.2); ASVS 8.2.1
```

`opener:default` is granted to the main window although nothing in `src/` calls it. The set includes
`open_url` (any `http(s)`/`mailto`/`tel`) and `reveal_item_in_dir`, which has **no scope check at
all**: arbitrary existing-path reveal, a filesystem existence oracle, and UNC paths that trigger SMB
authentication on Windows.

**Evidence:** `src-tauri/capabilities/default.json`; `src-tauri/Cargo.toml:22`;
`src-tauri/src/lib.rs:44`; `research/opener-scope.md`.
**Fix:** remove the capability, plugin and package (`tauri-config-baseline.md` §4). **Status:**
fixed — `abd37db`, follow-up `e0544cb`. Pinned by `static:capabilities-opener` (permission, Cargo
dependency, JS package and `lib.rs` registration all absent) and `static:capabilities` (the
permission list equals the eight-entry set).

### F-03 — `Object.prototype` is mutable in the webview · P2

```
A3, A4  ← E1, E2  ADV1, ADV2
Rule broken: prototype-pollution hardening (15.3.6, T-08)
```

`freezePrototype` is unset, so Tauri's default `false` applies. The renderer parses backend JSON into
plain objects; a polluted prototype is a persistence and logic-confusion vector if any sink is ever
introduced.

**Evidence:** config shows no `freezePrototype`; schema default is `false`.
**Fix:** `tauri-config-baseline.md` §1. **Status:** fixed — `abd37db`. Pinned by
`static:freeze-prototype`.

### F-04 — `core:default` and `core:window:default` over-grant the window · P2

```
A1–A5  ← E1  ADV1
Rule broken: least privilege (T-04, 8.2.1, 13.2.2)
```

The capability grants `core:default` (app, event, image, menu, path, resources, tray, webview,
window defaults) plus `core:window:default`, and then re-grants four window permissions already
included in that default. The app uses a handful: window controls, `isMaximized`, `onResized`, and
`getVersion`. Menu, tray, image, resources and path permissions are unused.

**Evidence:** `src-tauri/capabilities/default.json`; call sites in `src/components/layout/Titlebar.vue`
and `src/components/ui/AboutAppModal.vue`.
**Fix:** the eight-permission file in `tauri-config-baseline.md` §5. **Status:** fixed — `abd37db`,
follow-up `e0544cb`. Pinned by `static:capabilities`, which asserts the exact eight-entry set; the
follow-up restored `core:window:allow-internal-toggle-maximize`, which the removed
`core:window:default` had supplied for drag-region double-click.

### F-05 — Commands are not scoped to a capability · P3

```
A1–A5  ← E1  ADV1
Rule broken: T-05 (command scoping)
```

`build.rs` is a plain `tauri_build::build()`, so all 35 commands were callable by the `main` window
with no command-level allowlist. Any renderer compromise reached the whole surface. This was a
structural gap, but its blast radius is the same as F-01/F-04 until an injection sink exists.

**Evidence (post-fix):** `src-tauri/build.rs` defines `COMMANDS` and passes it to
`tauri_build::AppManifest::new().commands`; `src-tauri/capabilities/default.json` grants the
matching 35 `allow-*` permissions to the `main` window. `static:command-scope` parses `COMMANDS`,
the capability and `generate_handler!`, and fails on any missing, extra or duplicate command. The
generated `src-tauri/permissions/autogenerated/*.toml` files are build output and are gitignored.
Tauri 2.11's ACL runtime is the enforcement point once the manifest exists (framework citation:
`tauri` 2.11.4 `src/webview/mod.rs` gates on `has_app_acl_manifest`); the manual denied invoke was
**not performed**. *Pre-fix evidence:* `src-tauri/build.rs`; `src-tauri/src/lib.rs:45-80`.
**Fix:** adopt `AppManifest::commands`, grant each generated permission in the `main` capability,
and pin the three lists with the static check.
**Scope of the fix:** Lockr has one `main` window, so that window is granted all 35 commands. The
allowlist does not reduce today's renderer-to-command blast radius; it makes the surface explicit
and fail-closed for a command added without a grant. Splitting the renderer into narrower
windows/capabilities is out of scope for this group.
**Status:** fixed — `586fdea`, review follow-up `15ccb22`. Pinned by `static:command-scope`. The
manual denied invoke is recorded as manual residue in `compliance-tests.md` §6; the parity check
and Tauri's ACL authority are the automated evidence.

### F-06 — No security headers on protocol responses · P3

```
A3, A4  ← E1  ADV2
Rule broken: 3.4.4, T-16
```

`app.security.headers` is unset, so protocol responses carry no `X-Content-Type-Options: nosniff`,
`Cross-Origin-Resource-Policy`, `Cross-Origin-Opener-Policy` or `Permissions-Policy`.

**Evidence:** config shows no `headers`.
**Fix:** `tauri-config-baseline.md` §1. **Status:** fixed — `abd37db`. Pinned by `static:headers`,
which asserts nosniff, CORP, COOP and the Permissions-Policy value.

### F-07 — Source maps are absent by accident, not by assertion · P3

```
A6  ← build  ADV4
Rule broken: 15.2.3, T-10
```

`dist/` contains no `*.map` and no `sourceMappingURL`, but `vite.config.ts` sets no
`build.sourcemap`, so the property holds only because Vite's default is `false`. A config change or
plugin could reverse it silently.

**Evidence:** `find dist -name '*.map'` → 0; no `sourcemap` key in `vite.config.ts`.
**Fix:** `tauri-config-baseline.md` §7. **Status:** fixed — `abd37db`, follow-up `e0544cb`. Pinned by
`static:sourcemap-config` (the setting is exactly `process.env.TAURI_ENV_DEBUG === 'true'`) and
`static:bundle-sourcemaps` (the release bundle ships zero maps and no `sourceMappingURL`; verified by
a release `tauri build --no-bundle`).

### F-08 — No documented inventory of allowed communication · P3

```
A4  ← E1, E4  ADV2
Rule broken: 13.1.1
```

The README claims "no network requests"; the bundle's only external string literals are
`http://www.w3.org` (SVG namespace) and `https://vuejs.org` (Vue error text). There is no written
inventory of permitted destinations, so the claim cannot be checked against a document.

**Evidence (post-fix):** `docs/security/security-level.md` §4.1 (the egress allowlist);
`src-tauri/tauri.conf.json` (`connect-src "ipc: http://ipc.localhost"`, `img-src 'self' data:`,
`font-src 'self'`, and a dev-only loopback HMR policy); absence search (E0)
`rg -n 'fetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon' src/` → 0 hits; no `http`, `shell`,
`fs` or `opener` plugin or capability. The
bundle's only external host literals are `www.w3.org` (SVG namespace) and `vuejs.org` (Vue error
text); neither is a request. *Pre-fix evidence:* `README.md:23`; bundle host scan
(`research/bundle-and-dependencies.md` §1).
**Fix:** add the egress allowlist to the security-level document. **Status:** fixed — `6f9917a`. Pinned by
`static:csp`, `static:csp-dev`, `static:bundle-external-hosts`, `static:source-url-attrs`,
`static:source-navigation` and `static:capabilities-opener`; the document itself is a
`manual:document review` row (13.1.1).

### Controls that held

- `dangerousDisableAssetCspModification` is absent (default `false`), so Tauri injection is intact.
- `withGlobalTauri` is unset (default `false`); the API is not on `window.__TAURI__`.
- Isolation is not enabled, but the decline is now recorded (`tauri-config-baseline.md` §6), which is
  what T-07 asks for.
- No token, seed fixture, source map or test code reaches the bundle.
- `devtools` is not a Cargo feature, so a release build should expose no inspector (not yet verified
  against a release artefact).

---

## Group 2 — Renderer injection and secret exposure

### F-09 — Vault-controlled icon URLs are fetched without a scheme allowlist · P1

```
A4, A5  ← E2, E4  ADV2
Rule broken: 1.2.2, 14.2.3, 13.2.4
```

An icon is an arbitrary backend string. Uploads are rasterised, but nothing validates the stored
value, and it is bound to `<img :src>` at nine sites. A tampered, imported or restored vault can set
`icon: "https://attacker.example/x.png"`; the request fires when the item is listed, with no action
beyond opening the app. That leaks the User's IP and user agent, and confirms to the attacker that
the vault was opened and which item was shown — vault-derived data leaving the machine.

`javascript:` is inert in `img.src` and SVG loaded through `<img>` does not execute, so this is not
script execution. It is egress.

**Evidence (post-fix):** `src-tauri/src/icon.rs:42-79` (validator) and `:117-134` (load/write
helpers); `vault_manager.rs:26-38` (load sanitise), `:259` (unlock), `:504` (add-item write) and
`:563-589` (update-item write); `models.rs:594,626,654,667` (safe-view sanitise);
`user_manager.rs:58,169,245` (profile load/write); `safeIcon.ts:44`; the nine bindings at
`ItemList.vue:249`, `AccountDetails.vue:199-200`, `CardDetails.vue:239`,
`IdentityDetails.vue:168`, `NoteDetails.vue:168-169`, `Sidebar.vue:123`,
`LoginView.vue:91-92,132`, `IconUpload.vue:59`; `tauri.conf.json:31,43` (`img-src 'self' data:`).
*Pre-fix evidence:* the same bindings bound the raw string, and `vault_manager.rs` only normalised
empty strings; `csp` was `null` (F-01).
**Reproduction (E3):** pre-fix, a vault item's `icon` set to `https://example.com/x.png` fired the
request when the item was listed (the finding's scenario; the desktop network-log confirmation is
the manual step below). Post-fix, `vault_manager::tests::test_unsafe_icon_is_sanitised_on_load`
writes the same tampered value into an encrypted vault, unlocks it, and observes both the in-memory
item and the safe view carry `icon: None`; any residual remote URL is blocked by
`img-src 'self' data:`. The desktop network-log confirmation of the pre- and post-fix state remains
manual and **runtime unverified** (`tauri-config-baseline.md` §9.7 was not run in this environment).
**Fix:** `img-src 'self' data:` (config baseline §2), one backend validator
(`src-tauri/src/icon.rs`) that accepts only a decodable PNG/WebP data URL or an app-relative path,
and one renderer guard (`src/util/safeIcon.ts`) used by all nine bindings. The renderer guard
enforces the scheme/prefix, base64 decodability and path shape; the Rust validator is authoritative
and additionally checks the image signature. CSP remains the outer boundary.
**Status:** fixed — `485357f`, review follow-up `b8939a2`. Pinned by `rust:icon-scheme` (`src-tauri/tests/compliance_icons.rs`),
`static:source-url-attrs` (every `:src` binding calls `safeIconUrl`), `renderer:icon-scheme` (guard
returns the safe value and the mounted binding never sets an unsafe `src`),
`vault_manager::tests::test_icon_validation_on_write`,
`test_valid_icon_survives_write_read_round_trip`,
`test_unsafe_icon_is_sanitised_on_load`,
`user_manager::tests::test_profile_icon_write_is_validated` and
`test_unsafe_profile_icon_is_sanitised_on_load`. **Runtime unverified:** see the manual check above.

### F-10 — Revealed secrets never expire · P2

```
A3  ← E1  ADV1, ADV3
Rule broken: 14.3.1, P-03, R-S2
```

`AccountDetails` holds the decrypted password and `CardDetails` holds each card secret; both are
cleared only when the item id, `updated_at`, or the mutation counter changes. There is no timer, no
window-focus handler and no visibility handler — all ten `@blur` handlers are field-level re-masks,
not window-level. A revealed password therefore stays visible and reachable until the User navigates
or edits something.

**Evidence (post-fix):** `src/composables/useSecretReveal.ts` (one 10-second timer, a ref-counted
`window` `blur` + document `visibilitychange` listener set, and a hide that nulls the value);
`AccountDetails.vue` and `CardDetails.vue` use it per field; `Input.vue` uses it for the password
toggle. *Pre-fix evidence:* `AccountDetails.vue:125-140`; `CardDetails.vue:167`; zero
`addEventListener('blur'|'visibilitychange')` in `src/`; the only timer in the secret path was
`ItemField`'s two-second label cooldown.
**Fix:** `secret-lifetime.md` R-S2. **Status:** fixed — `4bde28c`, review follow-up `00e27d6`.
Pinned by
`renderer:reveal-timeout` (`tests/compliance/reveal-timeout.test.ts`) and
`renderer:editor-draft-teardown` (`tests/compliance/editor-draft-teardown.test.ts`): ten-second
re-mask, value ref `null`, immediate re-mask on `blur` and `visibilitychange` (including a blur while
the fetch is still in flight), refetch on the next reveal, listener teardown, the Account/Card/Input
surfaces, and draft teardown on route change/unmount. The value is dropped, not zeroized (R-S7). **Runtime
unverified:** the real-window focus/minimise run in `secret-lifetime.md` §8.1–§8.2 was not performed;
the behaviour is covered by fake timers and jsdom events.

### F-11 — Clipboard retains secrets indefinitely · P2

```
A3  ← E5  ADV3
Rule broken: P-04, R-S4
```

The only clipboard interaction is `navigator.clipboard.writeText`. The two-second timer resets the
"Copied" label and nothing else. The clipboard is not cleared on timeout, logout or exit, so any
process in the User's session can read the password long after the copy.

**Evidence (post-fix):** `src-tauri/src/clipboard.rs` (arboard, BLAKE2s digest, 30-second
compare-and-clear, logout/window-close clear); `commands.rs` `copy_item_secret`/`copy_item_secret_impl`;
`lib.rs` command registration and `CloseRequested` hook; `ItemField.vue` `copyAction` branch;
`AccountDetails.vue`/`CardDetails.vue` call `copyItemSecret`. *Pre-fix evidence:* `ItemField.vue:64-70`;
no `clipboard.readText` or clear anywhere in `src/`.
**Fix:** `secret-lifetime.md` R-S4, plus the backend copy path in §5. **Status:** fixed — `4bde28c`,
review follow-up `00e27d6`.
Pinned by `clipboard::tests::{rust_clipboard_expiry_is_thirty_seconds,
rust_clipboard_expiry_clears_only_the_value_that_was_copied,
rust_clipboard_expiry_leaves_replaced_content_alone,
rust_clipboard_expiry_before_deadline_or_old_token_does_nothing,
rust_clipboard_expiry_leaves_clipboard_alone_on_read_failure,
rust_clipboard_expiry_logout_clear_matches_only_the_copied_value}`,
`commands::tests::{rust_copy_item_secret_enforces_ownership_and_hides_failures,
rust_copy_item_secret_session_teardown_clears_tracked_value}` and `renderer:clipboard-expiry` (the
renderer asks the core and never fetches the secret or writes `navigator.clipboard`). **Runtime unverified:** the real
OS clipboard run in `secret-lifetime.md` §8.3–§8.5 and the window-close path were not performed on a
desktop build; the compare-and-clear predicate is covered by fake-clipboard tests.

### A rule refinement this sweep forced

P-06 originally said a mask never contains a character of the value. The card-number mask
deliberately shows the real last four digits (`secrets.ts:28`). The rule, not the product, was wrong:
R-S6 now permits the last four and nothing more, so the checklist no longer demands something the
design intentionally violates.

### Controls that held

- No HTML, script, navigation or `postMessage` sink exists in `src/` — zero hits across all six
  classes, corroborating the research.
- Uploaded images are rasterised through a canvas and re-encoded, so an SVG payload never renders as
  inline SVG.
- No `localStorage`, `sessionStorage` or IndexedDB use.
- No secret reaches the router, the query string, or a console call (the `seed.ts` fixture logs a
  test password, but it is not bundled).

---

## Group 3 — IPC and authorisation

### F-14 — Any vault file can be deleted by id, with no ownership, unlock or re-authentication · P0

```
A1–A5  ← E1  ADV1
Rule broken: 8.2.2, 8.3.1, P-01
```

`list_vault_ids` enumerates **every** `.vault` file on disk. `delete_vault` then removes the file for
any parsed UUID: it does not check that the vault belongs to the active User, does not require the
vault to be unlocked, and asks for no confirmation. `remove_vault_from_user` silently no-ops for ids
not in the active User's list, so the deletion is not even recorded against a profile.

A compromised renderer can therefore destroy every User's vault on the machine in one call per file.
This is the audit's only P0: write access to data outside the active session, reachable with no
precondition beyond the IPC surface itself.

**Evidence:** `commands.rs:429` `delete_vault` / `commands.rs:438` `delete_vault_impl`;
`user_manager.rs:172` `verify_master_password`; `user_manager.rs:209` `require_vault_ownership`;
`vault_manager.rs:369` `delete_vault`; `commands.rs:270` `list_vault_ids`.
**Fix:** ownership is resolved through the ACL helper, the master password is verified fresh without
mutating the session, and the encrypted file is renamed to `<id>.vault.deleted` instead of unlinked
(ADR-0002).
**Status:** fixed — `ea18e51`, follow-ups `ed31981`. Pinned by
`commands::tests::delete_vault_reauthenticates_then_renames_to_tombstone`,
`commands::tests::delete_vault_rejects_foreign_vault_and_leaves_the_file`,
`vault_manager::tests::delete_vault_moves_the_file_to_a_tombstone`,
`vault_manager::tests::delete_vault_refuses_to_overwrite_an_existing_tombstone`,
`vault_manager::tests::delete_vault_is_idempotent_after_the_file_has_moved` and
`commands::tests::rust_ownership_scopes_list_and_bulk_reads`.

### F-12 — No command checks vault ownership · P1

```
A3, A4  ← E1  ADV1
Rule broken: 8.2.2, 8.3.1, P-01; threat-model §8
```

`vault_ids` is documented in code as "IDs of all vaults this user owns" and is consulted exactly once:
in the login unlock loop. Every vault and item command gates on "present in the unlocked map"
(`vault_manager.rs:83-99`), never on "owned by the active User". `get_item_secret` additionally
validates the item and the field key, but not the caller.

Today only the active User's vaults are unlocked, so this is latent — it becomes a cross-User read
and write path the moment two Users' vaults are open at once, which F-13 makes possible, or if any
feature introduces concurrent sessions. It is a P1 rather than P0 because it needs that second
condition; F-14 does not.

**Evidence:** `commands.rs:193` `login_user_impl` (the only `vault_ids` use before G1);
`vault_manager.rs:89` `get_vault` (the old "unlocked map" gate); `user_manager.rs:198`
`active_vault_ids`; `commands.rs:764` `get_item_secret_impl`.
**Fix:** `UserManager::require_vault_ownership` resolves `active_user.vault_ids` once; every
vault/item/secret command calls it before touching the unlocked map, and `get_item_by_id` resolves
the item's vault first. Bulk reads, `get_unlocked_vaults` and the login/registration return lists are
filtered to owned vaults.
**Status:** fixed — `ea18e51`, follow-ups `ed31981`. Pinned by `rust:ownership`
(`tests/compliance_authorization.rs`), plus `commands::tests::rust_ownership_rejects_foreign_vault_read`,
`..._foreign_vault_write`, `..._foreign_item_access`, `..._scopes_list_and_bulk_reads` and
`login_and_register_return_only_the_active_users_vaults`. `rust:uuid-traversal` pins the id
boundary.

### F-30 — Profile reads return the full `User` record, including A2 material, before login · P1

```
A2, A5  ← E1, E3  ADV1
Rule broken: 15.3.1; threat-model §2 (A2 is offline-guessing material, A5 is metadata)
```

`get_users`, `get_user` and `get_user_by_id` returned the full `User` record. `get_users` is
reachable before login (the profile picker calls it), so a renderer compromise read every profile's
`encrypted_secret_key` — the encrypted 32-byte secret key, which is offline-guessing material for
the master password — and every profile's `vault_ids`, the ownership ACL. The vault ACL is the
input to F-12, and the encrypted key turns a transient renderer compromise into a durable offline
attack against every User on the machine.

The severity is P1 on the map's scale: it exposes a T1 asset's offline-guessing material and A5
metadata to a renderer compromise, but does not by itself decrypt a vault. Threat-model §2 records
`encrypted_secret_key` as A2 for exactly this reason.

**Evidence:** `models.rs:87` `User` / `models.rs:104` `SafeUser`; `commands.rs:118` `get_users`,
`commands.rs:158` `get_user_by_id_impl`, `commands.rs:135` `get_user_impl`;
`src/composables/useUser.ts`.
**Fix:** a `SafeUser { id, name, color, icon }` view is returned by all three commands; the renderer
type matches it. Neither `encrypted_secret_key` nor `vault_ids` crosses IPC, and `get_user_by_id`
now reads the requested profile rather than the active one.
**Status:** fixed — `ea18e51`, follow-ups `ed31981`. Pinned by
`rust_secret_surface_safe_user_omits_secret_material` (`tests/compliance_models.rs`, also
`rust:secret-surface`) and `commands::tests::get_user_by_id_returns_the_requested_profile`.

### F-13 — Switching the active User does not end prior sessions · P2

```
A1–A3  ← E1  ADV1
Rule broken: 7.4.2, P-02; threat-model §7
```

`login_user` and `register_user` overwrite the cached master password and secret key without locking
what was already unlocked. After G1's ACL, `get_unlocked_vaults` and `get_all_items` only return the
active User's vaults, but the previous User's vaults remain decrypted in RAM and their keys remain
cached until `logout`, which is the exposure this finding records.

The normal flow is safe because logout locks everything and the router only shows the login screen
when no User is active. The gap is reachable by a compromised renderer calling `login_user` directly.
F-12's ownership check now blocks the command surface; it does not remove the unlocked data from RAM.

**Evidence:** `commands.rs` `login_user` (credentials overwritten before any lock);
`vault_manager.rs:128-133`; `commands.rs` `logout` (the only path that locks).
**Fix:** `login_user` and `register_user` now call the shared `end_session` teardown before adopting
new credentials: it flushes the active User's dirty vaults, locks every vault, zeroizes the cached
master password and secret key, and clears the active User. The next session starts only after a
successful login/registration.
**Status:** fixed — `4197403`. Pinned by `rust:profile-switch-lock`
(`commands::tests::rust_profile_switch_lock_ends_prior_sessions`,
`commands::tests::rust_profile_switch_zeroizes_prior_credentials`).

### F-15 — No anti-automation on login · P2

```
A1  ← E1  ADV1, ADV3
Rule broken: 2.4.1, 6.3.1
```

`login_user` has no attempt counter, delay, lockout or audit entry. Argon2id makes each guess
expensive, which is the only brake; a local attacker can retry indefinitely and nothing records it.

**Evidence (post-fix):** `src-tauri/src/login_throttle.rs` (installation-wide counter, consecutive
window, exponential backoff, persistence file); `commands.rs` `login_user_impl` (uses the throttle's
`attempt` boundary); `src/components/views/LoginView.vue` and `src/composables/useUser.ts` (retry
window and disabled submit). *Pre-fix evidence:* `commands.rs` `login_user`;
`user_manager.rs:110-132`.
**Fix:** `login_throttle.rs` keeps one counter for the installation. Five consecutive failures
within a 15-minute failure window lock every profile for 5 minutes, so cycling accounts cannot reset
the counter. When the lock is served the consecutive count resets: a fresh set of five is required
before the next lock, which doubles the window (10 minutes, then the 15-minute cap). The escalation
level decays after 24 hours without a failure, so a victim is not ratcheted to the cap forever. A
successful login clears the counter and level. The throttle's `attempt` method owns the order - lock
check, then the verifier, then record success/failure - so a future login caller cannot bypass it; a
test passes a counting verifier while locked and asserts zero calls. A throttled attempt still runs
G4's prior-session teardown, so a failed profile switch never leaves the previous User unlocked.
State persists across restart in `login-throttle.state` under the app data directory; it contains
only one failure count, the escalation level, the last-failure timestamp and an epoch-second deadline
as a single entry - no profile ids, password, key or vault data. A file from the earlier per-User
version is merged into that entry and rewritten in the single-entry form on load, so an active
lockout survives the upgrade without keeping profile ids on disk. The unlock
condition is the wall clock reaching that deadline. The lockout is temporary, capped,
installation-wide and destroys no data; an attacker with app-data write access can delete the state
but already has the vault file and can attack it offline, so the control defends the interactive path
rather than a determined local DoS. The renderer shows one pre-submit countdown template that drives
both the label and button, derives its text from the ticking remaining seconds, and clears the
failure when the route returns to the user list.
Authentication logging is owned by G9 (F-27) and does not participate in the throttle
decision.
**Status:** fixed - `cb5cec2`, review follow-ups `0417228`, `7d75c15` and `61709d4`. Pinned by `rust:login-rate-limit`
(`login_throttle::tests::{five_failures_lock_then_expire,
one_failure_after_a_served_lockout_does_not_immediately_relock,
a_quiet_period_resets_the_consecutive_count, escalation_decays_after_a_long_quiet_period,
success_resets_the_counter, lockout_is_installation_wide, legacy_per_user_state_becomes_global,
lockout_persists_across_restart,
a_locked_installation_never_calls_the_verifier,
an_allowed_attempt_runs_the_verifier_and_records_success,
corrupt_state_file_starts_clean, lockout_duration_is_capped}`,
`commands::tests::{rust_login_rate_limit_locks_after_the_threshold,
rust_login_rate_limit_success_resets_the_counter, rust_login_rate_limit_locks_every_profile}`) and
`renderer:login-throttle` (`tests/compliance/login-throttle.test.ts`). The renderer test covers the
display path with a mocked lock; the Rust tests cover the threshold. **Manual residue:** the
repeated-failure desktop run in `compliance-tests.md` 6 has not been performed.

### F-16 — Validation and authorisation rules are undocumented · P3

```
A1–A5  ← E1  ADV1
Rule broken: 2.1.1, 2.3.2, 8.1.1
```

There is no written record of which command validates what, which fields a caller may set, or that
`vault_ids` is the access-control list. The knowledge exists only in the code, which is why F-12 and
F-14 were not obvious.

**Evidence (post-fix):** `docs/security/command-matrix.md` (caller model, enforcement layers, the
`vault_ids` ACL, and every command's session, ownership, validation and failure rules);
`docs/security/input-limits.md` (the G7 per-field maxima reproduced in the matrix);
`src-tauri/src/commands.rs` (`with_session`, `owned_vault`, `require_owned`, the `*_impl` bodies);
`src-tauri/src/validation.rs`; `src-tauri/src/models.rs` (`allowed_secret_keys`). *Pre-fix
evidence:* no validation or authorisation document in `docs/`.
**Fix:** command→caller matrix and per-command validation rules, including the ACL and the G7 limits.
**Status:** fixed — `6f9917a`. Pinned by `manual:document review (command matrix)` plus the code checks
`rust:ownership`, `static:command-validation`, `rust:command-bounds` and `static:command-scope`.

### F-17 — No length bounds on strings crossing IPC · P3

```
A1–A5  ← E1  ADV1
Rule broken: 2.2.1 (partial)
```

Display names, tags, notes, URLs and secret values are accepted at unbounded length. The renderer
does not send dangerous lengths today, but the backend is the trusted layer and does not bound what
arrives. There is no caller-supplied item URL field in the current schema; icon values are the only
URL-shaped input and G3 bounds them.

**Evidence:** no length checks in `validation` paths of `vault_manager.rs`; `models.rs` uses `String`.
**Fix:** `src-tauri/src/validation.rs` names per-field maxima and the manager applies them before any
mutation; UUID arguments are length-checked before parsing; the limits table is
`docs/security/input-limits.md`, and `src/util/limits.ts` mirrors the form-facing constants for
renderer `maxlength` hints.
**Status:** fixed - `82ce341`, review follow-up `8b399ee`. Pinned by `rust:command-bounds`
(`src-tauri/tests/compliance_bounds.rs`), with no-partial-write cases in `vault_manager.rs` and
`user_manager.rs`. The login verifier and the pre-auth password evaluator also reject an oversize
candidate before Argon2/zxcvbn runs.

### Controls that held

- The safe-view pattern is real: `SafeItem`/`SafeVault` structurally omit secret values, and
  `get_item_secret` is the only egress.
- Field-level access is correct: the field key must be legal for the item kind
  (`vault_manager.rs:711-720`).
- `update_item` takes explicit named fields; ids, timestamps and `vault_ids` are not caller-settable,
  so mass assignment is not available.
- All validation that exists is in Rust, not in Vue.

---

## Group 4 — Authentication and session

### F-18 — No master-password policy at registration · P2

```
A1  ← E1  ADV3
Rule broken: 6.2.1, 6.2.4, 6.2.11
```

`register_user` accepts any non-empty master password. The strength meter exists but is called only
from the item editors (`AccountEdit`, `NewAccountForm`); registration never invokes it. The backend
`zxcvbn(&password, &[])` call also passes an empty user-input list, so product names and context
words are not penalised even where the meter does run.

The master password is the only factor protecting the vault, so a weak one is a weak vault regardless
of Argon2id. The KDF raises the cost per guess; it does not make a guessable password unguessable.

**Evidence (post-fix):** `src-tauri/src/password_policy.rs` (12-character minimum, zxcvbn score 3
floor, name/product context and direct context check); `commands.rs` `register_user_impl` (policy
check before the session teardown) and `check_master_password` (pre-auth meter); `user_manager.rs`
`register` (second enforcement point); `src/components/views/RegisterView.vue` (backend rules with
per-rule indicators and vault-strength labels, disabled submit). *Pre-fix evidence:* `commands.rs` `register_user`; `commands.rs:330`; `RegisterView.vue:27`;
no strength call on the registration path.
**Fix:** `password_policy::ensure_master_password` requires at least 12 characters and a zxcvbn score
of 3 (of 4). zxcvbn's user-input list is the User's name plus `lockr`, `lockr password manager` and
`master password`; the candidate password is not passed as user input. A direct context check also
rejects a candidate containing the name or a product term. Both `register_user_impl` and
`UserManager::register` enforce the policy in Rust, and `register_user_impl` validates before
`end_session()` so a policy failure leaves the current User logged in. The rejection names only the
failed rule, never the candidate. The pre-auth `check_master_password` command drives the
registration hint; its evaluation carries backend-generated `rules` with per-rule met state and
`errorMessage`, so the UI renders the enforced thresholds, context and indicators rather than local
literals, and uses the same strength labels as vault-entry passwords. A post-failure registration
error is shown as a policy message only when the re-check is a policy rejection; arbitrary Io/serde
errors stay generic. The existing item strength path (`get_password_strength`,
`get_item_password_strength`) is unchanged.
**Status:** fixed - `cb5cec2`, review follow-up `0417228`. Pinned by `rust:password-policy`
(`password_policy::tests::{rejects_a_password_below_the_minimum_length,
rejects_common_and_product_passwords, accepts_a_strong_passphrase, context_words_lower_the_score,
context_list_contains_product_terms_and_not_the_password,
context_rule_rejects_name_and_product_substrings,
rules_mark_each_row_and_use_strength_labels,
rules_reflect_the_enforced_thresholds_and_context}`,
`commands::tests::{rust_password_policy_weak_registration_keeps_the_current_session,
rust_password_policy_accepts_a_strong_registration}`) and `renderer:password-policy`
(`tests/compliance/password-policy.test.ts`). The registration and strength meter remain unthrottled;
2.4.1 records that partial scope.

### F-19 — No idle or absolute session timeout · P2

```
A1–A3  ← E1  ADV3
Rule broken: 7.3.1, 7.3.2, 7.1.1
```

A session lasts from login until `logout` or process exit. `lock_vault` exists as a command but has
no renderer call site and no timer drives it. An unattended machine therefore leaves every vault
unlocked and every secret one reveal away.

**Evidence:** `commands.rs` `login_user` / `logout`; `lock_vault` registered at `lib.rs:61` with no
call site; no timer or inactivity listener anywhere in `src/`.
**Fix:** `src-tauri/src/session.rs` holds an idle deadline (15 minutes) and an absolute lifetime
(8 hours); every authenticated command checks it, and expiry tears the session down before returning
`session expired`. A background monitor in `lib.rs` calls `expire_if_due()` every 5 seconds, so an
unattended process is torn down even when no command arrives. The renderer's `useSessionTimeout`
drives a real logout after the idle timeout, resets on user interaction, reports that interaction to
the core through the throttled `touch_session`, and routes any expiry error to login. It asks the
core for the values through `get_session_policy`, keeps **no fallback copy**, and arms no UI timer if
that fetch fails (the core monitor still enforces both deadlines). `lock_vault` now has a real call
site: the sidebar's **Lock now** flushes, calls `lock_vault(None)`, then performs the full teardown
and returns to login.
**Status:** fixed — `4197403`, follow-ups `a528a70`, `c675cf2`. Pinned by
`rust:session-termination` (`commands::tests::rust_session_termination_rejects_after_logout`,
`..._rejects_after_idle_expiry`, `..._rejects_after_absolute_expiry`,
`..._expired_cannot_be_refreshed`, `rust_session_monitor_expires_without_a_command`), the clock tests
in `session::tests` (idle, absolute, activity, suspend, backwards wall clock, no revival), and
`renderer:idle-lock` (`tests/compliance/idle-lock.test.ts`) for idle expiry, absolute expiry,
activity throttling, listener cleanup, policy-fetch failure, expiry routing and failed-login state
clearing. Policy: `docs/security/auth-policy.md` §4–§7.
**Runtime unverified:** the 15-minute idle / 8-hour absolute desktop run in
`compliance-tests.md` §6 has not been performed; the deadlines are covered by fake-timer and clock
tests.

### F-20 — No documented authentication or session policy · P3

```
A1  ← E1  ADV1
Rule broken: 6.1.1, 7.1.1
```

There is no written statement of the master-password rules, the lock semantics, or the intended
session lifetime. Without it, F-18 and F-19 cannot be judged as defects rather than choices.

**Evidence:** no auth or session document in `docs/`.
**Fix:** `docs/security/auth-policy.md` states the master-password rules and their G5 deferral, every
lock trigger, the 15-minute idle and 8-hour absolute lifetimes with justification, activity
semantics (including read commands), the OS sleep/lock decision and its revisit trigger, and the
explicit non-claims.
**Status:** fixed — `4197403`. Documentation, cited by checklist rows 6.1.1 and 7.1.1. G5
(`cb5cec2`) replaced the master-password deferral in §2 with the enforced policy and throttle
semantics, and F-15/F-18 own the code that closes those gaps.

### Two standing deviations, not new findings

- **6.2.12 (breached-password check)** — a breach lookup needs a network call, which contradicts the
  local-first premise. Recorded in `security-level.md` §4 as a standing deviation.
- **6.3.3 (MFA)** — the only factor is the master password; the secret key is encrypted under it and
  is not independent possession. Recorded in `security-level.md` §4.2.

### Controls that held

- Password inputs are `type=password` on both auth screens, with an explicit reveal toggle.
- The exact password string is used for the KDF — no trimming or case folding.
- No forced rotation exists.
- `logout` flushes, locks every vault and zeroizes the cached password and key, so a terminated
  session is unusable (7.4.1).
- `delete_user` locks all vaults and zeroizes before deleting the profile, so account termination does
  end sessions (7.4.2). Profile *switching* is the separate F-13.

---

## Group 5 — Cryptography, files and data protection

### F-21 — Upload constraints are undocumented · P3

```
A6  ← E4  ADV2
Rule broken: 5.1.1
```

`accept="image/*"` plus a client-side `file.type.startsWith('image/')` check are the only stated
limits; there is no documented maximum size, dimension or format list. The transform bounds the
output (128×128, PNG/WebP), but the decode step accepts whatever the platform image decoder accepts,
and nothing records what that is.

**Evidence (post-fix):** `src/util/imageUpload.ts:5-19` (documented types and 5 MiB bound),
`:28,97` (guard before decode in both pipelines), `:82,183` (`readAsDataURL`), `:337` (`accept`);
`IconUpload.vue`; `docs/security/upload-spec.md`. *Pre-fix evidence:* `accept="image/*"` and a
client-side `file.type.startsWith('image/')` check were the only limits, and no upload spec existed.
**Fix:** `docs/security/upload-spec.md` documents PNG/JPEG/WebP input, a 5 MiB maximum checked
before `FileReader`/decode, and a 128×128 PNG output; the canvas re-encode is kept.
**Status:** fixed — `485357f`, review follow-up `b8939a2`. Pinned by `renderer:upload-rasterisation` (the decode/draw boundary
is mocked under jsdom; the test covers the size/type gate ordering and the 128×128 PNG re-encode
contract, not real pixel output) and `static:source-upload-accept` (the documented list and limit
exist and every upload pipeline runs the guard before `readAsDataURL`).

### F-22 — No cryptographic inventory · P3

```
A1, A2  ← E2  ADV3
Rule broken: 11.1.2 (partial), 11.2.2 (partial)
```

The primitives are discoverable in `crypto.rs` — Argon2id v0x13 with m=64 MiB, t=3, p=4; AES-256-GCM
with a 12-byte nonce; a 32-byte salt; `OsRng` for salt, nonce and secret key. There is no document
that lists them with their keys and uses, and ADR-0001 covers schema versioning rather than an
inventory.

The file format is `Base64(salt ‖ nonce ‖ ciphertext)` with a `schema_version` but **no algorithm
identifier**. Changing the cipher therefore requires a schema migration, not a per-file tag. That is
a reasonable choice; it is recorded here rather than in a document a reviewer can find.

**Evidence (post-fix):** `docs/security/crypto-inventory.md` (key hierarchy, sizes, algorithms,
parameters, storage, file formats, envelope choice and the no-algorithm-identifier decision);
`src-tauri/src/crypto.rs:43-57,95`; `vault_manager.rs` save/load; `user_manager.rs` register/login;
`ADR-0001`. *Pre-fix evidence:* primitives existed only in `crypto.rs`; ADR-0001 covered versioning,
not an inventory.
**Fix:** a crypto inventory, including the envelope choice. **Status:** fixed — `6f9917a`. Pinned by
`rust:crypto-attrs` (`src-tauri/tests/compliance_crypto.rs`), `rust:format-version`,
`static:deps-crypto`, `crypto::tests::test_fresh_nonce_each_encryption` and the document review
(11.1.2/11.2.2 are `manual:document review (crypto inventory)` rows).

### F-23 — Per-tier protection requirements are incomplete · P3

```
A1–A6  ← all  ADV1–ADV3
Rule broken: 14.1.2 (partial)
```

The threat model classifies assets into T1/T2/T3 and `secret-lifetime.md` defines handling for T1
field-key secrets. There is no single statement of what each tier requires — encrypted at rest,
masked in the UI, never logged, retention and retention on lock — so a future asset has no template
to follow.

**Evidence (post-fix):** `docs/security/threat-model.md` §2.1 (per-tier table: encryption at rest,
IPC exposure, masking/display, logging, retention on lock/teardown and integrity for T1/T2/T3);
`threat-model.md` §2 (asset classification); `secret-lifetime.md` §1; `logging-policy.md`.
*Pre-fix evidence:* tiers were classified, but handling rules were spread across documents and
incomplete.
**Fix:** a per-tier protection table alongside the asset classification. **Status:** fixed — `6f9917a`.
Pinned by `manual:document review (threat-model.md §2.1)` plus `rust:secret-surface`,
`rust:auth-logging` and `renderer:never-hold`.

### Controls that held

- AES-256-GCM, an approved AEAD mode, with a fresh 12-byte nonce per encryption.
- Argon2id v0x13 at m=64 MiB, t=3, p=4 — above the OWASP minimum of m=19 MiB, t=2, p=1.
- `OsRng` for every non-guessable value: 32-byte salt, 12-byte nonce, 32-byte secret key.
- No MD5 or SHA-1 anywhere; Argon2id is the only password KDF.
- Every filesystem-touching id is a parsed `Uuid`; `vault_path()` formats it, and free-text fields
  never reach a path — structural traversal resistance, asserted rather than assumed.
- Uploaded images are decoded, rasterised and re-encoded, so a polyglot never reaches the vault as
  markup.
- The shipped app makes no external HTTP call, so there is no TLS surface to misconfigure.

The one naming wart: `derive_key` is marked "(old)" in `crypto.rs` but is the live path used to wrap
the secret key in the user profile. It is correct — password-only derivation is what encrypts the
secret key — but the comment is misleading.

---

## Group 6 — Supply chain and release hygiene

### F-24 — No SBOM and no dependency inventory · P3

```
A1–A5  ← build  ADV4
Rule broken: 15.1.2
```

The lockfile is the only record of the 388 resolved packages; there is no generated SBOM, no
committed inventory, and no script that produces one. An assessor cannot answer "what ships in this
build" from a document, only by resolving the lockfile themselves.

**Evidence (post-fix):** `scripts/sbom.mjs` is a dependency-free CycloneDX 1.5 generator over
`yarn.lock` and `src-tauri/Cargo.lock`; `package.json` exposes it as `yarn sbom`; the output
`docs/security/sbom.json` is gitignored; `compliance.yml` generates it once and uploads the
`lockr-sbom` artifact, and `publish.yml` attaches the same file to the draft release as
`lockr-sbom.cdx.json`; `docs/security/supply-chain.md` records the inventory, commands, windows and
location. *Pre-fix evidence:* no `cyclonedx`/`syft`/SBOM tooling in the tree; `package.json` had no
audit or inventory script.
**Fix:** generate an SBOM from the committed lockfiles in CI/release and locally; keep the generated
artifact out of git. The generator covers both the npm and Rust graphs and produces a stable serial
from the sorted component purls.
**Status:** fixed — `c0b3180`, review follow-up `9592d42`. Pinned by `static:deps-inventory`
(`scripts/compliance/deps.mjs`), which runs the generator, validates the CycloneDX shape, root
version, component count and unique purls, and asserts the gitignore, CI and release wiring.

### F-25 — A known-vulnerable dev dependency with no remediation path · P3

```
A6  ← build  ADV4
Rule broken: 15.2.1
```

`vite` 6.4.3 carries five advisories: one high (`launch-editor` `fs.existsSync` bypass on Windows),
three moderate (editor CLI flag misinterpretation, `%` escaping, files outside `server.fs.allow`),
and one low (cross-origin script execution through custom middleware). All are fixed by upgrading.
None ships to the User — `vite` is a devDependency — but there is no audit script, no CI gate and no
stated remediation timeframe, so the next advisory will be found the same way this one was: by
accident.

**Evidence (post-fix):** `package.json` pins `vite` `^6.4.6` and the lockfile resolves 6.4.6;
`yarn npm audit` reports no direct-dependency advisories (the finding's dependency class);
`static:deps-audit` runs that audit, asserts the compliance workflow runs `yarn audit:rust` (which
invokes `cargo audit --file src-tauri/Cargo.lock`), and requires the 7/30/90-day windows in
`supply-chain.md`. `yarn audit:all` is the full-graph review; its current dev/build-only transitive
set is recorded in `supply-chain.md`. CI installs `cargo-audit` and runs the Rust audit before the
Rust tests. The
first Rust audit found seven vulnerabilities; the lockfile follow-up patched `cookie`, `ctutils`,
`quick-xml`, `serde_json` and `url`, and also cleared the `tokio` unsound warning and the yanked
`pin-project-lite`. The audit now exits 0 with the remaining warnings recorded in
`supply-chain.md`. *Pre-fix evidence:* dependency audit against the
committed lockfile reported five advisories against `vite` 6.4.3; `package.json` scripts contained
no audit step.
**Fix:** upgrade past the advisories, then add a fail-closed npm audit, a cargo audit in CI, and a
stated remediation window.
**Status:** fixed — `c0b3180`, Rust lockfile follow-up `f0c7772`, review follow-up `9592d42`.
Pinned by `static:deps-audit` (`scripts/compliance/deps.mjs`) and the `Rust dependency audit` step
in `compliance.yml`.

### F-26 — A dead network path and its token remain in source · P3

```
A2, A4  ← E4  ADV4
Rule broken: P-08 (source side), 13.3.1 (by margin)
```

`fetchBrandLogoAsBase64` still builds `https://img.logo.dev/name/<brand>?token=<VITE_LOGO_API_TOKEN>`
and `fetch()`es it, even though both call sites are commented out. The bundle is clean today because
Rollup tree-shakes the unreachable export — verified: 0 hits for the token or `logo.dev` in `dist/`.
But `VITE_*` values are inlined at build time wherever reachable code references them, so a single
re-enabled import, or a build change that keeps the module, puts both the token and the egress path
back in the bundle.

**Evidence (post-fix):** `src/util/imageUpload.ts` now contains only the standard
`processImageToBase64` pipeline and `selectImageFile`; `fetchBrandLogoAsBase64`,
`processApiLogoToBase64`, `getBackgroundColor`, the commented call sites and the unused
`manuallySetIcon` state are gone; `VITE_LOGO_API_TOKEN` is absent from the tracked tree, and no
`.env` entry remains. `static:bundle-secrets` scans `src/`, any local `.env` and the built bundle
for the function name, the token variable and `logo.dev`, so a re-added path or token fails before
it ships. *Pre-fix evidence:*
`imageUpload.ts:263-310`; commented call sites at `AccountEdit.vue:130` and
`NewAccountForm.vue:8`; bundle scan clean.
**Fix:** delete the function, its helpers and the commented call sites, and remove the token from
any local `.env`.
**Status:** fixed — `c0b3180`, review follow-up `9592d42`. Pinned by `static:bundle-secrets`
(`scripts/compliance/bundle.mjs`), which now checks source and any local `.env` as well as `dist/`.

### Controls that held

- `dist/` contains no seed fixture, no source map, no token and no dev-only module; 0 hits for
  `logo.dev`, `VITE_LOGO_API_TOKEN`, `fetchBrandLogoAsBase64`, `Dev seed data` or the current
  `src/seed.ts` fixture password. `src/` has 0 hits for the Logo.dev function, the token variable
  and the host. The bundle check derives that fixture needle from `MASTER_PASSWORD` in
  `src/seed.ts`; the historical `test12` value is no longer hard-coded in the check.
- The only external string literals in the bundle are `http://www.w3.org` (SVG namespace) and
  `https://vuejs.org` (Vue error text).
- The lockfile resolves 388 packages with no git, URL, file or portal resolutions and no non-default
  registry.

---

## Group 7 — Logging and error handling

### F-28 — Vault writes are not atomic · P2

```
A1–A5  ← E2  ADV3 (crash/loss, not attacker)
Rule broken: 16.5.3
```

`save_vault` encrypts in memory and then calls `std::fs::write(path, encrypted)`, which truncates the
existing file before writing the new bytes. A crash, power loss or full disk during that window
leaves a truncated or empty vault. The `.OLD` backup is written only during a schema migration
(`vault_manager.rs:248`), not on ordinary saves, so it is not a recovery path for this.

The fix is the standard one: write to a sibling temp file, fsync, then rename over the target.

**Evidence (post-fix):** `vault_manager.rs` `save_vault_with` serialises and encrypts in memory, then
`replace_file_atomically` creates a sibling `<id>.vault.tmp`, writes all bytes, calls `sync_all`, and
renames over the live file. The failed-save test injects an error after the temp file is synced and
before the rename. The only `fs::copy` remains `backup_vault_file`, called from the migration path.
*Pre-fix evidence:* `vault_manager.rs:292` `std::fs::write(path, encrypted)` truncates the target.
**Fix:** atomic replace (temp + fsync + rename). A failure before the rename leaves the previous file
untouched, keeps the vault dirty, and removes the temp file best-effort.
**Status:** fixed - `6bfd32c`, review follow-up `5d0735b`. Pinned by
`vault_manager::tests::rust_atomic_write_failure_before_rename_keeps_the_original` (failure injected
after the sync, before the rename) and
`vault_manager::tests::rust_atomic_write_temp_create_failure_keeps_the_original` (the temp file
cannot be created). Both assert the live file is byte-identical, the vault stays dirty, and the
original still decrypts. The tests cover the write window and the pre-rename window; a real crash or
power-loss run was not performed.

### F-27 — No logging of authentication, authorisation or errors · P3

```
A1–A5  ← E1  ADV1
Rule broken: 16.1.1, 16.3.1, 16.3.2, 16.3.4
```

There was no log sink. Successful and failed logins, authorisation denials and unexpected errors
were all unrecorded. For a local-first app this is a defensible choice, but it was an omission
rather than a decision: no logging policy said so, and a User had no way to see that someone tried
their master password.

**Evidence (post-fix):** `src-tauri/src/logging.rs` (the event type, the append writer, 1 MiB
rotation and the fail-open `record`); `src-tauri/src/error.rs`
(`is_unexpected`/`unexpected_code`, the one class list); `commands.rs` `login_user_impl` (success
after session adoption, verifier failure, lockout and unexpected verifier classes), `owned_vault`,
`get_item_by_id_impl` and `get_all_items_impl` (denials with the active user and vault ids),
`with_session`/`recording_errors` and `copy_item_secret_with` (unexpected classes before a generic
message masks them), `register_user_impl` and `get_users_impl`; `user_manager.rs`
`get_users_with_failures` (the corrupt-profile count); `lib.rs` construction. *Pre-fix evidence:*
no `log`/`tracing` dependency and no sink; two ad-hoc prints (`commands.rs:84`,
`user_manager.rs:59`).
**Fix:** `auth.log` in the app data directory records `login_success`, `login_failure`,
`login_lockout`, `denied user=… vault=…` and `error class=…`, one RFC 3339-stamped line each,
ids and classes only. The event type has no field that can carry free text, a payload or a secret
value. A success is written only after the session clock starts, so a post-verification failure
cannot leave a false success line. Rotation at 1 MiB keeps `auth.log` and `auth.log.1`; the file is
mode 0600 on Unix and inherits the per-user app data ACL on Windows. Writing is fail-open, so an
unwritable or full disk never changes an authentication or authorisation decision; the decisions
themselves remain fail-closed. Location, format, retention, access and the explicit non-claims - no
tamper evidence, no off-host copy, a pointer to the local wall clock - are in `logging-policy.md`.
**Status:** fixed — `184181e`, review follow-up `eb6f4ba`. Pinned by `rust:auth-logging`
(`src-tauri/tests/compliance_auth.rs`: one line per event with the documented ids/classes,
rotation to `auth.log.1` at the bound with one retained generation, and an unwritable sink that is
swallowed) plus in-module `commands::tests::{rust_auth_logging_records_login_success_and_failure,
rust_auth_logging_records_a_lockout, rust_auth_logging_records_authorization_denials,
rust_auth_logging_records_unexpected_error_classes,
rust_auth_logging_records_a_corrupt_profile_class,
rust_auth_logging_failure_does_not_block_authentication}`, which read the file and assert the
command path, and `error::tests::unexpected_classes_cover_control_failures_only`. **Manual residue:**
the desktop failed-login run (`logging-policy.md` §8) was not performed; the command-body tests
cover the same path against a real file but not the IPC hop.

### F-29 — Error strings and debug prints leak paths and identifiers · P3

```
A5  ← E1  ADV1
Rule broken: 16.5.1
```

`VaultError` derives `Display` from the underlying error. `Io(#[from] std::io::Error)` serialises as
`"IO error: <os message>"`, which includes the filesystem path, and serde errors likewise reach the
UI verbatim. Separately, `println!("id: {}", user_id)` prints a user identifier on every
`get_user` call, and `eprintln!` prints a profile path when a profile fails to parse.

None of these is a secret, but together they hand a renderer (or anyone reading a terminal) the app
data path and profile ids — useful reconnaissance for the filesystem-facing findings above.

**Evidence (post-fix):** `src-tauri/src/error.rs` gives every variant a stable `code()` and a generic
`message()`; `Display` is exactly `<code>: <message>` and `Serialize` uses it, so the command layer's
`map_err(|e| e.to_string())` crosses IPC without raw detail. `Io`/`Serialization` keep their payload
for `Debug` and expose it through `source()`. The ad-hoc `println!`/`eprintln!` calls are gone.
*Pre-fix evidence:* `error.rs:19-23`; `commands.rs:84`; `user_manager.rs:59`.
**Fix:** a UI-facing error type that carries a code and a generic message; raw `io::Error`, serde and
path detail stays in `Debug` and the source chain; the UUID parser's character/offset detail is
carried by a coded `invalid_id` error but stays in `Debug`/`source()`; identifiers are no longer
interpolated into not-found messages.
**Status:** fixed - `6bfd32c`, review follow-ups `5d0735b` and `d080a15`. Pinned by `rust:error-messages`
(`src-tauri/tests/compliance_error_messages.rs`): an I/O error's Display and IPC string contain no
path or OS text, a serde error's contain no line/column, every variant leads with its code, and
`Debug`/`source()` still hold the detail. `commands::tests::rust_uuid_traversal_rejects_non_uuid_ids`
pins the UUID parser boundary, and the session-expiry wire string keeps the renderer's
`session expired` substring.

### Controls that held

- No secret is logged: the security log records ids and class names only, and the renderer's
  `console.*` call sites stay on the `static:source-logs` allowlist.
- `logout` zeroizes the cached password and key, and `delete_user` does the same before removing the
  profile.
- The migration path does take a backup before rewriting (`vault_manager.rs:248`).

---

## Complete

All seven sweep groups are recorded. Totals across 106 rows: **35 met, 58 fixed, 4 partial, 3
deviated, 6 n/a, 0 unchecked**. The full set is 30 findings, all fixed: one P0 (F-14, G1), three P1
(F-09 G3, F-12 G1, F-30 G1), and the rest P2/P3. G2 closed the six Group 1 findings that were
fix-specified: F-01-F-04, F-06 and F-07. G3 closed F-09 (stored icon values) and F-21 (upload
limits). G4 closed F-13, F-19 and F-20. G5 closed F-15 (login throttling) and F-18 (master-password
policy). G6 closed F-10 (revealed secrets never expire) and F-11 (clipboard retains secrets); G7
closed F-17 (unbounded IPC strings); G8 closed F-28 (atomic vault writes) and F-29 (coded, generic
error surface); G9 closed F-27 (the local security log); G10 closed F-24 (generated SBOM), F-25
(dependency-audit gates) and F-26 (the dead Logo.dev path); G11 closed F-05 (the command allowlist);
G12 closed F-08 (egress allowlist), F-16 (command/validation matrix), F-22 (crypto inventory) and
F-23 (per-tier protection table).

The four remaining partial rows are T-09 and 13.4.2 (release-devtools absence), 13.4.1 (installer
payload contents) — all three blocked on a release artefact or desktop inspection — and 2.4.1
(registration and the strength meter remain unthrottled). The three deviations are 6.2.12
(breached-password corpus needs a network call), 6.3.3 (single-factor authentication) and T-15
(installer code signing; no signing pipeline or signed artefact). These are recorded as deviations
or partials, not silently fixed.

The G2 closures are pinned by static configuration/source/bundle checks. The desktop checks in
`tauri-config-baseline.md` §9.1–§9.3 and §9.5–§9.9 were **not run**, so no runtime behaviour is
claimed; see `audit-checklist.md` §0 and `security-level.md` §5. The G2 review follow-up `e0544cb`
also restored the drag-region double-click permission, removed the inline SVG style, and tightened
the CSP, capability and sourcemap pins.

The G12 close-out was re-run at the final head `572fd8b` (G11 review follow-up plus the 1.3.0
version bump). G12 changed documentation only: `security-level.md` §4.1, `command-matrix.md`,
`crypto-inventory.md`, `threat-model.md` §2.1, this file and the checklist. The only application
change after `15ccb22` is the 1.3.0 version bump; no security code changed.
The full automated suite and the row-by-row review are recorded in `audit-checklist.md` §0.
