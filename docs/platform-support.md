# Platform support

Lockr is a Tauri 2 desktop application. This page states which desktop targets and webviews the
project supports, which platform the native E2E suite actually exercises, and what remains a manual
check.

## Supported desktop targets

| Platform | Webview | Minimum | Native E2E |
|---|---|---|---|
| Windows 10 22H2+ and Windows 11 | WebView2 (Evergreen) | Windows 10 22H2+ | CI (`windows-latest`) |
| macOS 14 Sonoma+ | WKWebView | macOS 14 Sonoma+, enforced by `bundle.macOS.minimumSystemVersion` (`14.0`) | CI (`macos-latest`) |
| Linux (Ubuntu 22.04+ and equivalent distributions) | WebKitGTK 4.1 | Ubuntu 22.04+; WebKitGTK 2.36+ with security updates (2.46 in practice); CI uses WebKitGTK 4.1 | CI (`ubuntu-latest`, Xvfb) |

The minimums follow the support-floor decision in `#134` (ADR-0009). macOS enforces macOS 14
Sonoma in the bundle configuration (`bundle.macOS.minimumSystemVersion: "14.0"`). Windows 10 22H2+
is documentation-only because WebView2 is evergreen; note that Windows 10 is past its OS
end-of-support even though its patched WebView2 remains supported. On Linux, Ubuntu 22.04 is
supported as long as its WebKitGTK is security-updated in place, and the Linux boot capability gate
below catches unpatched or older runtimes.

The renderer targets Safari 15.4 / Chromium 105 CSS through Lightning CSS
(`css.transformer: 'lightningcss'`, targets `safari >= 15.4`, `chrome >= 105`). `:has()` is kept
and is the hard CSS floor. CSS nesting is flattened at build time; every `100dvh` declaration has a
`height: 100vh` fallback before it; `text-box-trim` stays inside
`@supports (text-box-trim: trim-both)`; `corner-shape` stays inside
`@supports (corner-shape: squircle)`; and `:dir()` is not used (RTL uses `[dir="rtl"]`). The build
and static compliance checks verify these constraints. `yarn rtl:check` runs the physical-property
guard in CI; new physical direction declarations fail unless they are an approved physical-only
case in the `scripts/rtl-check.mjs` allowlist (platform chrome reservations, the decorative auth
shield centring, and the login mask gradient reversed in the explicit RTL layer). `yarn rtl:check`,
`yarn i18n:check` and `yarn i18n:copy` run in CI alongside lint and the test suites.

### Linux boot capability gate

On Linux, Lockr checks `CSS.supports('selector(:has(*))')` before mounting Vue. When the probe is
false, the renderer replaces the app root with a static English unsupported screen and stops before
any application mount or Tauri IPC; no profile or vault data is touched. Unsupported WebKitGTK
runtimes are therefore stopped at launch rather than rendering a broken UI. Other desktop platforms
are not blocked by this gate.

The native E2E suite builds against Tauri 2.13 and the system webviews above. It is **not** a
cross-platform certification: see [native E2E](native-e2e.md) for the suite's coverage and
prerequisites.

## What the native E2E suite runs on

All three desktop targets run in the `e2e` workflow: Linux on `ubuntu-latest` with Xvfb and the
WebKitGTK 4.1 packages, Windows on `windows-latest` with WebView2, and macOS on `macos-latest` with
WKWebView. The Linux job is the cheapest and fastest; the Windows and macOS jobs are slower and cost
more. They are non-blocking until stable. Hosted macOS CI cannot grant the OS permission a full
window capture needs, so E2E screenshots remain webview captures.

The suite also runs an automated visual regression matrix for `en-GB` and `ar` at 1440x980 and
940x600, covering RTL, long-string fixtures, auth, shell, details, forms, modals and the
slide-over/panel states. Baselines are committed per OS under `e2e/visual/baselines/{windows,
macos,linux}` because the system webviews and fonts render differently; they are not a
cross-platform golden. See [native E2E](native-e2e.md#visual-regression). The `en-XA` pseudo-locale
is dev-only and stays a manual dev-build visual pass.

## Manual and out of scope

These are not automated by the native E2E suite:

- native window chrome, titlebar controls, drag regions and OS focus/minimize/close behaviour;
- installers and installer signing (T-15 remains a standing deviation);
- the updater (there is no update pipeline to exercise);
- OS-window capture (E2E screenshots capture the webview, not the composited OS window);
- visual and RTL regression baselines for locales/surfaces outside the committed native matrix,
  or on a platform/DPR with no committed baseline (the automated `en-GB`/`ar` matrix is described
  in [native E2E](native-e2e.md#visual-regression) and uses per-OS baselines);
- oldest-platform smoke testing on macOS 14, Windows 10 22H2 and Ubuntu 22.04, which remains a
  manual release check; follow the oldest-platform release checklist below and record results in
  [docs/i18n/qa-checklist.md](i18n/qa-checklist.md);
- performance, load and full cross-platform certification.

Static controls, the Rust core and the jsdom renderer suite are unchanged by this layer. Their
record is in the [compliance test suite](security/compliance-tests.md).

## Oldest-platform release checklist

Run this manual check against release builds on each oldest supported target before shipping a
release: macOS 14 Sonoma, Windows 10 22H2 and Ubuntu 22.04 with its WebKitGTK security-updated
(WebKitGTK 2.36+, 2.46 in practice). Record the OS and webview versions with the result.

1. **Launch and gate:** the app opens; on Linux confirm the native webview has `:has()` support and
   is not blocked by the capability gate. Optionally simulate `CSS.supports` returning false to
   confirm the static English unsupported screen appears without mounting the app.
2. **Login and unlock:** sign in with an existing profile, unlock a vault and confirm the profile
   and vault data load normally.
3. **Registration and persistence:** register a new profile, create a vault and an item, then
   restart and unlock it again.
4. **Dates:** confirm item timestamps, timestamps in detail views and month grouping render
   correctly.
5. **Arabic RTL:** when the beta locale is available, switch to Arabic and check the sidebar,
   detail panel, slide-over panel, modals, mirrored icons and bidi values in RTL. Confirm Arabic
   diacritics do not clip and line heights hold with the per-script system fallback fonts (no
   bundled fonts), and confirm window controls stay on the physical platform edge.
6. **Search:** search across vaults and tags; confirm results and empty states behave.
7. **Long strings:** use long item names, notes and tags; check list rows, detail panels and modals
   do not clip or overflow.
8. **Sidebar and modals:** collapse/expand the sidebar, open and close the detail panel, open the
   new-item, delete and about modals and confirm focus, placement and dismissal.

Record the OS build, webview version, date, result and screenshots or logs for every item in
[the release QA checklist](i18n/qa-checklist.md). The automated evidence recorded there covers
copy, catalogues, errors, direction, search, build flatness and tests; the per-platform visual and
interaction passes are release sign-off steps and must not be claimed without running them on the
real target.

## Related

- [i18n release QA checklist](i18n/qa-checklist.md)
- [Native E2E](native-e2e.md)
- [ADR-0003: Native end-to-end harness](adr/0003-native-e2e-harness.md)
- [ADR-0009: Support floor and Lightning CSS transpilation](adr/0009-support-floor-and-lightningcss.md)
- [README](../README.md)
