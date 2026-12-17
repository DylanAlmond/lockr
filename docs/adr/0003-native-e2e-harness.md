# ADR-0003: Native end-to-end harness with WebdriverIO

- **Status:** Accepted
- **Date:** 2026-12-13
- **Deciders:** DylanAlmond

## Context

Lockr already has three test layers: static compliance checks, `cargo test` for the Rust
core, and vitest + jsdom for renderer components. None of them launches a real webview.
jsdom does not lay out, so CSS/RTL regressions, long-string overflow, focus and clipboard
behaviour, and complete user journeys are manual or untested. The compliance suite
decision (`docs/security/compliance-tests.md` §1) deliberately deferred browser
automation. #136 (visual regression) is a later followup to the i18n effort (#122) and is
not part of this decision; it is not what motivates it.

The original proposal was Playwright, run against the built frontend with a mocked Tauri
IPC layer. That is a good browser harness, but it is not a Tauri harness:

- Playwright can attach to WebView2 on Windows through CDP. It cannot attach to
  WKWebView or WebKitGTK, so it can never exercise the webviews Lockr actually ships
  on macOS and Linux.
- Playwright's WebKit is a separate build, not the system WKWebView. Treating it as a
  Safari check would be a false claim.
- Mocking IPC proves the renderer's contract with a fake, not the real command surface,
  session lifetime, encryption, or on-disk persistence.

Tauri's supported automation path is WebDriver. `tauri-driver` covers Windows and Linux;
the `@wdio/tauri-service` embedded provider now covers Windows, Linux and macOS without
an external driver, and `browser.tauri` is built on WebdriverIO rather than Selenium.

## Decision

### 1. One native harness: WebdriverIO with `@wdio/tauri-service`

E2E specs run under WebdriverIO (Mocha) through the Tauri service, using the **embedded**
driver provider. The same runner and configuration are the sole browser-automation layer;
Playwright is not added, and no second runner or fixture layer is introduced.

The embedded provider is chosen over `official` (`tauri-driver`) and `crabnebula`:

- It is the only provider that covers all three desktop targets without an external
  driver or a paid macOS key, and macOS is a shipping target whose WKWebView behaviour
  cannot be approximated by another engine.
- It also keeps a later visual service viable: `@wdio/visual-service` is known to break
  with the `official` provider on Linux (WebKitGTK + `patchedExecute` vs the visual
  service's `before()` hook).
- CrabNebula requires a paid key for macOS and OS-level Screen Recording permission,
  which hosted macOS CI cannot grant.

### 2. Black-box by default: the real binary, IPC and app data

Tests launch a debug build of the actual application. They do not mock `invoke`, do not
import a test-only renderer module, and do not enable `withGlobalTauri`. The only
test-only addition is `tauri-plugin-wdio-webdriver`, a debug-only Cargo dependency
registered under `#[cfg(debug_assertions)]`, absent from release builds.

`tauri-plugin-wdio` (mocking, frontend log forwarding) is deliberately not installed: its
guest JavaScript requires `withGlobalTauri: true`, which violates the pinned
`static:config-global-tauri` control, and mocking is the layer this ADR rejects. If it is
ever needed, it must be feature-gated and the compliance decision amended first.

Each run gets a fresh application data directory through the environment the app inherits
(`XDG_DATA_HOME` / `APPDATA` / `HOME`), asserted to resolve under a per-run temporary
root and removed afterwards. No hidden test-only command is added to the app.

**Correction (2026-12-13, #151).** The environment-only assumption above did not hold on Windows.
Tauri resolves `app_data_dir()` from the shell's known roaming-app-data folder, not from `APPDATA`,
so setting the variable did not redirect the app and a spec could have written to a developer's
real profile. The implementation therefore adds a second deliberate, debug-only test seam: a
`LOCKR_E2E_DATA_DIR` override read inside a `#[cfg(debug_assertions)]` function in `lib.rs`. Release
builds use a separate `#[cfg(not(debug_assertions))]` resolver and never read it;
`static:wdio-e2e-data-dir` pins that gate, and `yarn test:e2e:release-posture` scans the built
release binary. It is an environment variable, not an IPC command, so the "no hidden test-only
command" part of the decision is unchanged. The decision stands; only its claim that the platform
variables were sufficient was wrong. The harness is still black-box, and there are exactly two
test-only additions: the debug-only driver plugin and this debug-only data-directory override.

### 3. Visual regression is out of scope

This ADR does not adopt a visual service and does not commit to screenshot baselines.
#136 is a separate followup to the i18n effort (#122); neither #122 nor #136 is part of
this harness change.

The seam is deliberate: when #136 is picked up, it adds `@wdio/visual-service` to this
runner, config and binary rather than creating a parallel harness. That work owns the
per-OS baselines, display pinning, thresholds and RTL/long-string assertions. The
embedded provider is chosen partly so that option remains available.

**Follow-up (2026-12-17, #136).** `@wdio/visual-service@9.3.0` is now added to the same
`wdio.conf.ts` and `e2e/` suite. The matrix covers `en-GB` and `ar` at 1440x980 and 940x600 with
committed per-OS baselines, a `0.01%` mismatch threshold, failure actual/diff artefacts, and
long-string fixtures. `en-XA` is not included because it is dev-only and not selectable in the
production frontend bundle the debug binary embeds. The manual oldest-platform visual checklist
stays separate. See `docs/native-e2e.md#visual-regression`.

### 4. Coverage and CI

The suite covers critical journeys rather than every interaction: first-run/register,
login/unlock, all items, vault, item details, create/edit, search, settings, about, the
move/delete/alert modals, and lock. CI runs the embedded provider on Linux under Xvfb,
Windows on the hosted WebView2 desktop and macOS on the hosted WKWebView desktop; it
builds the debug binary with `--no-bundle`, caches Cargo artefacts per OS, and uploads
screenshots and logs on failure. The jobs become required only after they are stable.

**Follow-up (2026-12-13).** The initial Linux-only gate was a cost/scope choice, not a
harness limitation. The CI matrix now runs `ubuntu-latest`, `windows-latest` and
`macos-latest`; the Windows and macOS jobs use the same runner/config and remain
non-blocking until stable. This supersedes the "local/manual initially" sentence above.

## Consequences

- E2E now exercises the real webview, real IPC, real encryption and real files. It can
  catch failures that a mocked Chromium page cannot.
- The harness is slower: every run needs a debug Rust build and a native window. PR
  feedback costs minutes, mitigated by Cargo and `target/` caching.
- `tauri-plugin-wdio-webdriver` is a new Rust dependency and must clear `cargo audit`,
  the SBOM, and supply-chain review. It stays debug-only, and a static check pins that
  no `wdio:` permission is committed to the default capability.
- The debug-only `LOCKR_E2E_DATA_DIR` override is the second test seam (see the §2 correction).
  It is an environment variable read only inside a `#[cfg(debug_assertions)]` function, so
  release builds do not contain or honour it; `static:wdio-e2e-data-dir` and the release-posture
  scan keep that true.
- Visual regression, per-OS baselines and the RTL/long-string matrix were deferred to #136 and
  are delivered in its follow-up above, reusing this runner rather than a second harness.
- Security posture is not re-proven here. CSP, headers, `freezePrototype` and the ACL
  remain static checks; the browser layer does not exercise Tauri's production CSP.
- `docs/security/compliance-tests.md` §1 must record the new layer, and the "browser
  automation was deferred" position is retired.

## Alternatives considered

- **Playwright with a mocked IPC shim.** Rejected: no WKWebView/WebKitGTK attachment,
  WebKit is not Safari, and mocks do not prove the real command surface.
- **Playwright over CDP to WebView2.** Rejected: Windows only, requires a debug-only
  remote-debugging flag, and leaves macOS and Linux untested.
- **`tauri-driver` (`official` provider).** Rejected as the single harness: no macOS, and
  the visual service is broken on Linux. It remains usable for a non-visual Windows/Linux
  smoke if the embedded provider ever becomes unavailable.
- **Cypress, Vitest browser mode.** Rejected: neither can drive the native webview;
  vitest remains the component layer.
- **CrabNebula driver.** Rejected for now: paid macOS key and hosted-CI screen-recording
  limitations; revisit only if OS-window capture becomes a requirement.
