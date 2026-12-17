# ADR-0009: Support floor and Lightning CSS transpilation

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** DylanAlmond

## Context

The renderer uses untranspiled CSS nesting, `:has()`, `100dvh` and `text-box-trim`. Tauri documents macOS 10.15 as a minimum, but that WebKit cannot run this CSS. On Linux, WebKitGTK versions vary by distribution; Ubuntu 22.04 is a supported LTS through 2027 and its WebKitGTK is security-updated in place, but the original 2.36 baseline is old. Requiring WebKitGTK 2.44 would exclude a patched LTS for no functional gain once nesting is flattened.

The choice is between declaring a modern native floor and transpiling to a lower one. `:has()` and `dvh` cannot be polyfilled by CSS lowering, so they set a hard lower bound regardless.

## Decision

- Transpile with **Lightning CSS** through Vite, targeting `safari >= 15.4` and `chrome >= 105`. Nesting is flattened; `:has()` is kept and sets the hard CSS floor.
- Declared support matrix:
  - macOS 14.0 Sonoma, enforced by `bundle.macOS.minimumSystemVersion`.
  - Windows 10 22H2+ (WebView2 evergreen; documentation only).
  - Ubuntu 22.04+ / WebKitGTK 2.36+ (security-updated to 2.46).
- Add `height: 100vh` before each `100dvh` (dvh is Safari 15.5).
- Guard `text-box-trim` with `@supports`; `corner-shape` is already guarded.
- Do not use `:dir()`.
- Enforce and verify: macOS installer setting; a Linux pre-mount capability gate for `:has()` with a static English unsupported screen; update the existing `docs/platform-support.md` and add a README requirements table; a manual oldest-platform release checklist.
- Release builds stay on `ubuntu-22.04`.

## Consequences

- A new build dependency and a CSS target to maintain; Vue scoped styles and `:deep()` output must be verified after switching transformers.
- macOS 14 excludes older, unpatched macOS versions; that is deliberate for a password manager.
- Windows 10 is past OS end-of-support but still runs a patched WebView2; the documentation states the risk.
- Ubuntu 22.04 is supported as long as its WebKitGTK is security-updated; the runtime gate catches unpatched systems.
- `text-box-trim` silently degrades on macOS 14 and older WebKitGTK; the guard makes that explicit.
- No JS floor change: Vite targets `es2020`, and the required `Intl` APIs predate the CSS floor.

## Alternatives considered

- **Declare the native floor and skip transpilation**: macOS 13.4 and WebKitGTK 2.42+; simpler build, but excludes Ubuntu 22.04 and older macOS.
- **PostCSS nesting only**: covers nesting but not other modern syntax; Lightning CSS is a superset with Vite integration.
- **Polyfill `:has()`**: not feasible as a selector; it would require restructuring components.
- **Bundle fonts to normalise rendering across the floor**: rejected separately; system fallback is the contract.
