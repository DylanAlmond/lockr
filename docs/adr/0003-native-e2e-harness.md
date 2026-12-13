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
automation; #136 (visual regression) needs that layer to exist first.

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
- `@wdio/visual-service` is known to break with the `official` provider on Linux
  (WebKitGTK + `patchedExecute` vs the visual service's `before()` hook).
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

### 3. Visual regression is a consumer of the same harness

`@wdio/visual-service` is added to the same configuration for #136. Because font
rendering and anti-aliasing differ by OS and webview, baselines are keyed by platform,
architecture and driver provider; they are not portable. Linux CI pins the display
server (Xvfb) and OS image, and gates at 0% mismatch; Windows WebView2 needs a 1% floor
for subpixel noise.

RTL and long-string coverage is primarily asserted as layout invariants (computed
direction, `scrollWidth` vs `clientWidth`, element bounds), which are deterministic on
every platform. Pixel snapshots are the smaller gate for visual appearance, not the only
proof.

### 4. Coverage and CI

The suite covers critical journeys rather than every interaction: first-run/register,
login/unlock, all items, vault, item details, create/edit, search, settings, about, the
move/delete/alert modals, and lock. CI runs the embedded provider on Linux under Xvfb,
builds the debug binary with `--no-bundle`, caches Cargo artefacts, and uploads actual
and diff images plus logs on failure. The job becomes required only after it is stable.

macOS and Windows runs are local/manual initially. A full three-OS CI matrix is a later
decision, not a prerequisite.

## Consequences

- E2E now exercises the real webview, real IPC, real encryption and real files. It can
  catch failures that a mocked Chromium page cannot.
- The harness is slower: every run needs a debug Rust build and a native window. PR
  feedback costs minutes, mitigated by Cargo and `target/` caching.
- `tauri-plugin-wdio-webdriver` is a new Rust dependency and must clear `cargo audit`,
  the SBOM, and supply-chain review. It stays debug-only, and a static check pins that
  no `wdio:` permission is committed to the default capability.
- Visual baselines are per-OS. Linux is the gated baseline; macOS and Windows snapshots
  are useful locally but unverified in CI until a matrix exists.
- Windows WebView2 cannot be compared at 0% because of subpixel noise; the 1% floor is
  deliberate.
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
