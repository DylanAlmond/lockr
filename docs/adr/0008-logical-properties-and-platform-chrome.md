# ADR-0008: Logical properties with platform-owned chrome

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** DylanAlmond

## Context

Lockr must support RTL from the start, not as a retrofit. The renderer has about 30 physical direction declarations, a custom titlebar with hand-drawn window controls, a sidebar and a slide-over detail panel, directional icons, and user content that mixes Arabic, Latin, digits and secrets. Tauri's WebViews are WebView2, WKWebView and WebKitGTK, and `:dir()` is outside the declared support floor.

The RTL research compared native logical properties, `postcss-rtlcss`, `postcss-logical` and `rtlcss`. `postcss-rtlcss` does not understand logical properties (so future logical declarations silently stop flipping), `postcss-logical` bakes one direction at build time, and `rtlcss` is over-eager (it flips centring transforms, gradients and radii) and needs ignore directives.

Window controls are a separate issue: on Windows they belong at the physical top-right, on macOS at the physical top-left, and that does not change with language. The current titlebar lives inside the main wrapper, so when the sidebar moves right in RTL the controls no longer sit at the window edge.

## Decision

- Use **native logical properties** for directionality, driven by a reactive `dir` on `<html>`.
- Keep a small explicit `[dir="rtl"]` layer only for properties with no logical form: transforms, shadows, gradients, fixed chrome, icon mirroring.
- Use `[dir="rtl"]`, not `:dir()`.
- Window controls are **platform chrome, not direction-owned**: macOS physical top-left, Windows/Linux physical top-right; the cluster is an LTR island so button order is stable. Reserve space on the platform side; the macOS left cluster is a merged prerequisite on the `i18n/implementation` integration branch and lands on `main` with integration PR #174.
- Apply a bidi policy: `dir="auto"` for human text, `dir="ltr"` for secrets and machine-readable identifiers, and `<bdi>`/isolates for values interpolated into sentences.
- Mirror only directional icons (`ArrowLeft/Right`, `ChevronLeft/Right`, `LogOut`) using the individual `scale` property, so existing `transform` rotations survive.
- Use per-script system font fallback after Cal Sans; no bundled fonts.
- QA is a manual `ar` + `en-XA` visual pass plus jsdom invariants; the native WebdriverIO E2E suite exercises the real webviews but does not assert layout or direction. Automated browser visual regression is deferred to [#136](https://github.com/DylanAlmond/lockr/issues/136), which extends that runner with `@wdio/visual-service` rather than adding a second harness ([ADR-0003](0003-native-e2e-harness.md)).

## Consequences

- About 30 declarations are rewritten mechanically; future directionality is hard to get wrong.
- The explicit `[dir="rtl"]` layer is small and reviewable.
- The titlebar needs platform-specific reservation; a macOS left-cluster implementation must land before the RTL PR.
- `:dir()` cannot be used at the current floor.
- Bidi correctness becomes a product rule, not an afterthought: secrets never reorder, Arabic names read naturally.
- Arabic line-height and clipping need a visual pass; no `letter-spacing` or `text-transform` exists to break joining.
- Automated visual regression is absent until the deferred #136 work, which extends the existing native WebdriverIO harness with `@wdio/visual-service`.

## Alternatives considered

- **`postcss-rtlcss` / `rtlcss`**: generate direction styles automatically, but logical properties stop flipping or the plugin over-flips unrelated values.
- **Mirror the whole shell including window controls**: violates platform conventions.
- **Keep the sidebar physically left in RTL**: cheaper but not a real RTL layout.
- **`dir="auto"` everywhere**: lets passwords and card numbers reorder.
- **Bundle an Arabic font**: consistent rendering, several megabytes and subsetting work.
