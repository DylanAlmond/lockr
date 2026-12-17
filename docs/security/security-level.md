# Security level

This document states what security level Lockr claims, against what, and how that was measured. It
is written to be read by someone who does not trust the application — a User, an auditor, or a
reviewer deciding whether to install it.

**It is a self-assessment, not a certification.** No third party has assessed Lockr. Every claim
below points at a checklist row, which points at evidence.

Decision record for [#72](https://github.com/DylanAlmond/lockr/issues/72) (parent
[#63](https://github.com/DylanAlmond/lockr/issues/63)).

## 1. Scope

| | |
|---|---|
| **Product** | Lockr 1.3.0, Tauri 2 desktop application |
| **Assessed surface** | The Vue renderer and the renderer↔Rust seam: `invoke`, Tauri configuration, capabilities, and the shipped bundle |
| **Not assessed** | Rust cryptography and vault-format correctness (ADR-0001), the OS, the webview engine, and anything requiring memory forensics |
| **Not present** | No sync, no Device pairing, no network listener, no updater, no deep links |
| **Pinned to** | commit `572fd8b` (G12 close-out plus the 1.3.0 version bump) - a claim is valid only for the commit it names |
| **Method** | OWASP ASVS 5.0 Level 2, client tier, plus a Tauri 2 hardening supplement |

"Level 2" means **all applicable L1 and L2 requirements**, not a subset. That is why the claim is
split into a target and a status.

## 2. The claim

**Target:** ASVS 5.0 Level 2, client tier, plus the Tauri supplement recorded in
`docs/archive/security/1.2.0/research/audit-baseline.md`.

**Status:** *assessed against L2.* The conformance sweep is complete against `572fd8b` on
2026-12-08. **No ASVS level is claimed** — a compliance claim needs zero open deviations, and one
row remains partial (registration and the strength meter are unthrottled) and three are standing
deviations (6.2.12, 6.3.3 and T-15 installer signing). All 30 findings are fixed.

The audit baseline and the research snapshots in `docs/archive/security/1.2.0/research/` were taken on the 1.2.0
tree. The only application change after `15ccb22` is the 1.3.0 version bump, so the security
behaviour assessed here is unchanged; the release version is 1.3.0. The manual runtime rows were
re-run by the driving dev on 2026-12-08 and passed, except T-15 code signing (standing deviation).

| Rung | Meaning |
|---|---|
| **In assessment** | The sweep is not complete. No level is claimed. |
| **Assessed against L2** | The sweep is complete against a pinned commit; every deviation is enumerated in `../archive/security/1.2.0/findings.md`. Still not a compliance claim. **← Lockr is here** |
| **Compliant within a named profile** | Zero open deviations. Self-assessed. |
| **Independently certified** | A third party has assessed it. Not claimed, not planned. |

The target does not move. The status moves as deviations close or open, and the document is
re-pinned on every release.

## 3. How it was measured

1. **Baseline** — the applicable ASVS 5.0 L1/L2 rows and Tauri controls were extracted, with every
   dropped requirement and its reason recorded (`../archive/security/1.2.0/research/audit-baseline.md`).
2. **Conformance sweep** — each applicable row is marked met, partial, deviated, or N/A-with-reason
   in `../archive/security/1.2.0/audit-checklist.md`.
3. **Adversarial pass** — the threat model's in-scope adversaries are exercised against the renderer,
   and findings are recorded with the citation format in `threat-model.md` §11.
4. **Evidence** — governed by `evidence-standard.md`; automated checks are preferred wherever a
   control can be asserted mechanically, and the suite that implements them is specified in
   `compliance-tests.md`.

## 4. Findings

Across **106 checklist rows**: 38 met, 58 fixed, 1 partial, 3 deviated, 6 not applicable, 0
unchecked. G2 closed the six Group 1
findings that were fix-specified: F-01-F-04, F-06 and F-07. G3 closed F-09 (stored icon values) and
F-21 (upload limits). G4 closed F-13 (profile switch), F-19 (session timeouts) and F-20 (auth
policy). G5 closed F-15 (login throttling) and F-18 (master-password policy). G6 closed F-10
(revealed secrets never expire) and F-11 (clipboard retains secrets). G7 closed F-17 (unbounded
strings crossing IPC). G8 closed F-28 (non-atomic vault writes) and F-29 (raw error detail over IPC).
G9 closed F-27 (no security log). G10 closed F-24, F-25 and F-26 (SBOM, dependency gates, dead
Logo.dev path). G11 closed F-05 (the command allowlist). G12 closed the four documentation findings:
F-08 (egress allowlist), F-16 (command/validation matrix), F-22 (crypto inventory) and F-23
(per-tier protection requirements). G1 closed F-12, F-14 and F-30.

The deviated and fixed rows resolve into **30 findings**, all fixed, in the project's severity
scheme, not CVSS:

| Severity | Count | Findings |
|---|---|---|
| **P0** — renderer compromise → vault read/write/exfiltration | 1 | F-14 (G1) |
| **P1** — secret exposure to a local observer, or vault-derived data leaving the machine | 3 | F-09 (G3), F-12 (G1), F-30 (G1) |
| **P2** — hardening gap that raises the likelihood of P0/P1 | 11 | F-01–F-04 (G2), F-10 (G6), F-11 (G6), F-13 (G4), F-15 (G5), F-18 (G5), F-19 (G4), F-28 (G8) |
| **P3** — hygiene | 15 | F-05 (G11), F-06/F-07 (G2), F-08 (G12), F-16 (G12), F-17 (G7), F-20 (G4), F-21 (G3), F-22 (G12), F-23 (G12), F-24/F-25/F-26 (G10), F-27 (G9), F-29 (G8) |

The four that mattered most at audit close:

- **F-14 (P0) — any vault file could be deleted by id.** No ownership check, no unlock requirement, no
  re-authentication; `list_vault_ids` enumerated every vault file on disk. A compromised renderer
  could destroy every User's vault on the machine. **Fixed in G1:** ownership plus fresh
  master-password verification, and deletion renames the file to `<id>.vault.deleted` (ADR-0002).
- **F-09 (P1) — vault-controlled icon URLs are fetched with no scheme allowlist.** Merely listing an
  item can send a request to an attacker-chosen host, leaking IP and user agent. **Fixed in G3:** a
  backend validator accepts only a decodable PNG/WebP data URL or an app-relative path on write and
  load; all nine bindings go through one renderer guard. G2's `img-src 'self' data:` remains the
  outer boundary.
- **F-12 (P1) — no command checks `vault_id ∈ active_user.vault_ids`.** Latent while only one User's
  vaults are unlocked, and a cross-User read path in combination with F-13. **Fixed in G1:** every
  vault/item/secret command resolves the active User's ACL before touching the unlocked map.
- **F-30 (P1) — profile reads exposed the full `User` record.** `get_users` returned
  `encrypted_secret_key` and `vault_ids` before login. **Fixed in G1:** all three profile commands
  return `SafeUser`.

**Notable absence:** there is no HTML, script, navigation or `postMessage` sink in the renderer. The
audit found no live cross-site-scripting path, which is why the missing CSP is P2 rather than P0.

**Session bounds:** an unlocked vault is now a bounded session. Switching User locks and zeroizes the
prior session before adopting new credentials; 15 minutes without an authenticated command, or
8 hours from login, does the same; an expired session cannot be refreshed by renderer activity. See
`auth-policy.md`.

**Credential gates:** registration now requires at least 12 characters and a zxcvbn score of 3 (of
4), with the User's name and product terms as zxcvbn inputs and a direct context check; the Rust core
is the enforcement point and the rule text and per-rule state are generated by the backend. Login is
throttled installation-wide: five consecutive failures within a 15-minute window lock every profile
for 5 minutes, so switching accounts cannot reset the counter; after the lock is served a fresh set is
required, and the next lock doubles (10 minutes, then the 15-minute cap). The escalation level decays
after 24 hours without a failure. The throttle is persisted across restart in a non-secret counter
file and its `attempt` boundary rejects a locked installation before the verifier. The renderer shows
a pre-submit countdown that drives both the label and button and clears the failure when returning to
the user list. Registration and the strength meter are not throttled (row 2.4.1 is partial). See
`auth-policy.md` §2.

**Renderer secret lifetime and clipboard:** a revealed password or card secret re-masks after ten
seconds or immediately when the window loses focus or the document becomes hidden; hiding drops the
reference so the next reveal refetches. Editor drafts are dropped on unmount, route change or item
change rather than waiting for a save. Copying is now core-owned: `copy_item_secret` reads the value
in Rust, writes the OS clipboard and returns only success or a generic failure, so a copied secret
never becomes a JavaScript string. Rust compare-and-clears the clipboard after 30 seconds only if it
still holds the copied value, and logout clears a still-matching value immediately. The renderer
still cannot zeroize a JavaScript string; this bounds reachability, not memory residency (R-S7). See
`secret-lifetime.md`. The real-window and OS-clipboard manual steps in that document were run on
2026-12-08 and passed.

**Durability and error surface:** a vault save now writes a sibling temp file, flushes it and renames
it over the live file, so a crash, power loss or full disk before the rename leaves the previous vault
intact. The test suite injects a failure in that window and proves the original still decrypts. Errors
crossing IPC carry a stable code and a generic message; raw filesystem paths, serde line/column detail
and object identifiers (vault, item and user ids) stay in Rust `Debug` and the error source chain. The
ad-hoc prints are gone. The failure-injection test automates the save window; a real crash/power-loss
run was also performed on 2026-12-08 and passed. See `../archive/security/1.2.0/findings.md` F-28/F-29.

**Security logging:** the Rust core writes `auth.log` in the app data directory. It records login
success and failure, the installation lockout, authorisation denials and unexpected error classes,
one RFC 3339-stamped line each. It carries profile and vault ids and fixed class names only - the
event type has no field for a password, secret, item payload, filesystem path or error message.
Rotation keeps `auth.log` and one previous generation at 1 MiB each, with mode 0600 on Unix and the
per-user app data ACL on Windows. Writing is fail-open, so an unwritable disk never changes an
authentication or authorisation decision, while the decisions themselves remain fail-closed. The
log is local: it is not tamper-evident and not off-host, and a local attacker with app-data write
access can edit or delete it. The desktop failed-login run was performed on 2026-12-08 and passed,
including the IPC hop. See `logging-policy.md` and F-27.

**Documentation close-out (G12):** the remaining policy and inventory documents are written and
cross-linked. The command surface and its authorisation rules are in `command-matrix.md`; every
command names its caller, the session and ACL gates, the per-field bounds from `input-limits.md`,
the item-kind rules and the failure surface. The cryptographic inventory is in
`crypto-inventory.md`: keys, sizes, algorithms, parameters, storage, the envelope choice (a single
vault data key derived from the master password plus secret key, with the secret key wrapped under a
password-derived key), the file formats and the absence of a per-file algorithm identifier. The
per-tier protection table is `threat-model.md` §2.1: for each of T1/T2/T3 it states at-rest
encryption, IPC exposure, masking, logging and retention on lock. The egress allowlist is §4.1.
These close F-08, F-16, F-22 and F-23.

### 4.1 Permitted communication (egress allowlist)

F-08 / ASVS 13.1.1. The README says "no network requests". This is the written inventory that makes
the claim checkable against a document instead of only against the bundle.

| Destination | Build | Why it is permitted | Boundary that enforces it |
|---|---|---|---|
| Tauri IPC (`ipc:` and `http://ipc.localhost`) | production and dev | The only renderer↔core transport; every vault operation uses it | `connect-src "ipc: http://ipc.localhost"`; the 35-command capability allowlist; typed arguments and the ACL in `command-matrix.md` |
| The app's own origin (`'self'`) | production and dev | Bundled HTML, CSS, JavaScript, fonts and local images | `default-src`, `script-src`, `style-src`, `font-src` are `'self'` |
| `data:` images | production and dev | Inline PNG/WebP icons written by the icon pipeline | `img-src 'self' data:`; `icon.rs` accepts only a decodable PNG/WebP data URL or an app-relative path |
| `http://localhost:1420` and `ws://localhost`/`127.0.0.1:1420`/`1421` | **dev only** | Vite dev server and HMR | `devUrl` and `devCsp` only. The production CSP has no `ws:` origin, and the packaged app serves `frontendDist`, not the dev server |
| OS clipboard | production and dev | Explicit user action: copy a secret | `copy_item_secret` reads and writes in the core, returns no value, and compare-and-clears after 30 s or on teardown |

No other destination is permitted. In particular the shipped app has:

- no external HTTP(S) request — zero `fetch(`, `XMLHttpRequest`, `WebSocket`, `EventSource` or
  `sendBeacon` calls in `src/`; no `http`, `shell`, `fs` or `opener` plugin or capability;
- no updater, deep links, sync, network listener or single-instance activation;
- no renderer-controlled URL binding: the only `:src` bindings are `<img>` and pass through
  `safeIconUrl`, and there is no `:href`, form action or `window.open`;
- no source map, fixture or token in the bundle.

**Absence search (E0):** `rg -n 'fetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon' src/` →
0 hits; `rg -n 'window\.open|:href|:action|formaction' src/` → 0 hits, the second also pinned by
`static:source-navigation`.

The bundle's only external host **literals** are `www.w3.org` (the SVG namespace on bundled assets),
`vuejs.org` (Vue error text) and `formatjs.github.io` (a non-fetched `@formatjs/intl` diagnostic
string emitted by the i18n runtime). None is fetched; `static:bundle-external-hosts` allowlists the
literal strings, not a request, and the CSP `connect-src` remains `ipc: http://ipc.localhost`.

**Verified by:** `static:csp`, `static:csp-dev`, `static:csp-injection`, `static:headers`,
`static:bundle-external-hosts`, `static:source-url-attrs`, `static:source-navigation`,
`static:capabilities-opener` and `static:bundle-secrets`. Adding any network feature, updater, deep
link or `opener` call invalidates this table and the threat model's §10 list.

Full detail, evidence and status per finding: `../archive/security/1.2.0/findings.md`. Per-row status: `../archive/security/1.2.0/audit-checklist.md`.

### 4.2 Single factor (6.3.3) in plain words

Lockr's only factor is the master password. The 32-byte secret key is stored encrypted under that
password, so it adds work to an offline attack but is not independent possession. OS login does not
gate the vault: anyone with the User's open session can read it.

**Consequence:** a stolen master password plus a stolen vault file is sufficient to decrypt the
vault. There is no second factor to stop it.

## 5. What a reader should not infer

- **Not certified.** No external assessor has reviewed this. "Assessed against L2" is a statement
  about method and scope, not a certificate.
- **Not a statement about the OS.** Per-user file permissions, installer signing, and the webview
  engine are assumed, not verified here (threat model AS1–AS5).
- **Not a statement about cryptography.** Use of Argon2id and AES-256-GCM is recorded as a
  configuration fact in `crypto-inventory.md`; no cryptanalysis was performed.
- **Not a statement that every checklist row is met.** At this pin 1 row is partial and 3 are
  standing deviations (6.2.12, 6.3.3 and T-15 installer signing). Those are enumerated, not rounded
  up.
- **Not a statement about memory.** JavaScript strings cannot be zeroized; renderer secrets are
  reachable-limited, not erased. The Rust core's `zeroize` use is separate and real.
- **No network surface today.** Absence of sync, updater and deep links is recorded so a future
  addition cannot inherit a stale claim.
- **Not a tamper-evident audit trail.** `auth.log` is a local record for the User and an assessor;
  an attacker with app-data write access can edit or delete it, and it is never shipped off-host
  (`logging-policy.md` §7).
- **Runtime configuration was checked.** G2's CSP, prototype freeze, capability set and opener
  removal are pinned by static config/source checks and were exercised on a desktop build on
  2026-12-08: dev load/HMR/`invoke`/CSP-clean console, release load/font/icons, devtools absence,
  `Object.isFrozen`, `fetch` blocking, remote icon blocking, opener rejection and drag-region
  double-click maximize, plus the four response headers on the custom-protocol document. T-16 is
  runtime checked.
- **Manual runtime runs passed.** The real desktop login-throttle, idle/absolute expiry,
  reveal/blur, OS-clipboard, oversize-invoke, failed-login logging, crash/power-loss,
  release-devtools and installer-payload checks in `compliance-tests.md` §6 were run on 2026-12-08
  and passed. T-15 installer code signing remains a standing deviation, so no signed artefact is
  claimed.

## 6. How to check this document

Each claim cites a checklist row; each row names its evidence, automated where possible. The
checklist is re-runnable: run it against a commit and the diff shows what changed. If a claim here
does not lead to a row, the claim is wrong and should be removed. The supporting inventories are
`command-matrix.md` (§2 enforcement layers, §2.1 ACL, §4–§5 commands), `crypto-inventory.md`
(§4 crypto claim), `threat-model.md` §2.1 (tier requirements), `input-limits.md` (field maxima) and
§4.1 above (egress).

## 7. Change log

| Date | Commit | Change |
|---|---|---|
| 2026-11-27 | `f3d5c82` | Document created; target set |
| 2026-11-27 | `f3d5c82` | Conformance sweep complete; status = assessed against L2; 29 findings recorded |
| 2026-12-03 | `abd37db` | G2: F-01–F-04, F-06, F-07 fixed; checklist totals reconciled (41 met, 17 fixed, 12 partial, 29 deviated, 6 n/a, 1 unobservable) |
| 2026-12-03 | `e0544cb` | G2 review follow-up: restored drag-region double-click permission, tightened config pins, removed inline SVG style, exact release sourcemap guard; runtime checks remain unverified |
| 2026-12-04 | `485357f` | G3: F-09 and F-21 fixed; checklist totals 41 met, 21 fixed, 11 partial, 26 deviated, 6 n/a, 1 unobservable |
| 2026-12-04 | `b8939a2` | G3 review follow-up: parity and evidence wording corrected; both upload pipelines pinned; no status change |
| 2026-12-04 | `4197403` | G4: F-13, F-19 and F-20 fixed; checklist totals 41 met, 26 fixed, 11 partial, 21 deviated, 6 n/a, 1 unobservable; session bounds added to §4 |
| 2026-12-04 | `a528a70` | G4 follow-up: renderer interaction reported to the core via throttled `touch_session`; no status change |
| 2026-12-04 | `c675cf2` | G4 review follow-up: core expiry monitor, fetch-only renderer policy, Lock now `lock_vault` call site, failed-login teardown, unified command session boundary, strengthened tests; no status change |
| 2026-12-05 | `cb5cec2` | G5: F-15 and F-18 fixed; checklist totals 41 met, 31 fixed, 11 partial, 16 deviated, 6 n/a, 1 unobservable; credential gates added to §4 |
| 2026-12-05 | `0417228` | G5 review follow-up: consecutive-window reset and escalation decay, `attempt` boundary, derived fixture needle, backend rule text, login sequence guard; checklist totals 41 met, 30 fixed, 13 partial, 15 deviated, 6 n/a, 1 unobservable |
| 2026-12-05 | `7d75c15` | G5 navigation and throttle-scope follow-up: the picker clears the failure/typed password, late results are discarded (late success logs out), and one installation-wide counter replaces per-User state; totals unchanged |
| 2026-12-05 | `61709d4` | G5 review follow-up: the picker shows the countdown, runtime state is a single entry (legacy files merged and rewritten without profile ids), and picker/rewrite tests were added; totals unchanged |
| 2026-12-06 | `4bde28c` | G6: F-10 and F-11 fixed; renderer reveal bound, editor draft teardown and core-owned clipboard compare-and-clear; totals 41 met, 33 fixed, 13 partial, 12 deviated, 6 n/a, 1 unobservable |
| 2026-12-06 | `00e27d6` | G6 review follow-up: in-flight blur, draft-teardown ordering, clipboard clear on every teardown, the 30-second pin and the `renderer:editor-draft-teardown` suite; totals unchanged |
| 2026-12-06 | `82ce341` | G7: F-17 fixed; named per-field maxima enforced in `validation.rs` before any write, login/password-meter bounds, renderer `maxlength` parity; totals 41 met, 35 fixed, 13 partial, 10 deviated, 6 n/a, 1 unobservable |
| 2026-12-06 | `8b399ee` | G7 review follow-up: bounded id arguments, pre-teardown profile-name rejection, character-count minimum preserved, confirmation/expiry input fixes, icon/id boundary tests; totals unchanged |
| 2026-12-06 | `177820e` | G7 test follow-up: command-bounds matrix consolidated into the integration suite and the pre-teardown oversize-registration rejection pinned; totals unchanged |
| 2026-12-06 | `c9f3bb2` | G7 test follow-up: matrix split by field class, icon byte limit bracketed by a valid-shaped payload, and `renderer:input-limits` added for representative form controls; totals unchanged |
| 2026-12-07 | `6bfd32c` | G8: F-28 and F-29 fixed; atomic temp+fsync+rename save with an injected pre-rename failure, coded generic Display/Serialize with detail retained in `Debug`, ad-hoc prints removed; totals 41 met, 37 fixed, 12 partial, 9 deviated, 6 n/a, 1 unobservable |
| 2026-12-07 | `5d0735b` | G8 review follow-up: one code/message match, test-only save hook, second temp-create failure test, coded UUID-parser and missing-credential errors, unused `thiserror` removed, temp file documented; totals unchanged |
| 2026-12-07 | `d080a15` | G8 review follow-up: the UUID parser failure is a coded `invalid_id`, with the parser detail retained in `Debug`/`source()`; totals unchanged |
| 2026-12-07 | `184181e` | G9: F-27 fixed; local `auth.log` records login/lockout/denial/error-class events with ids and classes only, rotates at 1 MiB with one retained generation, and fails open on write; totals 41 met, 41 fixed, 12 partial, 5 deviated, 6 n/a, 1 unobservable |
| 2026-12-07 | `eb6f4ba` | G9 review follow-up: success is written only after session adoption, the unexpected-class list lives on `VaultError`, the record-then-return shape is one helper, and the policy states the malformed-id and flood limits; totals unchanged |
| 2026-12-07 | `c0b3180` | G10: F-24, F-25 and F-26 fixed; generated CycloneDX SBOM, npm/cargo audit gates and the dead Logo.dev path removed; rows 13.3.1, 13.3.2, 15.1.2, 15.2.1, 15.2.3, P-08 closed; totals 35 met, 49 fixed, 10 partial, 5 deviated, 6 n/a, 1 unobservable |
| 2026-12-07 | `9592d42` | G10 review follow-up: release tag/SBOM root from `tauri.conf.json`, explicit absent-`.env` check, direct audit gate separated from the full-graph review, SBOM floor and glossary terms; no status change |
| 2026-12-08 | `586fdea` | G11: F-05 fixed; `COMMANDS` feeds `AppManifest::commands`, the capability grants the matching 35 `allow-*` permissions and `static:command-scope` pins all three lists; T-05 fixed; totals 35 met, 51 fixed, 9 partial, 4 deviated, 6 n/a, 1 unobservable |
| 2026-12-08 | `15ccb22` | G11 review follow-up: handler parsing strips comments, the core-permission check reuses the parity helper, comments say bare `allow-*`, the maintenance rule includes the matrix, and runtime enforcement is labelled a framework citation; no status change |
| 2026-12-08 | `6f9917a` | G12: F-08, F-16, F-22 and F-23 fixed; egress allowlist (§4.1), `command-matrix.md`, `crypto-inventory.md` and `threat-model.md` §2.1 written; every finding now fixed; totals 35 met, 58 fixed, 4 partial, 3 deviated, 6 n/a, 0 unchecked. Documentation-only change; code head remains `15ccb22` |
| 2026-12-08 | manual | G12 manual verification by the driving dev: baseline §9.1–§9.3/§9.5–§9.9, denied invoke, reveal/clipboard, oversize invoke, login throttle, session expiry, crash/power-loss save, devtools, installer payload and the custom-protocol response headers (T-16) all passed; T-15 code signing remains deviated; totals 38 met, 58 fixed, 1 partial, 3 deviated, 6 n/a, 0 unchecked | |
| 2026-12-08 | `572fd8b` | Release version bumped to 1.3.0; the assessed tree is unchanged after `15ccb22` and the 1.3.0 version bump. G12 close-out remains docs-only |
