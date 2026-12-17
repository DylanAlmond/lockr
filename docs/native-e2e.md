# Native end-to-end tests

Lockr's native E2E layer drives the real debug application in its real webview. It is a fourth
test layer beside `yarn test` (vitest + jsdom), `yarn test:compliance` (static checks) and
`cargo test` (the Rust core). The decision and the rejected alternatives are recorded in
[ADR-0003](adr/0003-native-e2e-harness.md); supported targets and the manual residue are in
[platform support](platform-support.md).

Playwright is not used. It cannot attach to WKWebView or WebKitGTK, and its WebKit build is not
the system WKWebView, so it could not exercise the webviews Lockr ships on macOS and Linux.

## Run it

Prerequisites:

| Requirement | Version / package |
|---|---|
| Node.js | 24 (CI pins 24; WebdriverIO v9 itself supports Node >= 18.20) |
| Yarn | 4.18.1, activated through Corepack (`corepack prepare yarn@4.18.1 --activate`) |
| Rust | Stable, at least 1.92 (the driver plugin's MSRV) |
| Tauri 2 system dependencies | The [Tauri 2.13 prerequisites](https://v2.tauri.app/start/prerequisites/) for the host OS |
| Windows | WebView2 Evergreen Runtime |
| Linux | WebKitGTK 4.1 development packages, GTK/X11 libraries, and `xvfb` for a headless run |
| macOS | The normal Tauri macOS toolchain; a real WKWebView session |

Install once, then run the suite:

```bash
yarn install --immutable
yarn test:e2e
```

`yarn test:e2e` does two things:

1. Builds the real application with `yarn tauri build --debug --no-bundle`. `--no-bundle` skips
   installers; `beforeBuildCommand` still builds `dist/`, so the debug app embeds the production
   frontend bundle and CSP.
2. Discovers every `e2e/specs/**/*.spec.ts` and runs each one in its own `wdio run` child process,
   with a fresh temporary root, app data directory and WebDriver port.

Useful variants:

```bash
# Type-check wdio.conf.ts and the specs without launching anything
yarn test:e2e:typecheck

# One spec (repeat --spec for more than one)
yarn test:e2e --spec e2e/specs/login.spec.ts

# Reuse the existing debug binary and skip the Rust build
yarn test:e2e --no-build

# Force a rebuild even after --no-build was used
yarn test:e2e --build

# Run only the native visual regression matrix
yarn test:e2e --spec e2e/specs/visual-regression.spec.ts

# Refresh that OS's committed baselines after an intentional visual change
yarn test:e2e --no-build --spec e2e/specs/visual-regression.spec.ts --update-visual-baseline

# Build the release profile and scan the binary for the debug-only driver
yarn test:e2e:release-posture
```

`--no-build` fails if the debug binary is missing. Unknown arguments are rejected rather than
ignored.

On Linux without a display, wrap the whole command. WebdriverIO v9's built-in Xvfb integration
only wraps worker processes, while `@wdio/tauri-service` launches the app from the launcher's
`onPrepare`, before workers exist:

```bash
GDK_BACKEND=x11 WEBKIT_DISABLE_DMABUF_RENDERER=1 \
  xvfb-run -a -s "-screen 0 1920x1080x24" yarn test:e2e
```

The 1920x1080 screen clears Lockr's 1440x980 window; `xvfb-run`'s 1280x1024 default does not. The
DMA-BUF setting is required by WebKitGTK >= 2.42 on a headless display, including for in-webview
screenshots.

For a single debugging session you can bypass the per-spec orchestrator and let WebdriverIO run
the config directly. It creates a throwaway data root, removes it in `onComplete`, and uses the
service's default port:

```bash
yarn wdio run wdio.conf.ts --spec e2e/specs/register.spec.ts
```

## How the harness is put together

| Path | Responsibility |
|---|---|
| `wdio.conf.ts` | WebdriverIO configuration: embedded provider, real debug binary, serial execution, per-run environment, failure artefacts |
| `scripts/e2e/run.mjs` | Per-spec orchestrator: build once, then one WDIO process, temp root, data directory and port per spec; `--update-visual-baseline` forwards baseline update mode |
| `scripts/e2e/release-posture.mjs` | Builds the release profile and scans the binary for the debug-only driver |
| `e2e/specs/` | The critical user journeys and the visual regression matrix |
| `e2e/helpers/` | Authentication, routing, selector and visual regression helpers |
| `e2e/fixtures/` | Deterministic profile constants, the UI-only seed recipe and long-string visual fixture |
| `e2e/visual/baselines/<os>/` | Committed per-OS visual baselines (`windows`, `macos`, `linux`) |
| `src-tauri/src/lib.rs` | Debug-only driver registration and the debug-only app-data override |
| `src-tauri/Cargo.toml` | The debug-only driver crate |
| `.github/workflows/e2e.yml` | The three-OS CI matrix |

The suite launches the real debug binary (`src-tauri/target/debug/lockr`, or `lockr.exe` on
Windows) through `@wdio/tauri-service@1.5.1`'s **embedded** provider. The provider starts the app
and speaks W3C WebDriver to the in-process server over loopback. There is no external driver:
no `tauri-driver`, no `WebKitWebDriver`, and no `msedgedriver` or Edge WebDriver download.

Tests use only the ordinary WebDriver surface: `browser.$`, `browser.$$`, `browser.execute`,
`browser.keys`, `browser.getUrl`, `browser.saveScreenshot`. They do **not** use `browser.tauri`,
which needs the guest `@wdio/tauri-plugin` that this harness deliberately omits. There is no
`tauri-plugin-wdio`, no `withGlobalTauri`, no IPC mocking and no test-only import in `src/main.ts`.
The app's real commands, encryption, session state and files are exercised.

### Why one WebdriverIO process per spec

`@wdio/tauri-service` spawns the app once per WebdriverIO process, in the launcher's `onPrepare`,
and stops it in `onComplete`. `browser.reloadSession()` is only a W3C session delete/create against
the same running app; it does not respawn the process, re-read the environment or reset Rust state.
Every spec in a single run would therefore share one app, one session history and one data
directory.

`scripts/e2e/run.mjs` avoids that by running each spec in its own child process with:

- a new `mkdtemp` root under the OS temporary directory;
- a new `LOCKR_E2E_DATA_DIR` under that root;
- a free, preflighted WebDriver port (`/status` must not already answer, so a stale debug app or
  `tauri dev` cannot be driven by mistake).

`maxInstances: 1` and `specFileRetries: 0` keep the model honest. A retry would re-attach to the
same dirty app rather than start a new one; fix flakes instead of retrying them.

## App-data isolation

Each child process receives these variables; `wdio.conf.ts` also passes the platform's usual data
variable to the app:

| Variable | Used by | Meaning |
|---|---|---|
| `LOCKR_E2E_DATA_ROOT` | `wdio.conf.ts` | The per-spec temporary root |
| `LOCKR_E2E_DATA_DIR` | `wdio.conf.ts`, `lib.rs` | The app data directory the debug app must use |
| `LOCKR_E2E_PORT` | `wdio.conf.ts` | The embedded WebDriver port |
| `XDG_DATA_HOME` (Linux), `HOME` (macOS), `APPDATA` (Windows) | the app | The platform-native fallback, set for completeness |

`wdio.conf.ts` asserts that `<LOCKR_E2E_DATA_DIR>/vaults` exists before any spec runs. The Rust
core creates its vault store at startup, so this proves the app used the per-spec directory rather
than the developer's real profile. After the WDIO child exits, `run.mjs` re-checks the same path
and removes the temporary root.

`LOCKR_E2E_DATA_DIR` exists because on Windows `APPDATA` does not redirect Tauri's
`app_data_dir()`: Tauri resolves the shell's known roaming-app-data folder, not the environment
variable. Debug builds therefore honour an explicit override:

```rust
#[cfg(debug_assertions)]
fn resolve_app_data_dir(app: &tauri::AppHandle) -> std::path::PathBuf {
    if let Some(dir) = std::env::var_os("LOCKR_E2E_DATA_DIR").filter(|dir| !dir.is_empty()) {
        return std::path::PathBuf::from(dir);
    }

    app.path()
        .app_data_dir()
        .expect("Failed to resolve app data dir")
}
```

Release builds compile this function out and keep the plain `app_data_dir()` resolver. The override
is an environment variable, not an IPC command, so no hidden test command is added to the app.
`static:wdio-e2e-data-dir` pins the debug-only gate.

## Driver plugin and release posture

The driver is `tauri-plugin-wdio-webdriver = "2.0.0-next.1"`, declared under
`[target.'cfg(debug_assertions)'.dependencies]` in `src-tauri/Cargo.toml` and registered in
`run()`:

```rust
#[cfg(debug_assertions)]
let builder = builder.plugin(tauri_plugin_wdio_webdriver::init());
```

The plugin's `init()` starts the WebDriver server only when `TAURI_WEBDRIVER_PORT` is set to a valid
port, which the service does when it spawns the app. A debug build run outside the harness opens no
port.

The `2.0.0-next.1` line is chosen because the application is on **Tauri 2.13.0** and
`tauri-runtime-wry` 2.13 / wry 0.58. The older `1.5.1` driver line is built against Tauri 2.12's
WebKitGTK 2 bindings and is not compatible with Tauri 2.13's WebKitGTK 3 bindings on Linux. The
plugin also requires Rust 1.92.

No committed capability is needed. The plugin exposes zero IPC commands, its
`wdio-webdriver:default` permission set is empty, and the server starts from the plugin's Rust
`setup()` hook. `src-tauri/capabilities/default.json` keeps its exact pinned permission set and
contains no `wdio:` permission. `static:wdio-release-posture` pins that, plus the debug-only Cargo
entry, the `#[cfg(debug_assertions)]` registration and the unchanged `withGlobalTauri` setting.

One Cargo caveat matters: `[target.'cfg(debug_assertions)'.dependencies]` is not profile-aware.
Cargo's target cfg table does not distinguish `cargo build` from `cargo build --release` the way a
`#[cfg(debug_assertions)]` item does, so the Cargo section alone is not a release guarantee. The
real source gate is the `#[cfg(debug_assertions)]` registration in `lib.rs`. The static checks keep
that source posture in place; `scripts/e2e/release-posture.mjs` pins the artefact they claim to
produce. It builds the release profile and fails if the binary contains `TAURI_WEBDRIVER_PORT`, the
crate under either spelling, or the server's `tauri-plugin-webdriver is ready` line. #150 first
scanned the release binary by hand and found no driver; the script makes that check repeatable, and
`.github/workflows/e2e.yml` runs it after the suite.

The two halves are deliberate: `static:wdio-release-posture` and `static:wdio-e2e-data-dir` prove
the source cannot register the driver or read the E2E data override in a release build, and the
release scan proves the compiled binary actually omits it.

## Fixtures and helpers

`e2e/fixtures/profile.ts` holds the deterministic first-run values:

- `PROFILE_NAME` — `E2E Profile`
- `MASTER_PASSWORD` — `Marmalade-Quartz-Falcon-91`, the passphrase the Rust password-policy tests
  assert is accepted
- `PERSONAL_VAULT` — `Personal`, the vault `register_user` creates

`e2e/helpers/auth.ts` contains `registerProfile`, `selectProfile`, `unlockProfile`,
`loginProfile`, `logout`, `currentPath`, `waitForPath` and `waitForPathMatching`. `logout` is the
lock journey: there is no separate in-app lock control.

`e2e/fixtures/seed.ts` contains the reusable UI-only fixture:

- `createVault` / `openVault` — create or open a vault through the sidebar.
- `createItem` / `openItem` — create one account, card, note or identity through the real forms,
  then open it by its visible label.
- `addTagToEditingItem` — enter edit mode through the toolbar, add a tag, save.
- `seedProfile` — register, create `TARGET_VAULT`, seed one item of each kind in `Personal`, tag
  the note, and return the vault/item ids and routes.

It also exports `ACCOUNT`, `CARD`, `NOTE`, `IDENTITY`, `TAG`, `TARGET_VAULT` and the display mask
constants (`ACCOUNT_PASSWORD_MASK`, `CARD_NUMBER_MASK`, `CARD_SECURITY_CODE_MASK`,
`CARD_PIN_MASK`).

Everything in the fixture goes through controls a person uses. There is no IPC seeding, no
`browser.tauri`, and no hidden app command. Do not import `src/seed.ts`: it calls IPC directly,
uses a different password and creates a large developer fixture rather than an E2E profile.

`e2e/helpers/ui.ts` holds the shared selectors. Lockr has no `data-testid` hooks, so the helpers use
the accessibility surface and stable component classes: `fieldRow` / `fieldInput` /
`dialogFieldInput`, `modal`, `modalSubmit`, `modalButton`, `openMenu`, `vaultRow` / `vaultLink`,
`itemRow` / `expectItemRow`, `tagItem`, `panelToolbarButton`, `kindMenu`, `moveVaultSelect` and the
note-body helpers. A one-off selector may be inline in the spec that needs it; move it here once a
second spec uses it.

`e2e/fixtures/visual.ts` holds the deterministic long-string vault/account/card/note/identity,
mixed bidi body and long tags. `e2e/helpers/visual.ts` holds the visual matrix locale list,
viewports, inner-size calibration, locale switch, panel transition and modal/menu helpers, and the
`checkVisualSnapshot` wrapper that passes dynamic hide/remove selectors, the mismatch threshold
and compare data back to the spec.

## What the suite covers

| Spec | Journeys |
|---|---|
| `register.spec.ts` | First run from `/auth`, new-user form, live password-policy evaluation, registration lands on `/all-items` with the `Personal` vault and the empty state |
| `fresh-profile.spec.ts` | A spec that registers nothing sees the first-run picker and no profile files; the app data directory contains only the core's `vaults/` store |
| `login.spec.ts` | Logout (the lock path), profile picker, one wrong password with the backend rejection, correct unlock, repeatable lock/login |
| `vaults-and-items.spec.ts` | Sidebar vaults, all-items aggregation, vault-scoped list, account/card/note/identity detail panels, masked secrets, tag display |
| `item-authoring.spec.ts` | Create persists, edit every kind, empty note body blocked by native validation, move between vaults, cancel and confirm item delete, delete a vault after a wrong then correct password |
| `search-settings-about.spec.ts` | Search by display name and by tag, clear and restore, settings rename that survives logout/login, delete-account confirmation, About version from Tauri, search singleton cleanup |
| `visual-regression.spec.ts` | The `en-GB` + `ar` visual matrix at 1440x980 and 940x600: auth picker/register/login/login error, all-items, vault, every detail kind, slide-over panel open/closed, edit/create forms, settings, About, move/delete-item/delete-vault modals and long-string list/detail/alert states |

Secrets are typed into the real forms (that is part of the journey), but assertions use the
structural masks. The stored plaintext is never read back or asserted, and no test logs a secret.

## Visual regression

`@wdio/visual-service@9.3.0` is loaded by the same `wdio.conf.ts` alongside `@wdio/tauri-service`
and drives the same debug binary through the embedded provider; there is no Playwright or
mocked-IPC browser layer. `e2e/specs/visual-regression.spec.ts` is the only spec that calls
`browser.checkScreen`. It registers once, seeds the normal fixture plus a separate long-string
vault through the real UI, then captures:

- locales: `en-GB` and `ar` (the production-selectable launch locales used by this matrix);
  `en-XA` is generated dev-only and is not selectable from the production frontend bundled into
  the debug binary, so it remains a manual dev-build visual pass. Long strings are supplied by
  explicit mixed English/Arabic fixtures instead (`e2e/fixtures/visual.ts`);
- exact webview inner sizes: `1440x980` (wide) and `940x600` (narrow, at the slide-over
  breakpoint). WebDriver's window rect is the outer OS rect including the invisible borderless
  frame, so `setViewport` calibrates the outer rect until `window.innerWidth/innerHeight` equals
  the requested size and fails if the host display clamps it;
- surfaces at both sizes: auth picker, register form with live password policy, login form and
  rejected-login auth error banner; all-items; vault-scoped list; account/card/note/identity
  detail panels; narrow slide-over open and closed states; account edit; new-item picker and new
  note form; settings; About; move item, delete item alert and delete vault modals; long-string
  vault list, note detail and delete alert;
- waiting on state: panel CSS transitions finish before capture (`getAnimations` plus transform
  check), fonts are loaded, and the wrapper temporarily disables transitions/animations/carets
  and clips internal scrollports via CSSOM while each screenshot is taken, because the production
  CSP blocks injected `<style>` tags and native WebKitGTK overlay scrollbars otherwise fade on a
  timer. Normal scrolling and original inline styles are restored after each capture.

Runtime-only text is excluded from the compared pixels in `e2e/helpers/visual.ts`: month group
headings, the settings date/locale probe and the About copyright year are hidden with
`visibility: hidden` (layout preserved); `.timestamp-section` is removed with `display: none`
because the narrow slide-over panel sizes with `width: fit-content`, so changing clock text would
otherwise change the panel's pixel width. Vaults returned by the core are now sorted by name so
the sidebar order is stable across runs.

### Baselines, thresholds and failure artefacts

Baselines are committed per OS under `e2e/visual/baselines/windows`, `.../macos` and
`.../linux`. This is necessary because WebView2, WKWebView and WebKitGTK rasterise text and CSS
differently and the suite uses the system webviews and fonts, not a pinned Linux container with
bundled fonts. The filename also includes the runtime DPR (`<tag>-dpr-<dpr>.png`), so a display
scaling change cannot silently compare differently sized screenshots. A baseline is not a
cross-platform golden.

Each check tolerates at most `0.01%` mismatch (`MISMATCH_THRESHOLD_PERCENT`); larger diffs or a
missing baseline fail with the baseline, actual and diff paths. Actual and diff images are written
to `e2e/.artifacts/visual` and uploaded with the rest of `e2e/.artifacts` by the `e2e` workflow on
failure. Intentional changes are refreshed for the current OS with
`yarn test:e2e --update-visual-baseline` (or `LOCKR_VISUAL_UPDATE=1`); the update mode replaces
existing baselines on that OS and is never enabled for normal CI comparisons. Because baselines
are per-OS, run the update command on each target OS (or copy its refreshed baseline directory)
and commit the resulting PNGs.

The committed `ar` baselines catch a deliberately broken direction rule: temporarily reversing a
`[dir="rtl"]` layout rule (for example the slide-over panel transform) produces mismatches in the
`ar` snapshots and fails the spec. The matrix also asserts runtime shell and slide-over geometry
directly (sidebar on the physical start edge, slide-over anchored to the inline-end edge), so a
broken direction rule cannot be hidden by regenerating baselines from the broken UI.

## Writing a spec: traps worth knowing

- **Teleported dropdowns.** `Dropdown` renders `ul[role="menu"]` under `<body>`, outside the
  trigger. Use `openMenu(trigger, label)`; it retries because the menu closes on scroll and the
  list can refresh asynchronously after a route change.
- **Labelled `ItemField` rows.** Create/edit inputs and detail rows have no `name`, `id` or
  `aria-label`. Address them by the rendered label with the XPath helpers (`fieldInput`,
  `fieldValue`, `dialogFieldInput`) rather than by index or placeholder.
- **Clearing inputs.** WebDriver's `clearValue()` and `setValue('')` empty the DOM value without
  firing the `input` event Vue's `v-model` listens for in WebView2. To clear, type a character and
  press Backspace, or select all and press Backspace.
- **Native validation.** The empty note body is blocked by the browser's `required` validation, not
  by an in-app message. Assert `:invalid` / `validity.valueMissing` and a non-empty
  `validationMessage` through `browser.execute`, and assert that the modal and route did not change.
  Other invalid item forms can return silently without an inline message; assert that no item was
  created, not that an error appeared.
- **`cargo test` and the debug binary.** `cargo test` can leave a test/dev build at
  `src-tauri/target/debug/lockr[.exe]` that is not the E2E binary: it loads the dev URL, so the
  harness lands on `chrome-error://chromewebdata/` and every spec waits for `/auth` in vain. Run
  the E2E suite last, after the other suites, or rebuild with `yarn test:e2e` (without
  `--no-build`).
- **Never delete the last vault.** A profile with zero vaults cannot log in, because the auth view
  treats an empty vault list as a failed unlock. Create a second vault before deleting one.
- **Secret masks and reveal timing.** The account password and card number, security code and PIN
  render as masks. Reveal is temporary (10 seconds, and immediately re-masked on window blur or a
  hidden document). Assert the mask, reveal only when the journey needs it, re-mask promptly, and
  never wait out the timer expecting the value to persist.
- **`$$()` is lazy.** An element array re-resolves its elements on access, so a row captured before
  a list re-render can become an index-out-of-bounds. Wait for the rendered count, then look rows up
  by their label selector instead of indexing a stale array.
- **Search is a singleton.** The renderer's search query survives route changes, logout and login
  for the life of the app process. Clear the search box at the end of any spec that types into it.
- **Do not deep-link.** `createWebHistory` plus the Tauri asset protocol makes direct URL entry
  unreliable. Navigate by clicking, and compare `pathname` values rather than full origins.
- **No `browser.tauri`.** Without the guest plugin it throws at runtime even though TypeScript
  accepts it. Use `browser.execute` for in-page state.
- **Wait on state, not time.** Use `waitForDisplayed`, `waitUntil` and route helpers; fixed sleeps
  are the main source of WebView2/Linux flakes.

## Failure artefacts

Failure screenshots and page source are written under the gitignored `e2e/.artifacts` directory:

- `screenshots/<timestamp>-<test-title>.png` — an in-webview screenshot taken from `afterTest`
  while the session is still alive;
- `screenshots/<timestamp>-<test-title>.html` — the page source at the same point;
- `wdio-<timestamp>.log` — the service's backend log, enabled with `captureBackendLogs: true`;
- WebdriverIO's own per-worker logs.

The screenshot is rendered by the webview (WebView2 `CapturePreview`, WebKitGTK snapshot), not by
the OS, so it works under Xvfb and with a transparent, undecorated window. It is not an OS-window
capture.

The Rust backend log can be empty. Lockr does not currently write application logs to stdout, so
the captured file normally contains only panic output (and `tracing` output if a subscriber is
added). Treat the screenshot and page source as the primary diagnosis.

## Limitations

- **Lock is Logout.** There is no separate in-app lock control. Logout ends the session, drops the
  decrypted state and returns to the profile picker, where the master password is required again.
  The suite tests that real path; it does not invent a hidden lock command. The automatic idle and
  absolute session lock is covered by the renderer `tests/compliance/idle-lock.test.ts` and the
  Rust `session-termination` tests instead: a spec cannot wait out the 15-minute / 8-hour deadlines,
  and there is no manual lock control to trigger.
- **All three desktop targets run in CI.** The matrix runs Ubuntu with Xvfb and WebKitGTK 4.1,
  Windows with WebView2, and macOS with WKWebView on the hosted runners. The Linux job is the
  cheapest and fastest; the Windows and macOS jobs are slower and cost more. Native window chrome,
  installers and the updater remain manual. Hosted macOS CI cannot grant the screen-recording
  permission a full OS-window capture would need, so screenshots remain webview captures.
- **Native window chrome is not covered.** Titlebar controls, drag regions, double-click maximize,
  OS window focus, minimize and close behaviour are manual checks.
- **Installers, signing and the updater are not covered.** `--no-bundle` builds no installer, and
  there is no update pipeline to exercise.
- **No OS-window capture.** Screenshots are webview captures; they do not prove what the OS
  compositor paints outside the page.
- **Visual regression is scoped to its matrix.** Per-OS baselines cover the committed
  `en-GB`/`ar` RTL and long-string surfaces at 1440x980 and 940x600; they are not a full UI
  golden, not cross-platform, and do not cover the dev-only `en-XA` catalogue. Refresh the baselines
  on the affected OS after an intentional font, WebView or layout change.
- **Not a security proof.** The harness runs against the production frontend bundle and CSP, but
  CSP, response headers, prototype freezing and the ACL remain static checks; the harness does not
  re-prove them.
- **No performance, load or full cross-platform certification.** The suite is a critical-journey
  smoke layer, not a benchmark or a platform matrix.
- **OS clipboard may be unavailable headlessly.** Prefer asserting the core-owned copy contract and
  the `Copied!` label; do not read the clipboard through renderer APIs.

## CI

`.github/workflows/e2e.yml` is a separate job from `compliance.yml`. It runs a three-OS matrix:

- triggers on pull requests, pushes to `main`, and `workflow_dispatch` (so the same commit can be
  dispatched twice for the stability check);
- runs `ubuntu-latest`, `windows-latest` and `macos-latest`, each with a 90-minute timeout, Node 24,
  Corepack/Yarn 4.18.1 and Rust stable; `fail-fast: false` keeps the other OS results if one fails;
- installs the WebKitGTK 4.1 apt set plus `xvfb` only on Linux; Windows and macOS use the hosted
  runner's desktop and preinstalled webview toolchain;
- caches Cargo and `src-tauri/target` per OS with `Swatinem/rust-cache@v2`
  (`shared-key: e2e-<os>`);
- runs `yarn test:e2e:typecheck` before launching anything, so a broken harness or spec fails fast;
- runs `xvfb-run -a -s "-screen 0 1920x1080x24" yarn test:e2e` on Linux with
  `WEBKIT_DISABLE_DMABUF_RENDERER=1` and `GDK_BACKEND=x11`, and plain `yarn test:e2e` on
  Windows/macOS;
- runs `yarn test:e2e:release-posture` on every OS after the suite. It builds the release profile
  with `cargo build --release` and scans `src-tauri/target/release/lockr[.exe]`, reusing the same
  `src-tauri/target` cache; the first run compiles the release profile (slower), later runs reuse it;
- uploads `e2e/.artifacts` per OS on failure with a 7-day retention (including visual actual/diff
  images);
- adds no secrets and does not change the SBOM or audit jobs.

A cold cache is roughly 12-18 minutes on Ubuntu and 15-25 minutes on Windows/macOS, dominated by
compiling the Rust dependency graph and the debug binary. A warm cache is roughly 7-11 minutes on
Ubuntu and 11-18 minutes on Windows/macOS: Cargo dependencies are reused, the workspace crate
relinks, the visual matrix adds roughly 3 minutes, then the release scan runs. The release scan is
a second profile, so its first run pays the release compile once per OS; afterwards the cached
`target/release` makes it a build-and-scan step. Windows and macOS hosted runners cost more than
Ubuntu.

The jobs are **non-blocking** for now. Opening the workflow file does not make the checks required;
branch protection is a maintainer action. Make them required only after they are green on repeated
pull-request runs.

## Release checklist

The i18n release QA checklist lives in [`docs/i18n/qa-checklist.md`](i18n/qa-checklist.md) and links
the native `yarn test:e2e` suite and the visual regression matrix. The oldest-platform manual
steps remain in [`docs/platform-support.md`](platform-support.md) and the checklist's release
sign-off tables; automated webview baselines do not replace real-platform OS-window sign-off.

## Related

- [ADR-0003: Native end-to-end harness with WebdriverIO](adr/0003-native-e2e-harness.md)
- [Platform support](platform-support.md)
- [Compliance test suite](security/compliance-tests.md)
- [README](../README.md)
