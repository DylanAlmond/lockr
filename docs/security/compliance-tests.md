# Compliance test suite

Specification for the automated half of the audit checklist. Decision record for
[#74](https://github.com/DylanAlmond/lockr/issues/74) (parent
[#63](https://github.com/DylanAlmond/lockr/issues/63)). G0
([#102](https://github.com/DylanAlmond/lockr/issues/102)) implements the runner and the checks
listed as active in §9; each later group enables the checks for its own rows.

The rule it serves, from `evidence-standard.md` §4.3: **every checklist row names a test id or a
manual reason.** This document defines what each id actually runs.

## 1. Harness decision

| Layer | Harness | Why |
|---|---|---|
| Static (config, source, built artefact) | Plain Node scripts, no dependencies | Runs anywhere, no install step, easy to read in review |
| Rust | `cargo test` integration tests under `src-tauri/tests/` | The existing 45 unit tests already live in-tree; integration tests get the public API |
| Renderer | **Add vitest + `@vue/test-utils` + jsdom as devDependencies** | Component behaviour (timers, blur, clipboard) cannot be checked statically, and the alternative is permanent manual rows |
| Native E2E | **WebdriverIO + `@wdio/tauri-service` (embedded provider), real debug build** | jsdom cannot lay out or exercise the real webview/IPC; critical journeys and webview-only behaviour need a native run. Playwright is not used ([ADR-0003](../adr/0003-native-e2e-harness.md)) |

The renderer and native E2E decisions are the dependency changes: vitest, `@vue/test-utils`, jsdom
and their support packages for component behaviour, and the pinned WebdriverIO 9.31 train plus
`@wdio/tauri-service` and the debug-only `tauri-plugin-wdio-webdriver` for the native layer. Both
are deliberate: F-10 and F-11 are behavioural, and the native layer is the only automated check that
sees the real webview, IPC and app data. Browser automation is therefore no longer deferred; the
native harness is documented in [`../native-e2e.md`](../native-e2e.md) and its platform coverage in
[`../platform-support.md`](../platform-support.md).

Additions to `package.json`:

```json
"scripts": {
  "test": "vitest run",
  "test:compliance": "node scripts/compliance/run.mjs",
  "test:e2e": "node scripts/e2e/run.mjs"
}
```

## 2. Id convention

| Prefix | Lives in | Run with |
|---|---|---|
| `static:<slug>` | `scripts/compliance/<slug>.mjs`, aggregated by `run.mjs` | `yarn test:compliance` |
| `rust:<slug>` | `src-tauri/tests/compliance_<area>.rs`, or in-module in `src-tauri/src/` when the `#[tauri::command]` wrapper needs a live `tauri::State` (see §9) | `cargo test` |
| `renderer:<slug>` | `tests/compliance/<slug>.test.ts` | `yarn test` |
| `manual:<reason>` | nowhere — a person inspects and records evidence | by hand |

A test must print the checklist id it satisfies on failure, so a red run maps straight back to a row.

## 3. Static suite

One module per area, each exporting `{ id, run }`. `run.mjs` executes them all and exits non-zero on
the first failure, printing the row id and the observed value.

### `csp.mjs`

| Id | Assertion |
|---|---|
| `static:csp` | `app.security.csp` is not null; every production directive equals its expected value exactly (`default-src`/`script-src`/`style-src`/`font-src` = `'self'`, `img-src` = `'self' data:`, `connect-src` = `ipc: http://ipc.localhost`, `object-src`/`base-uri`/`frame-ancestors`/`form-action` = `'none'`), and no unexpected directive is present |
| `static:csp-dev` | `devCsp` equals the full documented dev policy exactly: `script-src 'self'`, `style-src 'self' 'unsafe-inline'`, `img-src 'self' data:`, `font-src 'self'`, `connect-src ipc: http://ipc.localhost` plus the loopback ws 1420/1421 set, and the same object/base/frame/form `'none'` directives; no remote origin and no unexpected directive |
| `static:csp-injection` | `dangerousDisableAssetCspModification` is absent or `false` |
| `static:headers` | `headers` sets `X-Content-Type-Options: nosniff`, `Cross-Origin-Resource-Policy: same-origin`, `Cross-Origin-Opener-Policy: same-origin` and the Permissions-Policy value from the baseline |
| `static:freeze-prototype` | `freezePrototype === true` |
| `static:config-global-tauri` | `withGlobalTauri !== true` |

### `capabilities.mjs`

| Id | Assertion |
|---|---|
| `static:capabilities` | The `core:` permission set equals the expected eight-entry set (config baseline §5), including `core:window:allow-internal-toggle-maximize` for drag-region double-click; bare `allow-*` entries are application command permissions checked by `static:command-scope`; no other prefix is allowed |
| `static:capabilities-opener` | No permission starts with `opener:`; `tauri-plugin-opener` absent from `Cargo.toml` and `package.json`; no `tauri_plugin_opener` reference or `.plugin(tauri_plugin_opener::init())` registration in `lib.rs` |
| `static:command-scope` | `build.rs` passes `COMMANDS` to `AppManifest::commands`; `capabilities/default.json` grants the matching `allow-*` set; `COMMANDS`, the capability and `generate_handler!` are pairwise identical |

### `source.mjs`

| Id | Assertion |
|---|---|
| `static:source-injection-sinks` | Zero matches in `src/` for `v-html`, `innerHTML`, `outerHTML`, `document.write`, `insertAdjacentHTML`, `srcdoc`, `DOMParser`, `new Function`, `eval(`, `compile(` |
| `static:source-inline-style` | Zero literal `style="..."` / `style='...'` attributes in `src/**/*.vue` and `src/**/*.svg`; Vue `:style` bindings are CSSOM writes and are not matched |
| `static:source-eval` | Subset of the above, reported separately for 1.3.2 |
| `static:source-postmessage` | Zero `postMessage` and zero `addEventListener('message'` |
| `static:source-storage` | Zero `localStorage`, `sessionStorage`, `indexedDB` outside the explicit ADR-0007 exception: `src/i18n/locale.ts` is allowlisted for the device-level locale choice stored under `lockr.locale` (access is wrapped so a disabled/throwing store degrades to detection-only, and only a selectable registry tag may be stored) |
| `static:source-navigation` | Zero `window.open`, `target="_blank"`, literal `<a `, `:href`, `:action`, `formaction` |
| `static:source-url-attrs` | Every `:src` binding is on an `<img>` and calls `safeIconUrl(...)`; no `:href` |
| `static:source-url-secrets` | No `password`/`secret`/`card_number` token in `src/router`, `useSearch.ts`, `useRouterHistory.ts` |
| `static:source-zeroization` | Zero `.fill(0)`, `zeroize(`, or overwrite-then-drop patterns in `src/` |
| `static:source-logs` | Every `console.*` call site is in the allowlist (dev fixture, error labels); none interpolates a value from a variable named `password`/`secret`/`value` |
| `static:source-i18n-copy` | Every `src/**/*.{ts,vue}` file passes `scripts/i18n-copy-audit.mjs`: no hardcoded static template text or text-bearing attributes containing letters in any script (`\p{L}`, including Arabic, Hebrew and CJK), no prose-like script/template literals outside the documented exempt files (`src/seed.ts`, `src/support-gate.ts`, descriptor modules), and no `String(e)` stringification |
| `static:source-password-inputs` | `LoginView` and `RegisterView` pass `type="password"` |
| `static:about-version-source` | `src/components/ui/AboutAppModal.vue` imports `getVersion` from `@tauri-apps/api/app`, calls it, and contains no hardcoded `Version Beta <x.y.z>` literal; the native E2E spec compares the displayed text with `tauri.conf.json` |
| `static:source-upload-accept` | `ACCEPTED_IMAGE_TYPES` is PNG/JPEG/WebP, `MAX_UPLOAD_BYTES` is 5 MiB, `input.accept` derives from the list, and **both** upload pipelines call `assertUploadAllowed` before `readAsDataURL` |

### `bundle.mjs` (runs after `vite build`)

| Id | Assertion |
|---|---|
| `static:bundle-sourcemaps` | Zero `*.map` files; zero `sourceMappingURL` |
| `static:sourcemap-config` | `vite.config.ts` sets `build.sourcemap` to exactly `process.env.TAURI_ENV_DEBUG === 'true'` — no `!!`, `||` or other truthiness loophole |
| `static:bundle-secrets` | `dist/` has zero hits for the `.env` token value (when present), `logo.dev`, `VITE_LOGO_API_TOKEN`, `fetchBrandLogoAsBase64`, `Dev seed data` and the fixture password derived from `MASTER_PASSWORD` in `src/seed.ts`; `src/` has zero hits for `logo.dev`, `VITE_LOGO_API_TOKEN` and `fetchBrandLogoAsBase64`; any local `.env` has zero hits for `VITE_LOGO_API_TOKEN`. The needle is read from the seed file, not hard-coded; `tests/compliance/fixture-secret.test.ts` pins that derivation |
| `static:bundle-dead-code` | No dev-only module name appears |
| `static:bundle-external-hosts` | Host set ⊆ `{www.w3.org, vuejs.org, formatjs.github.io}`. `formatjs.github.io` appears only as a non-fetched `@formatjs/intl` diagnostic string literal (never network); `www.w3.org` is the SVG namespace and `vuejs.org` is Vue error text. Allowlisting the literal does not permit any request |

### `deps.mjs`

| Id | Assertion |
|---|---|
| `static:deps-audit` | `yarn npm audit` reports zero direct-dependency advisories; the compliance workflow runs `yarn audit:rust` (which invokes `cargo audit` against `src-tauri/Cargo.lock`); the supply-chain document states the 7/30/90-day remediation windows and the full-graph `yarn audit:all` review |
| `static:deps-inventory` | `scripts/sbom.mjs` generates a CycloneDX 1.5 SBOM from `yarn.lock` and `src-tauri/Cargo.lock`; every component has a unique purl and the root version matches the Tauri app; the output is gitignored; CI generates and uploads it and the release attaches it under the Tauri version tag |
| `static:deps-crypto` | Lockfile resolves `argon2` and `aes-gcm` |
| `static:command-validation` | (static half) every `#[tauri::command]` argument is a concrete type, not `serde_json::Value` |

### `e2e.mjs`

| Id | Assertion |
|---|---|
| `static:wdio-release-posture` | `tauri-plugin-wdio-webdriver` appears only under `[target.'cfg(debug_assertions)'.dependencies]`; `lib.rs` registers it only in `run()` under an adjacent `#[cfg(debug_assertions)]`; every tracked `src-tauri/capabilities/*.json` grants no `wdio:` permission; `tauri.conf.json` neither enables `withGlobalTauri` nor references the plugin. The embedded server is a backend listener, not an invoke command, so the default capability needs no `wdio:` entry and stays unchanged. |
| `static:wdio-e2e-data-dir` | `lib.rs` reads `LOCKR_E2E_DATA_DIR` only inside a function with an adjacent `#[cfg(debug_assertions)]`, so release builds neither contain nor honour the E2E data-directory override; the release-only `resolve_app_data_dir` twin exists and does not read it. |

## 4. Rust suite

`src-tauri/tests/compliance_*.rs`. Each test names its checklist id in a comment and asserts one
control.

| Id | Subject | Expected |
|---|---|---|
| `rust:secret-kind` | `get_item_secret` with a key illegal for the kind | rejected |
| `rust:secret-surface` | `serde_json::to_value(SafeItem)` / `SafeUser` | no secret field names present; no `encrypted_secret_key`/`vault_ids` |
| `rust:ownership` | every vault/item command with a vault not in `active_user.vault_ids` | rejected |
| `rust:copy-item-secret` | `copy_item_secret` ownership, unlock, invalid field and a failing clipboard writer | rejected before the writer; every failure is the same generic message with no secret/field/crypto detail; logout refuses the copy path |
| `rust:clipboard-expiry` | the 30-second compare-and-clear predicate with a fake clipboard | clears only an exact match; leaves replaced content and read failures alone; an early or superseded timer does nothing; logout clear follows the same rule |
| `rust:profile-switch-lock` | `login_user` / `register_user` for a second User | prior vaults locked, cached password/key cleared, only the new User's vaults unlocked |
| `rust:session-termination` | `get_item_secret` after the real logout, idle expiry, absolute expiry and the background monitor | rejected with `session expired`; the monitor tears down without a command; an expired session cannot be refreshed; a backwards wall clock cannot extend it |
| `rust:uuid-traversal` | ids like `../x`, `..%2f`, non-UUID | rejected before any path use |
| `rust:atomic-write` | save interrupted before the temp can be written, or after it is synced and before the rename | the live file is byte-identical, the vault stays dirty, the temp is removed, and the original still decrypts unchanged (F-28) |
| `rust:serde-targets` | malformed vault JSON | rejected with a typed error |
| `rust:crypto-attrs` | Argon2 params and AEAD mode | Argon2id, m=64 MiB, t=3, p=4; AES-256-GCM |
| `rust:format-version` | a saved vault | carries `schema_version` |
| `rust:password-policy` | registration with a short, common or product-name password | rejected with a clear policy error; no profile is created and the current session is untouched; a strong passphrase is accepted; the name/product context lowers the zxcvbn estimate and a direct substring check rejects it; backend rule text and per-rule state are generated from the same thresholds/context (F-18) |
| `rust:password-verbatim` | leading/trailing spaces | preserved end to end |
| `rust:no-rotation` | `User` shape | no expiry field |
| `rust:login-rate-limit` | repeated failures against any profile | five failures within a 15-minute window lock every profile for 5 minutes; a served lockout resets the count so one later typo does not re-lock, while five fresh failures do at the next level; a quiet period resets the count; the escalation level decays after 24 h; a failure against one profile locks the others too; a legacy per-User state file is merged into the single entry; the lockout persists across a fresh manager instance; the deadline unlocks; the cap is bounded; a locked installation's verifier is never called (F-15) |
| `rust:auth-logging` | authentication success/failure, lockout, authorisation denial, unexpected error class | one line each naming only ids and classes; no password, payload or path; the file rotates at 1 MiB with one previous generation retained; an unwritable sink changes no authentication outcome (F-27) |
| `rust:error-messages` | Display/Serialize of every `VaultError`, including `Io` and serde | a `<code>: <generic message>` string with no filesystem path, OS text, serde line/column or identifier; the detail remains in `Debug` and `source()` (F-29) |
| `rust:update-allowlist` | `update_item` with an id/timestamp argument | not accepted |
| `rust:command-bounds` | strings and ids at and beyond the per-field maximum | every text field class accepts the limit and rejects one UTF-16 unit over it; UUID arguments are bounded before parsing; the existing icon byte limit is bracketed by a valid-shaped value under and over it (G3 owns the format/decode rules); the renderer `src/util/limits.ts` constants match `validation.rs` (F-17) |
| `rust:icon-scheme` | stored icon values | only decodable PNG/WebP data URLs or app-relative paths accepted; schemes, remote hosts, protocol-relative URLs, UNC paths, malformed base64 and non-image payloads rejected |

## 5. Renderer suite

`tests/compliance/*.test.ts`, vitest with jsdom and `@vue/test-utils`. Fake timers for anything
time-based.

| Id | Subject | Expected |
|---|---|---|
| `renderer:reveal-timeout` | reveal a password, advance 10 s; reveal then blur/hide | re-masked and the value ref is `null`; the next reveal refetches; `window` `blur` and document `visibilitychange` re-mask immediately; the single app-shell listener set is removed when the last reveal hides; the `Input` password toggle, AccountDetails and CardDetails all use the primitive |
| `renderer:idle-lock` | idle and absolute expiry, activity, policy failure | idle timeout ends the session and routes to `/auth`; the absolute timer does the same despite interaction; activity resets the idle timer and reports `touch_session` at most once per 30 s; unmount removes the listeners; a failed policy fetch arms no fallback; a `session expired` error routes to login and drops secret state; a rejected login clears state and routes to login |
| `renderer:clipboard-expiry` | copy a secret field | the renderer invokes `copy_item_secret`, never `get_item_secret`, and never calls `navigator.clipboard.writeText`; the 2-second label is cosmetic. The 30-second compare-and-clear itself is `rust:clipboard-expiry` |
| `renderer:never-hold` | after a reveal | `localStorage`/`sessionStorage` empty; the route and `appStore.activeItem` contain no secret |
| `renderer:editor-draft-teardown` | mount each editor, change the route/query, then unmount | `passwordOriginal`/`passwordInput` and the card drafts are null/empty after a query-only route change and on unmount; a late fetch cannot refill a dropped draft |
| `renderer:masking` | masked card/account fields | no character of the value except the card last four |
| `renderer:input-limits` | representative form controls | the registration name/master-password inputs, the shared `ItemField` and the tag input carry the `maxlength` values from `src/util/limits.ts`; the tag add control disappears at the tag count |
| `renderer:upload-rasterisation` | upload an SVG or oversize file | rejected before decode; an accepted PNG/JPEG/WebP re-encodes to a 128×128 PNG `data:` URL |
| `renderer:icon-scheme` | the guarded `IconUpload` binding mounted with an `https://` value | no `<img>`/`src` is bound; a safe data URL passes through |
| `renderer:password-policy` | the registration form with weak and strong candidates | the rules are hidden until the backend evaluation loads, then rendered from the backend rule identifiers, thresholds and strength/feedback codes through localized descriptors with a per-rule met indicator; unknown codes are ignored and no backend prose is shown; the strength line uses the same labels as vault-entry passwords; submit is disabled for an unacceptable password and `register_user` is not called; a strong candidate enables submit; a policy rejection is surfaced but an arbitrary core error is not |
| `renderer:login-throttle` | a selected profile with a mocked locked throttle state | the pre-submit throttle message and natural-language countdown are shown immediately, including on the user picker because the lock is installation-wide; the label and button read one remaining-seconds source and stay equal at the initial state, after 1 s and after 2 s, across second/minute/hour/plural cases; the payload carries only timing and an extra legacy `message` field never drives the live label; submit is disabled while locked; the countdown clears the lock; a rejected login displays the derived throttle text, not the core error; a stale response after a rapid profile switch is ignored; returning to the user list clears the failure and a late in-flight result does not repopulate it; a profile switch clears the previous failure; unmount clears the timer. The Rust threshold tests, not this display test, prove the lockout semantics |

## 6. Manual checks (not automatable)

These rows cannot be automated, and each says why. The G12 run by the driving dev on **2026-12-08**
passed every row except T-15 (code signing), which remains a standing deviation, and the
argued/absent rows, which are unchanged. Together they are the "how it was measured" caveat in
`security-level.md`.

| Row | Status and reason |
|---|---|
| T-15 | **Standing deviation.** Installer signing needs a signing pipeline and signed release artefact; neither exists. Not run. |
| T-05 / F-05 | **Passed 2026-12-08.** Removed one `allow-*` permission, rebuilt, triggered the command; it was denied. `static:command-scope` pins all three lists and Tauri 2.11's ACL authority is the runtime guard |
| 13.4.1 | **Passed 2026-12-08.** Installer payload inspected; no `.git`/`.svn` metadata |
| 13.4.2 / T-09 | **Passed 2026-12-08.** Release build launched; devtools did not open |
| 3.4.5 | **Argued, not tested.** Tauri 2.11 cannot set `Referrer-Policy`; met by exclusion |
| 14.3.2 | **Not a test.** No sensitive HTTP response exists to mark `no-store` |
| 12.3.2 | **Not a test.** No external TLS call exists |
| 5.4.1 | **Not a test.** No export/download feature exists |
| 7.3.1 / 7.3.2 | **Passed 2026-12-08.** The 15-minute idle and 8-hour absolute desktop run was performed. The values are also pinned by fake-timer and aged-clock tests |
| 2.4.1 / F-15 | **Passed 2026-12-08.** Five failures locked the installation, escalation and success reset behaved. `rust:login-rate-limit` pins the threshold, reset, decay, persistence and locked-verifier behaviour; `renderer:login-throttle` pins the display path |
| P-03 / P-04 / F-10 / F-11 | **Passed 2026-12-08.** Real window focus/minimise, OS clipboard 30-second clear, replaced-content preservation, logout clear and window close all behaved. The predicates are also covered by fake timers, jsdom events and a fake clipboard |
| 1.3.3 / 2.2.1 / F-17 | **Passed 2026-12-08.** A desktop oversize `invoke` was rejected with no partial write. `rust:command-bounds` covers each field class and the no-partial-write cases; `renderer:input-limits` covers representative form controls |
| 16.3.1 / F-27 | **Passed 2026-12-08.** A wrong then correct desktop login produced one `login_failure` and one `login_success` line with no password. The manual steps are in `logging-policy.md` §8 |
| T-12 / T-13 / T-14 | **Not a test.** Feature absent; row is retained for a future addition |
| 2.1.1, 6.1.1, 7.1.1, 8.1.1, 11.1.2, 11.2.2, 13.1.1, 14.1.1, 14.1.2, 16.1.1 | **Document review.** A script could assert a file exists, but not that it is correct |

## 7. What is explicitly not included

- **Dependency pinning** — the lockfiles are committed and G10 adds the audit gates and the SBOM.
  Installer signing remains a manual row (T-15).
- **Cryptanalysis** — `rust:crypto-attrs` asserts parameters, not correctness.
- **Memory residency** — no test can prove a JS string was erased; `renderer:reveal-timeout` asserts
  the reference is dropped, which is the claim the policy actually makes.
- **OS-level facts** — file permissions, screen capture, clipboard history.

## 8. Order of work

1. `scripts/compliance/` + `run.mjs` — cheapest, catches F-01, F-04–F-08, F-26.
2. Rust integration tests — highest value per line, especially `rust:ownership` and `rust:atomic-write`.
3. vitest harness — needed for F-10, F-11, F-19.

## 9. Implementation status (G0)

The runner and the checks below are implemented. `yarn test:compliance` runs the active static
checks (after a `yarn build`, because the bundle checks inspect `dist/`); `yarn test:compliance
--all` also runs the pending static checks as a diagnostic. Pending checks are printed on every
run, so the gap is visible rather than silently skipped.

The native E2E suite is a separate layer, not part of the compliance runner: `yarn test:e2e`
builds the real debug app and runs WebdriverIO under `@wdio/tauri-service` (see
[`../native-e2e.md`](../native-e2e.md)). It is intentionally absent from the static/Rust/renderer
tables above. Its release posture has two halves: `static:wdio-release-posture` and
`static:wdio-e2e-data-dir` pin the source (the plugin stays debug-only and the data-directory
override is compiled out), and `yarn test:e2e:release-posture` builds the release profile and scans
`src-tauri/target/release/lockr[.exe]` for the driver. The `e2e` workflow runs that scan after the
suite, so the built release binary, not only the source, is pinned.

| Layer | Active now | Pending, with the enabling group |
|---|---|---|
| Static | `static:csp`, `static:csp-dev`, `static:csp-injection`, `static:headers`, `static:freeze-prototype`, `static:config-global-tauri`, `static:capabilities`, `static:capabilities-opener`, `static:command-scope`, the source checks (including `static:about-version-source`), `static:bundle-sourcemaps`, `static:sourcemap-config`, `static:bundle-secrets`, `static:bundle-dead-code`, `static:bundle-external-hosts`, `static:deps-crypto`, `static:deps-audit`, `static:deps-inventory`, `static:command-validation`, `static:wdio-release-posture`, `static:wdio-e2e-data-dir` | — |
| Rust | `rust:secret-surface`, `rust:secret-kind`, `rust:ownership`, `rust:copy-item-secret`, `rust:clipboard-expiry`, `rust:profile-switch-lock`, `rust:session-termination`, `rust:update-allowlist`, `rust:uuid-traversal`, `rust:serde-targets`, `rust:format-version`, `rust:crypto-attrs`, `rust:no-rotation`, `rust:password-verbatim`, `rust:icon-scheme`, `rust:password-policy`, `rust:login-rate-limit`, `rust:command-bounds`, `rust:atomic-write`, `rust:error-messages`, `rust:auth-logging` | — |
| Renderer | `renderer:masking`, `renderer:idle-lock`, `renderer:reveal-timeout`, `renderer:clipboard-expiry`, `renderer:never-hold`, `renderer:editor-draft-teardown`, `renderer:upload-rasterisation`, `renderer:icon-scheme`, `renderer:password-policy`, `renderer:login-throttle`, `renderer:input-limits` | — |

G2 enabled its six static checks and added `static:sourcemap-config` and
`static:source-inline-style`; the pre-existing `static:bundle-sourcemaps` stays active and was not
weakened. In the G2 review follow-up, `static:csp` and `static:csp-dev` were strengthened to pin the
full production and dev policies directive-by-directive, `static:capabilities` grew to the eight-entry
set (including `core:window:allow-internal-toggle-maximize`), and `static:capabilities-opener` now
also rejects a re-added `tauri_plugin_opener` registration in `lib.rs`. A check moves from pending to
active in the PR that fixes its finding. The pending list is the group's remaining work, not a hidden
gap. `rust:crypto-attrs` is a source pin of the audited parameters, not cryptanalysis;
`renderer:masking` uses the pure mask helpers, and the component behaviour checks arrive with G6.
G7 enabled `rust:command-bounds`: `src-tauri/tests/compliance_bounds.rs` checks every field class at
its maximum and one UTF-16 unit over it, compares `src/util/limits.ts` against `validation.rs`, and
the manager-level tests prove an oversize payload is rejected before any write.
G8 enabled `rust:atomic-write` and `rust:error-messages`.  `rust:error-messages` lives in
`src-tauri/tests/compliance_error_messages.rs` and pins the coded, generic Display/Serialize for the
IO, serde and identifier variants while proving `Debug`/`source()` retain the detail.
`rust:atomic-write` lives in-module in `src-tauri/src/vault_manager.rs` because `save_vault` is
private and needs manager state: one test makes the temp path unusable so creation fails, and one
injects a failure after the synced temp file and before the rename. Both assert the live file is
unchanged, the vault stays dirty, the temp is removed, and the original still decrypts. The two stages
cover the write window and the pre-rename window; a real crash/power-loss run was performed on
2026-12-08 and passed.
The review follow-up added the temp-create case and the coded `invalid_id` error, keeping the UUID
parser's character/offset detail in `Debug`/`source()`.

G1's command-body checks (`rust:ownership`, `rust:uuid-traversal`, the F-14 tombstone tests) are
in-module in `src-tauri/src/commands.rs` and `src-tauri/src/vault_manager.rs`: the
`#[tauri::command]` wrappers need a live `tauri::State`, so they cannot be constructed from
`src-tauri/tests/`. `src-tauri/tests/compliance_authorization.rs` pins the public ACL helper and the
`update_item` allowlist instead.

G3 enabled `rust:icon-scheme` (`src-tauri/tests/compliance_icons.rs`), `renderer:icon-scheme` and
`renderer:upload-rasterisation`, and strengthened `static:source-url-attrs` (every `:src` binding
must call `safeIconUrl`) and `static:source-upload-accept` (documented list/limit, and both upload
pipelines run the guard before `readAsDataURL`). The load-sanitisation and write-validation tests
live in-module in `vault_manager.rs` and `user_manager.rs` because they exercise manager state.
`jsdom` has no image decoder or canvas rasteriser: `renderer:upload-rasterisation` mocks that
boundary and pins the pipeline contract, not real pixel output.

G4 enabled `rust:profile-switch-lock`, `rust:session-termination` and `renderer:idle-lock`.
The two Rust ids are in-module in `src-tauri/src/commands.rs` and `src-tauri/src/session.rs` for the
same `tauri::State` reason as G1: the command wrappers need a running app, so the tests exercise the
command bodies, the `expire_if_due` monitor path and the session clock directly.
`renderer:idle-lock` mounts the session composable with fake timers and a mocked IPC boundary; it
pins idle and absolute expiry, interaction throttling, listener cleanup, policy-fetch failure,
session-expired routing and failed-login state clearing, not real desktop event delivery. The
authoritative deadlines remain in `src-tauri/src/session.rs`; a 5-second background monitor in
`lib.rs` tears an expired session down without a command, and the renderer fetches the values through
`get_session_policy` with no fallback copy.

G5 enabled `rust:password-policy`, `rust:login-rate-limit`, `renderer:password-policy` and
`renderer:login-throttle`. The policy and throttle modules are pure Rust unit tests
(`src-tauri/src/password_policy.rs`, `src-tauri/src/login_throttle.rs`), because they own the
authoritative thresholds and the injected-clock cases. `rust:login-rate-limit` proves the threshold,
served-lockout reset, quiet-window reset, escalation decay, persistence and the locked-verifier
boundary; `renderer:login-throttle` only proves the display/countdown/sequence-guard path with a
mocked lock. The registration/session interaction is pinned in-module in `commands.rs` (the command
body needs `ManagerState`): a weak registration is rejected before `end_session()` and does not
create a profile, and the fifth failure returns the structured throttle status with no prose.
`tests/compliance/fixture-secret.test.ts` pins that the `static:bundle-secrets` fixture needle is
derived from `src/seed.ts`, not a stale literal. The renderer tests mount the two auth views with a
mocked IPC boundary; they pin descriptor-backed rule and feedback rendering from backend codes,
policy-vs-generic error selection, the countdown/disabled-submit path, stale-response ordering and timer cleanup,
not real keystroke timing or the wall-clock deadline. The real desktop repeated-failure run was
performed on 2026-12-08 and passed; see §6.

G6 enabled `renderer:reveal-timeout`, `renderer:clipboard-expiry`, `renderer:never-hold` and the Rust
`rust:clipboard-expiry`/`rust:copy-item-secret` checks. The reveal primitive lives in
`src/composables/useSecretReveal.ts`; its tests use fake timers and jsdom events, and assert the value
ref is `null` after hide (not that memory was erased). The clipboard expiry predicate is tested with a
fake `ClipboardIo`, because CI cannot rely on a real OS clipboard; the command test injects a writer
so ownership and the generic error can be checked without a clipboard. `rust:clipboard-expiry` lives
in `src-tauri/src/clipboard.rs` rather than an integration test because the module and its
`ClipboardIo` seam are private; it does not need a live `tauri::State`. The 30-second deadline is
pinned by `rust_clipboard_expiry_is_thirty_seconds`. `renderer:clipboard-expiry`
pins the renderer half — `copy_item_secret` is called and no secret is fetched or written by the
renderer. The desktop clipboard/focus run was performed on 2026-12-08 and passed; see §6.

G9 enabled `rust:auth-logging` and added `src-tauri/src/logging.rs`. The integration test pins the
event line format, rotation to `auth.log.1` at 1 MiB with one retained generation, and the
fail-open write. The command-path tests live in-module in `commands.rs` because the login and
ownership boundaries are the `*_impl` bodies behind `tauri::State`: they read `auth.log` and assert
login success/failure, the fifth-failure lockout and a refused attempt during it, a denial carrying
`user` and `vault`, an injected I/O class, a corrupt-profile class, and an unwritable sink that
changes no authentication outcome. `UserManager::get_users_with_failures` is the only manager
change: it returns the corrupt-profile count so the command records the class without the manager
owning a log sink. The security log carries ids and class names only; the desktop failed-login run
was performed on 2026-12-08 and passed; see §6. Policy: `docs/security/logging-policy.md`. The
review follow-up moved the success line after session adoption and put the unexpected-class list on
`VaultError`, pinned by `error::tests::unexpected_classes_cover_control_failures_only`.

G10 enabled `static:deps-audit` and added `static:deps-inventory`. The audit check runs
`yarn npm audit` (all severities), asserts the compliance workflow runs `cargo audit`, and requires
the 7/30/90-day windows in `supply-chain.md`. The inventory check runs
`scripts/sbom.mjs` into a temporary file and validates the CycloneDX 1.5 shape, component count,
unique purls, the expected `vite`/`argon2`/`aes-gcm` components, the gitignore entries, and the CI
and release wiring. The SBOM is generated, never committed; CI uploads it as the `lockr-sbom`
artifact and the release attaches it as `lockr-sbom.cdx.json`. F-26 tightened
`static:bundle-secrets` to scan `src/` and `.env` for the dead Logo.dev function and token, not just
the built bundle. `static:source-upload-accept` now expects the single remaining upload pipeline
after the API-logo path was deleted.

G11 enabled `static:command-scope`. `src-tauri/build.rs` defines `COMMANDS` and passes it to
`AppManifest::commands`; `capabilities/default.json` grants the matching `allow-*` permissions to
the `main` window. The check parses all three lists (`COMMANDS`, the capability and
`generate_handler!`) and fails on any missing, extra or duplicate command. Tauri 2.11's ACL runtime
is the enforcement point once the manifest is present (framework citation: `tauri` 2.11.4
`src/webview/mod.rs` gates on `has_app_acl_manifest`); the manual denied invoke was performed on
2026-12-08 and passed, and is recorded in §6. The generated `permissions/autogenerated/*.toml` files are build
output and are gitignored; the parity check is the automated half. See
`docs/security/command-matrix.md` for the G12 matrix.

G12 adds no automated check. It writes the four remaining documents (`security-level.md` §4.1
egress allowlist, `command-matrix.md`, `crypto-inventory.md`, `threat-model.md` §2.1) and re-runs
the full instrument at the final head `572fd8b` (G11 review plus the 1.3.0 version bump). The
documentation rows stay `manual:` because
a script can assert that a file exists but not that its content matches the code; the code side of
each claim is already pinned by the ids listed in §3–§5. **Suite status: final at `572fd8b`.** All
implemented static, Rust and renderer checks are active; no check is pending. The manual results are
in §6, and the three standing deviations (6.2.12, 6.3.3 and T-15 installer signing) are recorded in
`../archive/security/1.2.0/audit-checklist.md` and `security-level.md` §5.
