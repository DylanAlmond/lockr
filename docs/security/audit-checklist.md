# Audit checklist

The repeatable instrument for the renderer security audit. Evidence for
[#73](https://github.com/DylanAlmond/lockr/issues/73) (parent [#63](https://github.com/DylanAlmond/lockr/issues/63)).

It contains **no findings**. A row is a question; the answer goes in `findings.md` and the row's
evidence cell. Run it against a pinned commit, and the diff between two runs is the regression report.

Grouped by **what you open to check it**, not by ASVS chapter: one code path often discharges rows
from several chapters, and chapter-grouping would make the sweep read the same file repeatedly. The
ASVS/Tauri id on each row preserves the standard mapping.

## How to run it

1. Pin the commit. Record it in the run header (§0).
2. Run the automated checks first (`scripts/compliance/*`, `cargo test`, `yarn test` once the harness
   from [#74](https://github.com/DylanAlmond/lockr/issues/74) exists). Fill status and evidence for
   every row with a `test-id`.
3. Walk the `manual:` rows in group order, recording what was inspected.
4. A row is never left blank. `n/a` requires a reason in Notes.
5. Findings go to `findings.md` with the citation format in `threat-model.md` §11; the checklist row
   links to the finding id.

**Status key:** ⬜ unchecked · ✅ met · ⚠️ partial · ❌ deviated · ➖ n/a · 🛠️ fixed.
Definitions in `evidence-standard.md` §3.

**Verification ids:** `static:<slug>` (scripts over config, source, or built artefact) ·
`rust:<slug>` (`src-tauri/tests/`, or in-module for command bodies needing `tauri::State`) ·
`renderer:<slug>` (vitest) · `manual:<reason>`.
The rule: every row has one, and `manual:` states why automation is not possible.

## 0. Run header

| Field | Value |
|---|---|
| Commit | `572fd8b` app code (G12 close-out plus the 1.3.0 version bump) |
| Date | 2026-12-08 |
| Runner | OpenCode session |
| Toolchain | Node 24.7.0 · Rust stable · Tauri 2.11.4 |
| Automated checks | re-run at G12 and passing: `yarn test:compliance` (30 active static checks; 0 pending), `cargo test` (128 lib + 29 integration), `yarn test` (14 files, 63), `yarn build`, `cargo audit` (0 vulnerabilities, 9 warnings) |
| Row diff | 106 rows parsed row-by-row (79 ASVS + 17 Tauri + 10 project): every row has a status, a test id or `manual:` reason, and notes; the pre-G1 instrument was 105 rows, and P-10 (added in G1) is the difference; totals match the stated counts |
| Runtime checks | **not run:** `tauri-config-baseline.md` §9.1–§9.3 and §9.5–§9.9 (dev load/HMR/invoke/CSP console, release load/font/icons, devtools, `Object.isFrozen`, `fetch` block, remote icon, opener rejection, double-click maximize). G3's manual tampered-vault/network-log check (§9.7) was also not run; the backend load-sanitisation test covers the stored-value half and the CSP static check covers the request half. G5's repeated-failure desktop run (`compliance-tests.md` §6) was not performed; the threshold/backoff is covered by Rust tests and the renderer path by a mocked-IPC UI test. G6's real-window reveal/blur/visibility run and OS-clipboard expiry/logout/close run (`secret-lifetime.md` §8.1–§8.5) were not performed; fake timers, jsdom events and a fake clipboard cover the predicates. G7's manual oversize invoke (`compliance-tests.md` §6) was not performed; the boundary, no-partial-write and representative renderer-form cases cover the automated half. G8's interrupted-save case is an automated injected failure after the synced temp file and before the rename; a real crash or power-loss run was not performed. G9's desktop failed-login run (`logging-policy.md` §8) was not performed; the command-body tests read a real `auth.log` through `login_user_impl` but not the IPC hop. Configuration rows below are static-only evidence |
| Rows (✅/🛠️/⚠️/❌/➖) | g1 3/15/1/1/3 · g2 15/8/0/0/1 · g3 3/10/1/0/0 · g4 5/8/0/2/0 · g5 9/4/0/0/2 · g6 0/6/2/0/0 · g7 0/7/0/0/0 — **total ✅ 35 · 🛠️ 58 · ⚠️ 4 · ❌ 3 · ➖ 6 · ⬜ 0 (106 rows)** |

---

## 1. Configuration, capabilities and build settings

| ID | Requirement | Verification | Status | Notes |
|---|---|---|---|---|
| T-01 | `app.security.csp` is set; no `unsafe-eval`/`unsafe-inline` for scripts | `static:csp` | 🛠️ | F-01 fixed (`abd37db`, follow-up `e0544cb`) — every production directive pinned exactly; `script-src 'self'`, IPC-only `connect-src`. **Runtime unverified** (baseline §9.1, §9.6) |
| T-02 | `devCsp` set separately; dev relaxations never ship | `static:csp-dev` | 🛠️ | F-01 fixed (`abd37db`, follow-up `e0544cb`) — full dev policy pinned exactly, including loopback ws 1420/1421; `script-src 'self'`. **Runtime unverified** (baseline §9.1 HMR/CSP console) |
| T-03 | `dangerousDisableAssetCspModification` absent/false, so Tauri injects nonces | `static:csp-injection` | ✅ | unset → default `false`; Tauri nonce/hash injection stays intact under the new CSP |
| T-04 | Capabilities are least privilege; no cross-window merge | `static:capabilities` | 🛠️ | F-04 fixed (`abd37db`, follow-up `e0544cb`) — exact eight-entry set; `core:default`/`core:window:default` removed and drag-region double-click restored. **Runtime unverified** (baseline §9.1, §9.9) |
| T-05 | Commands are scoped per window/capability, not all-to-all | `static:command-scope` | 🛠️ | F-05 fixed (`586fdea`, review follow-up `15ccb22`) — `build.rs` `COMMANDS` → `AppManifest::commands`; the `default`/`main` capability grants the matching 35 `allow-*` permissions; `static:command-scope` pins all three lists. The single `main` window is granted all 35, so today's blast radius is unchanged; the allowlist is fail-closed for future additions. **Manual denied invoke not performed** (`compliance-tests.md` §6) |
| T-06 | IPC args deserialise into concrete types and are validated | `static:command-validation` + `rust:command-bounds` | 🛠️ | F-17 fixed (`82ce341`, follow-up `8b399ee`) — command signatures use concrete serde types (no `serde_json::Value`), and per-field bounds plus bounded ids are enforced before mutation |
| T-07 | Isolation pattern used, or its absence recorded as a decision | `manual:declined in tauri-config-baseline.md §6` | ✅ | Declined, recorded |
| T-08 | `freezePrototype` is `true` | `static:freeze-prototype` | 🛠️ | F-03 fixed (`abd37db`). **Runtime unverified** (baseline §9.5 `Object.isFrozen`) |
| T-09 | Devtools unavailable in release builds | `manual:launch release build, attempt inspector` | ⚠️ | No `devtools` Cargo feature; release artefact not inspected |
| T-10 | No source maps in the release bundle | `static:bundle-sourcemaps` + `static:sourcemap-config` | 🛠️ | F-07 fixed (`abd37db`, follow-up `e0544cb`) — `build.sourcemap` is exactly `TAURI_ENV_DEBUG === 'true'`; release `dist/` has zero maps and zero `sourceMappingURL` |
| T-11 | `withGlobalTauri` is `false` | `static:config-global-tauri` | ✅ | unset → default `false` |
| T-12 | Single-instance plugin first, `argv`/`cwd` treated as untrusted | `manual:not present in 1.3.0` | ➖ | No single-instance plugin; row stays for a future addition |
| T-13 | Deep links statically configured; URL shape validated | `manual:not present in 1.3.0` | ➖ | No deep-link plugin |
| T-14 | Updater artifacts signed, key pinned, HTTPS endpoints | `manual:not present in 1.3.0` | ➖ | No updater |
| T-15 | Installers code-signed per platform | `manual:signtool/codesign on release artifact` | ❌ | No signing pipeline or signed release artefact in this project; recorded as a standing deviation (`security-level.md` §4–§5 and the map's out-of-scope), not silently fixed |
| T-16 | Headers supply nosniff and the supported security set | `static:headers` | 🛠️ | F-06 fixed (`abd37db`) — nosniff, CORP, COOP and Permissions-Policy set. **Runtime unverified** (response headers not observed on a running webview) |
| T-17 | Opener scope narrower than `opener:default` | `static:capabilities-opener` | 🛠️ | F-02 fixed (`abd37db`, follow-up `e0544cb`) — opener permission, Cargo plugin, JS package and `lib.rs` registration removed. **Runtime unverified** (baseline §9.8 opener rejection) |
| 8.2.1 | Function-level access restricted to explicit permission | `static:capabilities` | 🛠️ | F-04 fixed (`abd37db`, follow-up `e0544cb`) — eight explicit permissions, each with a call site, including drag-region double-click |
| 13.1.1 | All communication needs documented, including destinations | `manual:document review (security-level.md §4.1 egress allowlist)` | 🛠️ | F-08 fixed (`6f9917a`) — `security-level.md` §4.1 lists every permitted destination (Tauri IPC, `'self'`, `data:` images, dev-only loopback HMR, OS clipboard) with why and the enforcing boundary, and states the denied set. `static:csp`/`static:csp-dev` and `static:bundle-external-hosts` pin the config and bundle side; the only external literals are `w3.org` and `vuejs.org`, neither fetched |
| 13.2.2 | Local interfaces reachable only with least privilege | `static:capabilities` | 🛠️ | F-04 fixed (`abd37db`, follow-up `e0544cb`) — opener surface removed and the window capability reduced to used permissions |
| 13.2.4 | Allowlist defines external resources the app may contact | `static:csp` + `static:bundle-external-hosts` + `static:source-url-attrs` | 🛠️ | F-01 fixed (`abd37db`) — `connect-src` allows IPC only, `img-src 'self' data:` and `font-src 'self'`; F-09 fixed in G3 (`485357f`, follow-up `b8939a2`) — stored icon values are validated on write/load and guarded before `src` |
| 13.3.1 | Secrets are not in source or build artifacts | `static:bundle-secrets` | 🛠️ | F-26 fixed (`c0b3180`, review follow-up `9592d42`) — the dead `fetchBrandLogoAsBase64` helper path and its commented call sites are removed from `src/`; no `.env` entry remains, and `static:bundle-secrets` scans source, any local `.env` and `dist/` |
| 13.3.2 | Access to secret assets follows least privilege | `static:bundle-secrets` | 🛠️ | F-26 fixed (`c0b3180`) — `.env` is untracked, the dead token is removed, and the check rejects a reintroduced entry |

---

## 2. Renderer injection and secret exposure

| ID | Requirement | Verification | Status | Notes |
|---|---|---|---|---|
| 1.2.1 | Output encoding matches the context written into | `static:source-injection-sinks` | ✅ | 0 hits for `v-html`/`innerHTML`/`outerHTML`/`document.write`/`insertAdjacentHTML`/`srcdoc`/`DOMParser`; text goes through Vue interpolation |
| 1.2.2 | Dynamically built URLs are encoded and protocol-restricted | `static:source-url-attrs` | 🛠️ | F-09 fixed (`485357f`, follow-up `b8939a2`) — all nine `<img :src>` bindings call `safeIconUrl`, which enforces the `data:image/(png\|webp);base64,` prefix, base64 decodability and safe app-relative paths. The Rust validator is authoritative and additionally checks the image signature. **Runtime unverified** (baseline §9.7 manual tampered-vault/network-log check not run) |
| 1.2.3 | Dynamically built JS/JSON is injection-safe | `static:source-injection-sinks` | ✅ | No runtime template compilation; 0 hits for `new Function`/`eval(`/`compile(` |
| 1.3.2 | No `eval` or dynamic code execution | `static:source-eval` | ✅ | 0 hits in `src/` |
| 1.3.3 | Dangerous-context data is sanitised and length-limited | `rust:command-bounds` | 🛠️ | F-17 fixed (`82ce341`, follow-up `8b399ee`): every caller-supplied string has a named maximum in `src-tauri/src/validation.rs`, enforced before any mutation. Renderer `maxlength` mirrors `src/util/limits.ts`; the table is `input-limits.md` |
| 1.3.4 | User-supplied SVG validated/sanitised | `renderer:upload-rasterisation` | ✅ | Uploads are restricted to PNG/JPEG/WebP and re-encoded to 128×128 PNG; an SVG is rejected before decode. The renderer test mocks the decode/draw boundary (jsdom has no rasteriser) and pins the pipeline contract |
| 1.5.2 | Deserialisation uses an allowlist of types | `rust:serde-targets` | ✅ | Backend deserialises into concrete structs; renderer `invoke<T>` is an erased assertion but receives JSON, not code |
| 3.2.1 | Controls prevent rendering in the wrong context | `static:source-injection-sinks` | ✅ | Same evidence as 1.2.1 |
| 3.2.2 | Text rendered with text APIs, not HTML sinks | `static:source-injection-sinks` | ✅ | Same evidence as 1.2.1 |
| 3.4.3 | CSP sets `object-src`, `base-uri`, and an allowlist | `static:csp` + `static:source-inline-style` | 🛠️ | F-01 fixed (`abd37db`, follow-up `e0544cb`) — `default-src`/`script-src`/`style-src`/`img-src`/`font-src` are `'self'` (`img-src` adds `data:`), `object-src`/`base-uri`/`frame-ancestors`/`form-action` are `'none'`; no literal inline style attributes remain in `src/` markup. **Runtime unverified** (baseline §9.1, §9.6) |
| 3.4.4 | `X-Content-Type-Options: nosniff` on responses | `static:headers` | 🛠️ | F-06 fixed (`abd37db`) |
| 3.4.5 | Referrer policy limits path/query leakage | `manual:Tauri 2.11 cannot set Referrer-Policy; met by exclusion` | ✅ | `HeaderConfig` is a closed set without `Referrer-Policy` (baseline §3). After G2 closes `connect-src`/`img-src` and removes opener, residual referrer egress needs an outbound request the renderer cannot make. Met by exclusion, not by configuration |
| 3.5.5 | `postMessage` dropped unless origin trusted and syntax valid | `static:source-postmessage` | ✅ | 0 listeners in `src/`; IPC is `invoke` only |
| 3.7.2 | Automatic redirects only to allowlisted destinations | `static:source-navigation` | ✅ | 0 `href`/`action`/`formaction`/`window.open`; router targets are constants or encoded params |
| 14.2.1 | Sensitive data never placed in a URL or query | `static:source-url-secrets` | ✅ | 0 secret tokens in `src/router`, `useSearch`, `useRouterHistory` |
| 14.2.3 | Defined sensitive data not sent to untrusted parties | `static:csp` + `static:bundle-external-hosts` + `static:source-url-attrs` | 🛠️ | F-09 fixed (`485357f`, follow-up `b8939a2`) — G2's `img-src 'self' data:` and IPC-only `connect-src` block the fetch; G3 rejects a remote stored icon on write and sanitises it on load, then the renderer guard keeps it out of `src`. **Runtime unverified** (baseline §9.7 not run) |
| 14.3.1 | Authenticated data cleared when the session ends | `renderer:reveal-timeout` + `renderer:editor-draft-teardown` + `renderer:never-hold` + `rust:clipboard-expiry` | 🛠️ | F-10 and F-11 fixed (`4bde28c`, follow-up `00e27d6`) — reveal values drop after 10 s or on blur/visibility, editor drafts drop on unmount/route/item change, and every session teardown clears a still-tracked clipboard secret. The renderer still cannot zeroize a JS string (R-S7); this bounds reachability. **Runtime unverified** (`secret-lifetime.md` §8.1–§8.5) |
| 14.3.2 | Anti-caching headers keep sensitive data out of caches | `manual:custom protocol serves static assets only; no sensitive HTTP response` | ➖ | Vault data travels over IPC, which is not an HTTP cache participant |
| 14.3.3 | Browser storage holds no sensitive data | `static:source-storage` + `renderer:never-hold` | ✅ | 0 hits for `localStorage`/`sessionStorage`/`indexedDB`; `renderer:never-hold` also asserts a revealed value is absent from storage, the URL and the active-item record |
| P-03 | Reveal re-masks within 10 s and on blur/visibility | `renderer:reveal-timeout` | 🛠️ | F-10 fixed (`4bde28c`, follow-up `00e27d6`) — `useSecretReveal` owns one 10-second timer and one ref-counted `window` `blur`/document `visibilitychange` listener set; AccountDetails, CardDetails and the `Input` password toggle use it, and hiding nulls the value so the next reveal refetches. **Runtime unverified** (`secret-lifetime.md` §8.1–§8.2) |
| P-04 | Clipboard compare-and-cleared at 30 s, cleared on logout | `rust:clipboard-expiry` + `renderer:clipboard-expiry` | 🛠️ | F-11 fixed (`4bde28c`, follow-up `00e27d6`) — `copy_item_secret` reads the secret in Rust and writes the OS clipboard; a BLAKE2s digest drives a 30-second compare-and-clear, logout clears a still-matching value, and window close is best effort. The renderer only asks the core and shows a cosmetic 2-second label. **Runtime unverified** (`secret-lifetime.md` §8.3–§8.5; OS clipboard) |
| P-05 | Never-hold list respected | `renderer:never-hold` | ✅ | No store/URL/storage path holds a secret; console calls log history and labels, not values (the `seed.ts` fixture logs a test password but is not bundled). `renderer:never-hold` now asserts a revealed value is absent from `localStorage`, `sessionStorage`, the URL and `appStore.activeItem` |
| P-06 | Masking invariant | `renderer:masking` | ✅ | Masks expose nothing of the value except the card number's last four digits, by design (R-S6) |
| P-07 | No false zeroization of JS strings | `static:source-zeroization` | ✅ | 0 scrub attempts; the policy forbids them (R-S7) |

---

## 3. IPC and authorisation

| ID | Requirement | Verification | Status | Notes |
|---|---|---|---|---|
| 2.1.1 | Input-validation rules documented per data item | `manual:document review (command-matrix.md)` | 🛠️ | F-16 fixed (`6f9917a`) — `command-matrix.md` documents every command's typed arguments, per-field maxima from `input-limits.md`, kind/field-key rules and no-partial-write behaviour. The G7 table is reproduced in the matrix; `rust:command-bounds` pins enforcement |
| 2.2.1 | All input validated against allowlists/patterns/ranges | `static:command-validation` + `rust:command-bounds` + `renderer:input-limits` | 🛠️ | UUIDs parsed, kinds and field keys checked; F-17 fixed (`82ce341`, follow-up `8b399ee`) adds per-field maxima and bounded id arguments checked at the trusted layer before any write |
| 2.2.2 | Validation enforced at a trusted layer | `static:command-validation` + `rust:command-bounds` | ✅ | Checks live in `commands.rs`, `vault_manager.rs`, `user_manager.rs` and the shared `validation.rs`, never only in Vue |
| 2.3.2 | Documented business-logic limits implemented | `rust:login-rate-limit` + `manual:document review (command-matrix.md, auth-policy.md §2)` | 🛠️ | G5 (`cb5cec2`, follow-up `0417228`) documents and implements the master-password and login-attempt limits. G12/F-16 (`6f9917a`; `command-matrix.md`) documents the remaining per-command business rules: the ownership ACL, the kind/field allowlists, card expiry, icon rules and the no-partial-write contract. Registration and the strength meter remain unthrottled; that residue stays on row 2.4.1 |
| 2.4.1 | Anti-automation controls on abusable functions | `rust:login-rate-limit` + `renderer:login-throttle` | ⚠️ | Login is throttled (F-15 fixed, `cb5cec2`, follow-up `0417228`): five failures within a 15-minute window lock the installation for 5 minutes, then a fresh five at 10 minutes and the 15-minute cap, with an installation-wide counter, success reset, persistence, escalation decay and a verifier that is never called while locked. Registration and `check_master_password` remain unthrottled (follow-up), so the row is partial |
| 8.1.1 | Function- and data-authorisation rules documented | `manual:document review (command-matrix.md)` | 🛠️ | F-16 fixed (`6f9917a`) — `command-matrix.md` names `vault_ids` as the ACL, the active User as the caller identity, `owned_vault`/`require_owned` as the enforcement path, the bulk-read filters and the `get_item_by_id` item→vault resolution. The matrix also records the pre-login commands that intentionally have no ACL |
| 8.2.2 | Data-specific access requires explicit permission (IDOR/BOLA) | `rust:ownership` | 🛠️ | F-12 and F-14 fixed (`ea18e51`, `ed31981`): every vault/item/secret command proves `vault_id ∈ active_user.vault_ids`; deletion adds re-auth and a tombstone rename |
| 8.2.3 | Field-level read/write restricted (BOPLA) | `rust:secret-surface`, `rust:secret-kind` | ✅ | `SafeItem`/`SafeVault`/`SafeUser` structurally omit secrets; `get_item_secret` is the only egress and validates kind + field key |
| 8.3.1 | Authorisation enforced at a trusted layer | `rust:ownership` | 🛠️ | F-12 fixed (`ea18e51`, `ed31981`): the core resolves the ACL before touching the unlocked map; renderer-supplied ids gain no access |
| 15.3.1 | Only required fields returned from data objects | `rust:secret-surface` | 🛠️ | F-30 fixed (`ea18e51`, follow-up `ed31981`) — Safe-view pattern; `SafeUser` now keeps `encrypted_secret_key` and `vault_ids` out of IPC; note bodies and identity PII remain, by product design |
| 15.3.3 | Mass assignment prevented with per-action allowlists | `rust:update-allowlist` | ✅ | `update_item` takes explicit named fields; ids, timestamps and `vault_ids` are not caller-settable |
| P-01 | Renderer untrusted for authorisation (R1/R2) | `rust:ownership` | 🛠️ | F-12 fixed (`ea18e51`, `ed31981`): the core resolves ownership itself instead of trusting the ids the renderer sends |
| P-10 | Pre-login profile reads expose only safe fields (A2/ACL stay backend-side) | `rust:secret-surface` | 🛠️ | F-30 fixed (`ea18e51`, `ed31981`, 15.3.1 / A2): `get_users`/`get_user`/`get_user_by_id` return `SafeUser`; `encrypted_secret_key` and `vault_ids` never cross IPC. Pinned by `rust_secret_surface_safe_user_omits_secret_material` and `commands::tests::get_user_by_id_returns_the_requested_profile` |
| P-02 | Switching the active User ends every prior session | `rust:profile-switch-lock` | 🛠️ | F-13 fixed (`4197403`) — `login_user`/`register_user` run the shared teardown first: flush, lock every vault, zeroize the cached credentials, clear the prior User. Pinned by `commands::tests::rust_profile_switch_lock_ends_prior_sessions` and `..._zeroizes_prior_credentials` |

---

## 4. Authentication and session

| ID | Requirement | Verification | Status | Notes |
|---|---|---|---|---|
| 6.1.1 | Rate limiting and anti-automation documented | `manual:document review (auth policy)` | 🛠️ | F-20 fixed (`4197403`) — `auth-policy.md` §2 documents the single-factor posture and exact-password rule; G5 (`cb5cec2`) replaces the deferral there with the enforced 12-character/score-3 policy and the 5-failure lockout |
| 6.2.1 | Minimum password length enforced | `rust:password-policy` | 🛠️ | F-18 fixed (`cb5cec2`) — registration requires at least 12 characters; the check runs in the command before `end_session()` and again in `UserManager::register` |
| 6.2.4 | New passwords checked against common passwords | `rust:password-policy` | 🛠️ | F-18 fixed (`cb5cec2`) — zxcvbn score 3 (of 4) floor at registration; common passwords and the User's name/product terms are penalised by the user-input list |
| 6.2.6 | Password inputs use `type=password` | `static:source-password-inputs` | ✅ | `RegisterView.vue:54`, `LoginView.vue:102` |
| 6.2.8 | Passwords verified exactly, no truncation/case change | `rust:password-verbatim` | ✅ | The exact string is fed to the KDF; no trim or case folding in `user_manager.login` |
| 6.2.10 | No forced periodic credential rotation | `rust:no-rotation` | ✅ | `User` has no expiry or rotation field; no prompt exists |
| 6.2.11 | Context-specific word list blocks guessable passwords | `rust:password-policy` | 🛠️ | F-18 fixed (`cb5cec2`) — zxcvbn user inputs are the User's name, `lockr`, `lockr password manager` and `master password`; the candidate password is not added as an input |
| 6.2.12 | Breached-password check | `manual:standing deviation (local-first)` | ❌ | `security-level.md` §4 — a breach lookup needs a network call |
| 6.3.1 | Brute-force/credential-stuffing controls | `rust:login-rate-limit` + `renderer:login-throttle` | 🛠️ | F-15 fixed (`cb5cec2`, follow-up `0417228`) - five failures within a 15-minute window lock the installation for 5 minutes; a served lockout resets the count, a fresh five doubles to 10 minutes and then the 15-minute cap, the escalation decays after 24 h, state persists in `login-throttle.state`, the counter is installation-wide across every profile, and the locked `attempt` never calls the verifier; successful login resets |
| 6.3.3 | MFA, or a combination of single factors | `manual:standing deviation (single factor)` | ❌ | `security-level.md` §4.2 — the secret key is not independent possession |
| 7.1.1 | Inactivity and absolute lifetimes documented with justification | `manual:document review (session policy)` | 🛠️ | F-20 fixed (`4197403`) — `auth-policy.md` §4–§5 states 15 min idle / 8 h absolute, the reasoning, activity semantics (reads and reported interaction count; no heartbeat revival), the 5-second core monitor and the OS sleep/lock decision |
| 7.3.1 | Inactivity timeout forces re-authentication | `renderer:idle-lock` + `rust:session-termination` | 🛠️ | F-19 fixed (`4197403`, follow-ups `a528a70`, `c675cf2`) — the core rejects a command past the 15-minute idle deadline and a 5-second monitor calls `expire_if_due` even with no command; the renderer timer calls logout and reports real interaction through the throttled `touch_session`. Pinned by `idle-lock.test.ts`, `rust_session_monitor_expires_without_a_command` and `rust_session_termination_rejects_after_idle_expiry` |
| 7.3.2 | Absolute maximum session lifetime | `rust:session-termination` | 🛠️ | F-19 fixed (`4197403`, follow-ups `a528a70`, `c675cf2`) — 8-hour cap from login, unaffected by activity; the core monitor enforces it without a command. Pinned by `session::tests::absolute_lifetime_expires_despite_activity`, `a_backwards_wall_clock_cannot_extend_the_session` and `commands::tests::rust_session_termination_rejects_after_absolute_expiry` |
| 7.4.1 | A terminated session cannot be used again | `rust:session-termination` | ✅ | `logout`/expiry flush, lock every vault and zeroize the cached password and key; a locked vault is unreachable. G4's teardown is shared by logout, expiry and profile switch (`4197403`); the sidebar **Lock now** calls `lock_vault(None)` and then the same teardown |
| 7.4.2 | Terminating an account terminates its sessions | `rust:profile-switch-lock` | ✅ | `delete_user` locks and zeroizes before removing the profile; G4 extends the same teardown to `login_user`/`register_user`, so switching User ends every prior session (`4197403`) |

---

## 5. Cryptography, files and data protection

| ID | Requirement | Verification | Status | Notes |
|---|---|---|---|---|
| 5.1.1 | Permitted file types, extensions and max sizes documented | `static:source-upload-accept` + `renderer:upload-rasterisation` | 🛠️ | F-21 fixed (`485357f`, follow-up `b8939a2`) — `upload-spec.md` documents PNG/JPEG/WebP input, a 5 MiB maximum checked before `FileReader`/decode, and 128×128 PNG output; the static check pins the list, limit and the upload pipeline's guard ordering, the renderer test pins the re-encode contract |
| 5.2.2 | Accepted files checked so content matches extension | `renderer:upload-rasterisation` | ✅ | The file is decoded as an image, drawn to canvas and re-encoded PNG; a non-image polyglot fails to decode. The renderer test mocks the decode/draw boundary and covers pipeline order, not real pixel output |
| 5.3.2 | File paths built from trusted/internal data | `rust:uuid-traversal` | ✅ | Every id is parsed to `Uuid` before `vault_path()` formats it; free-text fields never reach a path |
| 5.4.1 | Download filenames validated or app-generated | `manual:no export/download feature in 1.3.0` | ➖ | Import/export are disabled "coming soon" in Settings |
| 11.1.2 | Cryptographic inventory lists keys, algorithms, uses | `manual:document review (crypto-inventory.md)` | 🛠️ | F-22 fixed (`6f9917a`) — `crypto-inventory.md` records the key hierarchy and sizes, Argon2id/AES-256-GCM parameters, salts and nonces, storage, file formats, envelope choice and verification ids. `rust:crypto-attrs` and `static:deps-crypto` pin the implementation side |
| 11.2.1 | Industry-validated crypto implementations | `static:deps-crypto` | ✅ | `argon2` 0.5 and `aes-gcm` 0.11, both maintained RustCrypto crates |
| 11.2.2 | Crypto agility: algorithms/keys can be swapped | `rust:format-version` + `manual:document review (crypto-inventory.md §4)` | 🛠️ | F-22 fixed (`6f9917a`) — `schema_version` enables migration, and `crypto-inventory.md` §4 records the deliberate absence of a per-file algorithm identifier: a cipher/KDF change is a schema migration (ADR-0001), not a per-file tag. `rust:format-version` pins the version field |
| 11.3.2 | Approved ciphers and modes (AEAD) | `rust:crypto-attrs` | ✅ | AES-256-GCM, 12-byte nonce |
| 11.4.1 | Approved hash functions | `rust:crypto-attrs` | ✅ | No MD5/SHA-1 anywhere; Argon2id is the only KDF |
| 11.4.2 | Passwords stored with a computationally intensive KDF | `rust:crypto-attrs` | ✅ | Argon2id v0x13, m=64 MiB, t=3, p=4 — above the OWASP minimum |
| 11.5.1 | Non-guessable values from a CSPRNG with ≥128 bits | `rust:crypto-attrs` | ✅ | `OsRng` for the 32-byte salt, 12-byte nonce and 32-byte secret key |
| 12.2.1 | TLS for all external HTTP, no insecure fallback | `static:bundle-external-hosts` | ✅ | The shipped app makes no external HTTP call; the only `http://` is the dev server |
| 12.3.2 | TLS clients validate certificates | `manual:no external TLS calls in 1.3.0` | ➖ | Nothing to validate; revisit with any updater or network feature |
| 14.1.1 | Sensitive data identified and classified | `manual:document review (threat-model.md §2)` | ✅ | A1–A6 in three tiers; §2.1 now states the per-tier requirements |
| 14.1.2 | Each protection level has documented requirements | `manual:document review (threat-model.md §2.1)` | 🛠️ | F-23 fixed (`6f9917a`) — `threat-model.md` §2.1 gives T1/T2/T3 requirements for encryption at rest, IPC exposure, masking/display, logging, retention on lock/teardown and integrity, with the note-body T2 decision and the bounded-erasure caveat stated |

**Scope note:** these rows assert configuration and usage facts (primitives, parameters, formats).
They are not cryptanalysis; correctness of the vault format is ADR-0001's authority (threat model
AS6).

---

## 6. Supply chain and release hygiene

| ID | Requirement | Verification | Status | Notes |
|---|---|---|---|---|
| 13.4.1 | No VCS metadata shipped in the deployment | `manual:inspect installer payload` | ⚠️ | `dist/` contains no `.git`/`.svn`; the installer payload was not available to inspect |
| 13.4.2 | Debug modes disabled in production | `manual:release build, attempt inspector` | ⚠️ | No `devtools` Cargo feature; no release artefact to confirm against |
| 15.1.2 | SBOM/inventory of third-party libraries maintained | `static:deps-inventory` | 🛠️ | F-24 fixed (`c0b3180`, review follow-up `9592d42`) — `scripts/sbom.mjs` generates a CycloneDX 1.5 SBOM from `yarn.lock` and `src-tauri/Cargo.lock`; the output is gitignored, uploaded as the `lockr-sbom` CI artifact and attached to the release as `lockr-sbom.cdx.json`; `supply-chain.md` records the inventory and location |
| 15.2.1 | No component past its remediation timeframe | `static:deps-audit` | 🛠️ | F-25 fixed (`c0b3180`, Rust lockfile follow-up `f0c7772`, review follow-up `9592d42`) — `vite` 6.4.6 clears the five advisories; `yarn npm audit` is clean for direct dependencies; CI runs `yarn audit:rust` (`cargo audit`), which found and cleared seven Rust vulnerabilities; the 7/30/90-day windows, the full-graph `yarn audit:all` review and the remaining warnings are in `supply-chain.md` |
| 15.2.3 | Production contains only required functionality | `static:bundle-dead-code` + `static:sourcemap-config` | 🛠️ | F-07 fixed (`abd37db`, follow-up `e0544cb`) — `dist/` has no seed fixture, no source map, no token, no dev-only module; the release sourcemap guard is asserted exactly rather than incidentally (release build) |
| 15.3.6 | JavaScript resists prototype pollution | `static:freeze-prototype` | 🛠️ | F-03 fixed (`abd37db`) — `freezePrototype: true` |
| P-08 | Disabled-feature code and tokens absent from the bundle | `static:bundle-secrets` | 🛠️ | F-26 fixed (`c0b3180`, review follow-up `9592d42`) — `dist/` has 0 hits for `logo.dev`, `VITE_LOGO_API_TOKEN`, `fetchBrandLogoAsBase64`, `Dev seed data` or the current `src/seed.ts` fixture password; `src/` has 0 hits for the three Logo.dev needles; no `.env` token remains. The check derives the fixture needle from `MASTER_PASSWORD` rather than hard-coding the historical `test12`, and rejects a reintroduced `.env` token |
| P-09 | No network egress from the renderer | `static:csp` + `static:bundle-external-hosts` + `static:source-url-attrs` | 🛠️ | F-09 fixed (`485357f`, follow-up `b8939a2`) — G2's CSP blocks the remote fetch, G3's validator rejects/sanitises the stored value, and `safeIconUrl` is the only path to `src`. G10/F-26 (`c0b3180`) removed the dormant `fetch(logoUrl)` from source. **Runtime unverified** (baseline §9.7 not run). The only bundle host literals are `w3.org` and `vuejs.org` |

---

## 7. Logging and error handling

| ID | Requirement | Verification | Status | Notes |
|---|---|---|---|---|
| 16.1.1 | A log inventory covers events, format, storage, access, retention | `manual:document review (logging policy)` | 🛠️ | F-27 fixed (`184181e`) — `logging-policy.md` inventories every event and field, the line format, the app-data location, the 1 MiB × two-file rotation/retention, the access model, and the explicit non-claims (not tamper-evident, not off-host) |
| 16.2.5 | Logging of sensitive data follows its protection level | `static:source-logs` + `rust:auth-logging` | 🛠️ | F-29 fixed (`6bfd32c`, follow-ups `5d0735b`, `d080a15`) — `auth.log` carries ids and class names only; the `SecurityEvent` type has no field that can hold a value, payload, path or message. `rust:auth-logging` reads the file and asserts the password never appears; the renderer console allowlist is unchanged and green, and the two identifier/path prints are gone |
| 16.3.1 | Authentication success and failure are logged | `rust:auth-logging` | 🛠️ | F-27 fixed (`184181e`) — `login_success`, `login_failure` and `login_lockout` lines with the profile id and retry window only. Pinned by `src-tauri/tests/compliance_auth.rs` and the in-module login/lockout tests |
| 16.3.2 | Failed authorisation attempts are logged | `rust:auth-logging` | 🛠️ | F-27 fixed (`184181e`) — a refused vault/item command writes `denied user=… vault=…` at `owned_vault` and both direct ownership-predicate sites. `rust_auth_logging_records_authorization_denials` reads the file and asserts both ids and no secret |
| 16.3.4 | Unexpected errors and control failures are logged | `rust:auth-logging` | 🛠️ | F-27 fixed (`184181e`) — `error class=` records `io_error`, `serialization_error`, `encryption_failed`, `decryption_failed`, `flush` and `profile_parse`, never the message, path or parser detail. Logging is fail-open; `rust_auth_logging_failure_does_not_block_authentication` proves a broken sink changes no auth outcome |
| 16.5.1 | Generic error messages, no stack traces or secrets | `rust:error-messages` | 🛠️ | F-29 fixed (`6bfd32c`, review follow-ups `5d0735b` and `d080a15`) — `VaultError` Display/Serialize is `<code>: <generic message>`; raw `io::Error`, serde line/column, UUID parser character/offset, paths and identifiers stay in `Debug`/`source()`. The bare `Not logged in` strings are coded. Pinned by `src-tauri/tests/compliance_error_messages.rs` and `commands::tests::rust_uuid_traversal_rejects_non_uuid_ids` |
| 16.5.3 | Application fails closed on exceptions | `rust:atomic-write` + `manual:failure injection` | 🛠️ | F-28 fixed (`6bfd32c`, review follow-up `5d0735b`) — `save_vault` writes a sibling `<id>.vault.tmp`, `sync_all`s it, then renames over the live file. Tests cover both a temp-create failure and an injected failure after the sync: the live bytes are unchanged, the vault stays dirty, the temp is removed, and the original still decrypts. A real crash/power-loss run was not performed |

---

## Appendix — ASVS chapter → group

| Chapter | Group |
|---|---|
| V1 Encoding and Sanitization | 2 |
| V2 Validation and Business Logic | 3 |
| V3 Web Frontend Security | 2 |
| V5 File Handling | 5 |
| V6 Authentication | 4 |
| V7 Session Management | 4 |
| V8 Authorization | 3 |
| V11 Cryptography | 5 |
| V12 Secure Communication | 5 |
| V13 Configuration | 1, 6 |
| V14 Data Protection | 2, 5 |
| V15 Secure Coding and Architecture | 3, 6 |
| V16 Security Logging and Error Handling | 7 |
| Tauri controls T-01…T-17 | 1 (T-09/T-10/T-11 also 6) |
| Project rows P-01…P-10 | 1–6 as marked |

## Change log

| Date | Commit | Change |
|---|---|---|
| 2026-11-27 | `<sha>` | Initial instrument: 79 ASVS rows, 17 Tauri controls, 9 project rows |
| 2026-12-03 | `ed31981` | G1: F-12/F-14/F-30 closed; rows 8.2.2, 8.3.1, P-01 marked fixed; P-10 added (now 10 project rows) |
| 2026-12-03 | `abd37db` | G2: F-01–F-04, F-06, F-07 closed; rows T-01, T-02, T-04, T-08, T-10, T-16, T-17, 3.4.3, 3.4.4, 8.2.1, 13.2.2, 13.2.4 marked fixed; 3.4.5 met by exclusion |
| 2026-12-03 | `e0544cb` | G2 review follow-up: eight-entry capability incl. drag-region double-click; exact CSP/dev-CSP pins; exact sourcemap guard; inline SVG style removed; runtime checks explicitly unverified |
| 2026-12-04 | `485357f` | G3: F-09 and F-21 fixed; rows 1.2.2, 13.2.4, 14.2.3, 5.1.1 and P-09 marked fixed; totals 41 met / 21 fixed / 11 partial / 26 deviated / 6 n/a / 1 unchecked |
| 2026-12-04 | `b8939a2` | G3 review follow-up: guard-parity and evidence wording corrected; both upload pipelines pinned; icon write helper renamed; legacy-icon handling documented. No status change |
| 2026-12-04 | `4197403` | G4: F-13, F-19 and F-20 fixed; rows 6.1.1, 7.1.1, 7.3.1, 7.3.2 and P-02 marked fixed; totals 41 met / 26 fixed / 11 partial / 21 deviated / 6 n/a / 1 unchecked |
| 2026-12-04 | G4 follow-up | Pin the camelCase policy fields and the `session expired` wire message; no status change |
| 2026-12-04 | `a528a70` | G4 follow-up: renderer interaction is reported to the core via throttled `touch_session`, so the idle clock follows reading/scrolling; no status change |
| 2026-12-04 | `c675cf2` | G4 review: 5-second core expiry monitor, renderer fetch-only policy (no fallback), sidebar **Lock now** call site for `lock_vault`, failed-login teardown, one `with_session` command boundary, monitor/backwards-clock/renderer tests; no status change |
| 2026-12-05 | `cb5cec2` | G5: F-15 and F-18 fixed; rows 6.2.1, 6.2.4, 6.2.11 and 6.3.1 marked fixed; 2.3.2 and 2.4.1 recorded partial after review |
| 2026-12-05 | `0417228` | G5 review follow-up: consecutive-window reset and escalation decay, `attempt` boundary with locked-verifier test, derived fixture needle, backend rule text, login sequence guard, backend throttle message; totals 41 met / 30 fixed / 13 partial / 15 deviated / 6 n/a / 1 unchecked |
| 2026-12-05 | `7d75c15` | G5 navigation and throttle-scope follow-up: returning to the picker clears the failure and typed password, a late in-flight result is discarded (a late success logs out), and the throttle is installation-wide with legacy state merged on load; rows 2.4.1 and 6.3.1 reworded, totals unchanged |
| 2026-12-05 | `61709d4` | G5 review follow-up: the picker shows the installation-wide countdown, the runtime state is a single entry (legacy per-User files are merged and rewritten without profile ids), and the throttle tests cover the picker and the rewritten file; totals unchanged |
| 2026-12-06 | `4bde28c` | G6: F-10 and F-11 fixed; rows 14.3.1, P-03 and P-04 marked fixed; `renderer:reveal-timeout`, `renderer:clipboard-expiry`, `renderer:never-hold` and `rust:clipboard-expiry` active. Totals 41 met / 33 fixed / 13 partial / 12 deviated / 6 n/a / 1 unchecked |
| 2026-12-06 | `00e27d6` | G6 review follow-up: reveal blur during an in-flight fetch, editor-draft route ordering, clipboard clear on every session teardown, the 30-second constant pin, and the split renderer suites including `renderer:editor-draft-teardown`; totals unchanged |
| 2026-12-06 | `82ce341` | G7: F-17 fixed; rows 1.3.3 and 2.2.1 marked fixed; `rust:command-bounds` active with renderer parity and no-partial-write cases. Totals 41 met / 35 fixed / 13 partial / 10 deviated / 6 n/a / 1 unchecked |
| 2026-12-06 | `8b399ee` | G7 review follow-up: bounded id arguments, rejected an oversize profile name before registration teardown, restored the character-count minimum, fixed the confirmation-input bound for long item names, removed expiry `maxlength` scope creep, and added icon/id boundary cases; totals unchanged |
| 2026-12-06 | `177820e` | G7 test follow-up: consolidated the command-bounds matrix into the integration suite and pinned the pre-teardown oversize-registration rejection; totals unchanged |
| 2026-12-06 | `c9f3bb2` | G7 test follow-up: split the command-bounds matrix by field class, bracketed the icon byte limit with a valid-shaped payload, and added `renderer:input-limits` for representative form controls; totals unchanged |
| 2026-12-07 | `6bfd32c` | G8: F-28 and F-29 fixed; rows 16.5.1 and 16.5.3 marked fixed; `rust:atomic-write` and `rust:error-messages` active. Totals 41 met / 37 fixed / 12 partial / 9 deviated / 6 n/a / 1 unchecked |
| 2026-12-07 | `5d0735b` | G8 review follow-up: single code/message match, test-only save hook, temp-create failure case, coded UUID-parser rejection and coded missing-credential paths, unused `thiserror` removed, temp file added to the glossary; totals unchanged |
| 2026-12-07 | `d080a15` | G8 review follow-up: the UUID parser failure is a coded `invalid_id` with its character/offset detail retained in `Debug`/`source()`; totals unchanged |
| 2026-12-07 | `184181e` | G9: F-27 fixed; rows 16.1.1, 16.3.1, 16.3.2 and 16.3.4 marked fixed and 16.2.5 re-evidenced; `rust:auth-logging` active with `logging-policy.md`. Totals 41 met / 41 fixed / 12 partial / 5 deviated / 6 n/a / 1 unchecked |
| 2026-12-07 | `eb6f4ba` | G9 review follow-up: success written only after session adoption, one unexpected-class list on `VaultError`, one record-then-return helper, and the malformed-id/flood limits documented; totals unchanged |
| 2026-12-07 | `c0b3180` | G10: F-24 and F-26 fixed; rows 13.3.1, 15.1.2, 15.2.1 and P-08 marked fixed; `static:deps-audit` and `static:deps-inventory` active; `static:bundle-secrets` now scans `src/` and `.env`; `static:source-upload-accept` follows the single remaining pipeline. Totals after the G10 row changes: 41 met / 43 fixed / 10 partial / 5 deviated / 6 n/a / 1 unchecked |
| 2026-12-07 | `f0c7772` | G10 Rust lockfile follow-up: the new `cargo audit` found seven vulnerabilities (`cookie`, `ctutils`, `quick-xml`, `serde_json`, `url`) plus the `tokio` unsound and `pin-project-lite` yanked warnings; all cleared, audit exits 0 with the remaining nine warnings recorded in `supply-chain.md`; no status change |
| 2026-12-07 | G10 docs | Findings and checklist updated; rows closed by a fix are marked 🛠️ rather than ✅ (13.3.1, 13.3.2, 15.1.2, 15.2.1, 15.2.3, 15.3.1, 1.3.3, 2.2.1, P-08, 16.2.5). This also corrects the running totals to the statuses actually present; earlier entries are the counts claimed at the time. Totals 35 met / 49 fixed / 10 partial / 5 deviated / 6 n/a / 1 unchecked |
| 2026-12-07 | `9592d42` | G10 review follow-up: the release tag comes from `src-tauri/tauri.conf.json` (1.2.0), the SBOM root component uses that version, the `.env` check is explicit when the file is absent, the direct `yarn npm audit` gate and the full-graph `yarn audit:all` review are separated in `supply-chain.md`, the SBOM component floor is 700, and the SBOM/inventory/remediation terms are in `GLOSSARY.md`; no status change |
| 2026-12-08 | `586fdea` | G11: F-05 fixed; T-05 marked fixed and T-06 reclassified from partial to fixed for F-17 with the correct `static:command-validation` id; `static:command-scope` active and pins `COMMANDS`, the capability `allow-*` set and `generate_handler!`; `command-matrix.md` added as the G12 seed. Totals 35 met / 51 fixed / 9 partial / 4 deviated / 6 n/a / 1 unchecked |
| 2026-12-08 | `15ccb22` | G11 review follow-up: handler parsing strips comments and accepts paths from any module, the core-permission check reuses the parity helper, the build/capability comments say bare `allow-*`, the maintenance rule includes the matrix, and the runtime enforcement is labelled a framework citation; totals unchanged |
| 2026-12-08 | `6f9917a` | G12: F-08, F-16, F-22 and F-23 fixed; 13.1.1, 2.1.1, 2.3.2, 8.1.1, 11.1.2, 11.2.2 and 14.1.2 marked fixed; T-15 recorded as a standing deviation; `security-level.md` §4.1, `command-matrix.md`, `crypto-inventory.md` and `threat-model.md` §2.1 added/expanded; full sweep re-run at the `15ccb22` code head. Totals 35 met / 58 fixed / 4 partial / 3 deviated / 6 n/a / 0 unchecked |
| 2026-12-08 | `572fd8b` | Version bump to 1.3.0; run header re-pinned to this head; current-version rows and product scope updated from 1.2.0 to 1.3.0. Totals unchanged |
