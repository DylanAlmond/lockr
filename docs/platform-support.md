# Platform support

Lockr is a Tauri 2 desktop application. This page states which desktop targets and webviews the
project supports, which platform the native E2E suite actually exercises, and what remains a manual
check.

## Supported desktop targets

| Platform | Webview | Minimum | Native E2E |
|---|---|---|---|
| Windows 10 22H2+ and Windows 11 | WebView2 (Evergreen) | Windows 10 22H2+ | Local/manual |
| macOS | WKWebView | macOS 14 Sonoma+ | Local/manual |
| Linux (Ubuntu 22.04+ and equivalent distributions) | WebKitGTK 4.1 | Ubuntu 22.04+; WebKitGTK 4.1 in CI (the `#122` floor is WebKitGTK 2.36+ with security updates) | Gated Linux CI |

The minimums follow the support-floor decision in `#122` / `#134`. macOS enforcement
(`bundle.macOS.minimumSystemVersion`) and the Linux WebView capability gate are part of that plan,
not this harness change; until they land, treat the table as the release target and verify the
oldest supported platform manually.

The native E2E suite builds against Tauri 2.13 and the system webviews above. It is **not** a
cross-platform certification: see [native E2E](native-e2e.md) for the suite's coverage and
prerequisites.

## What the native E2E suite runs on

Linux is the gated platform: the `e2e` workflow runs on Ubuntu with Xvfb and the WebKitGTK 4.1
development packages. Windows (WebView2) and macOS (WKWebView) runs are local and manual; hosted
macOS CI cannot grant the OS permissions a full window capture needs, and offscreen WKWebView is a
known weak spot.

## Manual and out of scope

These are not automated by the native E2E suite:

- native window chrome, titlebar controls, drag regions and OS focus/minimize/close behaviour;
- installers and installer signing (T-15 remains a standing deviation);
- the updater (there is no update pipeline to exercise);
- OS-window capture (E2E screenshots capture the webview, not the composited OS window);
- visual and RTL regression baselines, including long-string layout — `#136` owns that work and
  should extend this runner rather than add a second harness;
- oldest-platform smoke testing on macOS 14, Windows 10 22H2 and Ubuntu 22.04, which remains a
  manual release check;
- performance, load and full cross-platform certification.

Static controls, the Rust core and the jsdom renderer suite are unchanged by this layer. Their
record is in the [compliance test suite](security/compliance-tests.md).

## Related

- [Native E2E](native-e2e.md)
- [ADR-0003: Native end-to-end harness](adr/0003-native-e2e-harness.md)
- [README](../README.md)
