# Research: native CSS RTL vs. build-time RTL libraries

**Ticket:** [#123 — Research native CSS RTL mechanisms and existing RTL libraries](https://github.com/DylanAlmond/lockr/issues/123)
**Branch:** `research/css-rtl-mechanism` (throwaway; no production code)
**Date:** 2026-12-06
**Scope:** Tauri 2 + Vue 3 SFC (plain CSS, scoped), Vite 6, no Tailwind/CSS-in-JS.

---

## TL;DR — recommendation

**Use native CSS logical properties driven by a reactive `dir` attribute on `<html>`, plus a very small
explicit `[dir="rtl"]` layer for the handful of properties that have no logical form (transforms,
`box-shadow` offsets, the two logical corner radii, and the JS scroll handler). Do not add
`postcss-rtlcss`, `postcss-logical`, or the `rtlcss` CLI.**

The decisive facts:

1. This is 30 declarations of `margin/padding/border-left/right` + `text-align: left` (the ticket's
   count is exact — see [§6](#6-concrete-migration-plan)). That is a 30-line mechanical rewrite, not a
   migration that justifies a build plugin.
2. The codebase **already requires a newer engine than logical properties do**: it ships CSS nesting
   (`.window-button-container { .window-button { … } }` in `Titlebar.vue`, `&::-webkit-scrollbar` in
   `style.css`), which needs Chromium 112 / Safari 16.5. Logical properties need Chromium 89 / Safari 15
   / Safari 15.1 for logical corner radii. **No polyfill or downlevelling is needed on any Tauri target.**
3. `postcss-rtlcss` does **not support logical properties at all** — it silently leaves them alone. That
   makes the two conventions non-composable: any `margin-inline-*` written later would silently stop
   flipping. Adopting it also means committing to physical declarations forever *and* still binding
   `dir` at runtime, i.e. a build-time mechanism layered on a runtime one for no gain at 30
   declarations.
4. `rtlcss` (the engine under `postcss-rtlcss`) *does* rewrite `transform`, `box-shadow`,
   `border-radius`, `background-position` and gradients — including cases here that must **not** flip
   (`transform: translate(-50%, -50%)` centering, brand marks). Every one of those needs an
   `/*rtl:ignore*/` directive, which is more code than the four `[dir="rtl"]` overrides this plan needs.
5. The one genuinely broken thing today is **not** CSS: `LoginView.vue`'s wheel handler
   (`scrollLeft += deltaY`) is a **no-op in RTL**, because `scrollLeft` is `0` at the start edge and
   goes *negative* when you scroll toward the end. It must be negated under RTL. No CSS library fixes
   that.

---

## 1. What each mechanism is and what it emits

### 1.1 Native logical properties + `dir`

`dir="rtl"` on `<html>` sets the base direction; logical properties then resolve `inline-start`/`end`
against the inherited direction. Nothing is generated at build time — the same declaration serves both
directions.

```css
/* authored once */
.sidebar { border-inline-end: 1px solid var(--color-border); }
.panel   { inset-inline-end: 0; }
.row     { text-align: start; }
```

```css
/* shipped (unchanged) */
.sidebar { border-inline-end: 1px solid var(--color-border); }
```

Resolution happens in the engine at used-value time. `direction` follows `dir`; the W3C explicitly says
**do not set base direction with CSS** and **do use logical properties**:

> "Never use CSS to apply the base direction. But do use logical ('end' and 'start') on properties or
> values related to margins, padding, alignment, etc. […] Avoid HTML attributes with values of 'right'
> and 'left'."
> — [W3C i18n, *Structural markup and right-to-left text in HTML*](https://www.w3.org/International/questions/qa-html-dir)

### 1.2 `postcss-rtlcss` (current: 6.1.0, published 2026-11-28)

Repo moved to [`elchininet/postcss-rtlcss`](https://github.com/elchininet/postcss-rtlcss) (135 ★, last
push 2026-12-01, not archived). It is a PostCSS wrapper around `rtlcss@4.4.0`.

Default mode is `combined`, which emits **both** direction-prefixed copies plus a prefix-less base rule.
From the plugin's own README:

```css
/* input */
.test1, .test2 {
  background-color: #FFF;
  background-position: 10px 20px;
  border-radius: 0 2px 0 8px;
  padding-right: 20px;
  text-align: left;
  transform: translate(-50%, 50%);
  width: 100%;
}
```

```css
/* output (combined, default) */
.test1, .test2 { background-color: #FFF; background-position: 10px 20px; color: #666; width: 100%; }

[dir="ltr"] .test1, [dir="ltr"] .test2 {
  border-radius: 0 2px 0 8px;
  padding-right: 20px;
  text-align: left;
  transform: translate(-50%, 50%);
}

[dir="rtl"] .test1, [dir="rtl"] .test2 {
  border-radius: 2px 0 8px 0;
  padding-left: 20px;
  text-align: right;
  transform: translate(50%, 50%);
}
```

Two things to note in that output:

* It **still requires a `dir` attribute** — it does not remove the runtime plumbing, it only removes the
  need to author logical properties.
* It rewrites `transform: translate(-50%, 50%)`, `border-radius`, `background-position` and `box-shadow`
  offsets. That is the same machinery that will silently mirror things you wanted pinned.

**Logical properties are explicitly unsupported.** From the same README (`runOnExit` section):

> "`PostCSS RTLCSS` didn't apply any change because it was executed at the beginning and it doesn't
> support [CSS logical properties]."

It only handles them via the documented workaround: run `postcss-logical` (or `postcss-preset-env`)
*first*, then `postcss-rtlcss({ runOnExit: true })` so it can flip the physical output.

Config surface (README options table): `mode` (`combined`|`override`|`diff`), `source`
(`ltr`|`rtl`), `ltrPrefix`/`rtlPrefix`, `bothPrefix`, `safeBothPrefix`, `processUrls`, `processKeyFrames`,
`processRuleNames`, `useCalc`, `stringMap`, `aliases`, `processDeclarationPlugins`, `runOnExit`.
Escape hatch is comment directives: `/*rtl:ignore*/`, `/*rtl:begin:ignore*/`, `/*rtl:freeze*/`.

### 1.3 `postcss-logical` (current: 9.0.2, published 2026-10-02)

[`csstools/postcss-plugins/plugins/postcss-logical`](https://github.com/csstools/postcss-plugins/tree/main/plugins/postcss-logical).
Maintained (CSSDB "Baseline" badge). It is a **downlevel compiler, not a direction switcher**: you pick
one `inlineDirection` at build time and it emits physical CSS for that one direction.

```css
.element { block-size: 100px; padding-block: 10px 20px; margin-inline: auto; }

/* becomes (inlineDirection: 'left-to-right', default) */
.element {
  height: 100px;
  padding-top: 10px; padding-bottom: 20px;
  margin-left: auto; margin-right: auto;
}
```

Options are `blockDirection` / `inlineDirection` (one pair, globally) and `ignoreCustomProperties`.
There is **no `dir` variant output**. To support both directions you would need two builds or another
plugin on top. It is useful only if you must support an engine older than logical properties — which,
per [§2](#2-tauri-2-webview-support-matrix), we do not.

### 1.4 `rtlcss` CLI (current: 4.4.0, published 2026-11-26)

[`MohammadYounes/rtlcss`](https://github.com/MohammadYounes/rtlcss). The engine. As a CLI it produces a
**separate RTL stylesheet** you load on top of the LTR one (or run in-place for a single-direction
build). It has no concept of `[dir]` prefixing (that is what `postcss-rtlcss` adds), so runtime switching
means shipping two CSS bundles and swapping a `<link>`, or `diff` mode + a `[dir]` prefix you add
yourself. Same transform set and same blind spots as `postcss-rtlcss`.

`rtlcss`'s property processors (from `lib/plugin.js`) are, verbatim: `direction`, `left`, `right`,
4-value shorthand, `border radius`, `shadow`, `transform and perspective origin`, `transform`,
`translate`, `rotate`, `transition`, `background`/`object-position`/`-image` (incl. gradient direction
reversal), `keyword` (`float|clear|text-align|justify-content|place-items|…`), `cursor`. That list is why
it needs `rtl:ignore` in this codebase.

---

## 2. Tauri 2 WebView support matrix

Tauri 2 uses, per the official reference: **WebView2** (Chromium/Edge, self-updating) on Windows,
**WKWebView** on macOS (version pinned to the OS), **WebKitGTK** (`webkit2gtk-4.1`) on Linux.
Minimum dev platform per Tauri docs: **macOS Catalina 10.15+**, **Windows 7+**, Linux with
`webkit2gtk-4.1`.

| Feature | Needed by | Chromium (WebView2) | Safari/WKWebView | WebKitGTK equivalent | Verdict |
|---|---|---|---|---|---|
| `margin/padding/border-inline-*` | 27 of 30 decls | 69 (2-value), full 87 | 12.1 (2-value), full 14.1 | ≪ 2.36 | ✅ everywhere |
| `text-align: start/end` | 3 decls | 1 | 1 | any | ✅ |
| `inset-inline-*` | panel pinning | 87 | 14.1 | ≤ 2.36 | ⚠️ not macOS 10.15–11.2 (Safari 13.1–14.0) |
| `border-start-start/end-*-radius` | 1 pair | 89 | 15 | ≤ 2.36 | ⚠️ not macOS 10.15–11.5 |
| `scroll-margin-inline` | none yet | 69 | 15 | ≤ 2.36 | ✅ |
| `:dir()` selector | *not recommended* | **120** | **16.4** | 2.40+ | ❌ too new — use `[dir="rtl"]` |
| `scale: -1 1` (icon mirror) | icon flip | 104 | 14.1 | ≤ 2.36 | ✅ |
| CSS nesting (already shipped) | `Titlebar.vue`, `style.css` | **112** (partial) | **16.5** (partial) | ~2.38+ | ✅ *raises the floor above logical props* |
| `text-box-trim` (already shipped, degrades) | 5 components | 133 | 18.2 | — | ✅ *far above logical props* |

Sources: MDN BCD (`css/properties/*.json`, `css/selectors/{dir,nesting}.json`), Can I Use
`css-logical-props` (96.9 % global), Tauri [Webview Versions](https://v2.tauri.app/reference/webview-versions/)
and [Prerequisites](https://v2.tauri.app/start/prerequisites/).

**Consequence:** the app's *de facto* engine floor is already Chromium 112 / Safari 16.5 / WebKitGTK
≈ 2.38, because CSS nesting (`&`, nested class selectors) is not transpiled by Vite and would drop the
window-button and `.no-scrollbar` rules on older engines — a hard, visible breakage. Separately,
`text-box-trim` (Chromium 133 / Safari 18.2) is used unguarded in five components; it degrades to a
no-op, so it is a fidelity floor rather than a support floor. Every logical property in this plan is
available **below both**. The only theoretical gap is macOS 10.15/11 (Tauri's minimum, Safari
13.1–14.x) — but that OS already renders the titlebar buttons and scrollbar hiding incorrectly today.

> Note the deliberate exception: `:dir()` is *newer* than the existing floor (Chromium 120, Safari 16.4),
> so all RTL overrides in this plan use the `[dir="rtl"]` attribute selector.

---

## 3. How this interacts with Vue SFC scoped styles and Vite 6's PostCSS pipeline

The pipeline, verified against source:

1. `@vitejs/plugin-vue` `transformStyle()` calls `compiler.compileStyleAsync({ scoped, … })`
   ([`plugin-vue/src/style.ts`](https://github.com/vitejs/vite-plugin-vue/blob/main/packages/plugin-vue/src/style.ts)).
   It passes only `options.style` — **the project's PostCSS config is not applied here.**
2. `@vue/compiler-sfc` `doCompileStyle()` builds the plugin list as
   `[cssVars, …userPlugins, trim, scopedPlugin]` and runs PostCSS
   ([`packages/compiler-sfc/src/compileStyle.ts`](https://github.com/vuejs/core/blob/main/packages/compiler-sfc/src/compileStyle.ts)).
   So **scoped attribute selectors (`[data-v-xxxx]`) are added *before* project PostCSS plugins run.**
3. Vite's `cssPlugin.transform` then calls `compileCSS()`, which reads `postcssConfig.plugins` (from
   `css.postcss` or `postcss.config.*`) and runs `postcss(postcssPlugins).process(...)`
   ([`vite/packages/vite/src/node/plugins/css.ts@v6.0.3`](https://github.com/vitejs/vite/blob/v6.0.3/packages/vite/src/node/plugins/css.ts)).
4. The result is minified/bundled.

What that means for each option:

* **Native logical properties:** zero interaction. Selectors, scope IDs and specificity are untouched.
* **`postcss-rtlcss`:** it sees the *already-scoped* selector and emits
  `[dir="rtl"] .foo[data-v-abc]`, i.e. specificity (0,3,0) next to the original (0,2,0). The flip works,
  but the extra attribute makes RTL copies outrank later `:deep()` overrides and media-query blocks in
  ways that are easy to miss. It also roughly doubles the CSS that contains any directional
  declaration. `vite.config.ts` currently has no `css.postcss` block; adding an inline one would also
  **disable** `postcss.config.*` discovery (`css.postcss` docs), so pick one location deliberately.
* **`postcss-logical`:** rewrites scoped CSS into single-direction physical CSS. Since `dir` is reactive
  and can change at runtime, this is the wrong shape for the product.

There is no preprocessor (no Sass), no CSS modules and no PostCSS config in the repo today
(`vite.config.ts` is `plugins: [vue(), svgLoader()]` only). Adding an RTL plugin would be the *first*
PostCSS dependency in the project.

---

## 4. Gotchas catalogue (verified against this codebase)

| Property | Logical form? | Behaviour under `dir=rtl` | Call sites here |
|---|---|---|---|
| `margin/padding/border-left/right` | ✅ `*-inline-start/end` | flips automatically | 27 |
| `text-align: left/right` | ✅ `start`/`end` | flips automatically | 3 |
| `left`/`right` offsets | ✅ `inset-inline-*` | flips automatically | 6 |
| `border-radius` **shorthand** (4 values) | ❌ physical order TL/TR/BR/BL | **does not flip** | 21 sites, all *symmetric* pairs → harmless |
| `border-start-*-radius` etc. | ✅ (per-corner logical longhands) | flips | 1 pair (`AppLayout.vue:211–212`) |
| `box-shadow` x-offset | ❌ no logical form | **does not flip** — shadow stays on the wrong side | 1 (`AppLayout.vue:249`) |
| `transform: translateX()/translate()` | ❌ physical | **does not flip** — slide-over panel animates the wrong way; centering transforms are *already correct* and must not be "fixed" | 4 |
| `background-position` / `object-position` | ❌ | does not flip | 0 |
| `mask-image` / gradient direction | ❌ | does not flip; **no-op here because the 8 %/92 % gradient is horizontally symmetric** | 1 (verify only) |
| `scrollLeft` | ❌ physical, RTL is **negative** | JS must negate | 1 (`LoginView.vue`) |
| `scrollIntoView` / `scroll-snap` | ✅ logical (`inline: start/end`) | works; `nearest` is direction-agnostic | 1 (`scroll-snap-type: x proximity`) |
| Scrollbar side | ❌ | custom `::-webkit-scrollbar` moves to the **left** edge in RTL | global |
| Directional icons | — | must be mirrored manually | see §6.6 |

### 4.1 `scrollLeft` in RTL — the actual bug

> "if the element's `direction` is `rtl` and content grows to the left, then `scrollLeft` is `0` when the
> scrollbar is at its rightmost position (at the start of the scrolled content), and then increasingly
> negative as you scroll towards the end."
> — [MDN `Element.scrollLeft`](https://developer.mozilla.org/en-US/docs/Web/API/Element/scrollLeft)

`LoginView.vue:52` does `scrollContainer.value.scrollLeft += e.deltaY`. In RTL the value is already at its
maximum (`0`), so **adding a positive number clamps to 0: the wheel does nothing**. If the user has
scrolled via the scrollbar first, the same handler scrolls *backwards*. Two more defects in the same
handler:

* `@wheel.passive="handleWheel"` registers a **passive** listener, so `e.preventDefault()` is ignored
  and logs a console warning. (Vue's `.passive` modifier maps to `addEventListener(..., { passive: true })`.)
* `deltaMode` is ignored: WebKit/Gecko report `DOM_DELTA_LINE` for mouse wheels, so `deltaY` is a line
  count (1–3), not pixels — the list barely moves on Linux/macOS. `deltaX` from horizontal trackpads is
  dropped.

### 4.2 Centering transforms are direction-neutral — leave them alone

`AuthView.vue:62–63` is `left: 50%; transform: translate(-50%, -50%)`. This is correct in both
directions. If you "logicalise" only the `left` to `inset-inline-start: 50%`, the element ends up half a
width off-centre in RTL, because the `-50%` translate stays physical. Keep both physical, or convert
both. Recommended: keep as-is with a comment.

(For the record, `rtlcss` flips `left`→`right` *and* `translate(-50%)`→`translate(50%)`, so it happens to
keep this centred — but only if it owns both declarations. Any manual edit breaks that invariant.)

### 4.3 Border-radius

All 21 multi-value `border-radius` declarations in the repo are **symmetric pairs** —
`0.75rem 0.75rem 0 0` / `0 0 0.75rem 0.75rem` (top pair / bottom pair). Those are vertical-only and
direction-safe; no rewrite needed. The only direction-specific corners are `AppLayout.vue:211–212`
(`border-top-right-radius: 0; border-bottom-right-radius: 0`), which map to
`border-start-end-radius` / `border-end-end-radius`.

---

## 5. Comparison table

| | Native logical + `dir` | `postcss-rtlcss` | `postcss-logical` | `rtlcss` CLI |
|---|---|---|---|---|
| Runtime direction switch | ✅ free | ✅ via `[dir]` prefixes | ❌ build-time only | ❌ needs two bundles |
| Still needs `dir` binding | ✅ | ✅ | ✅ (but unused) | ✅ |
| Understands logical props | ✅ (it *is* the mechanism) | ❌ leaves them untouched | ✅ | ❌ |
| Output size | 1× | ~2× for directional rules | 1× (physical) | 1× + 1× RTL file |
| Specificity impact on scoped CSS | none | +1 attribute per RTL rule | none | none (but needs overrides) |
| Handles `transform`/`box-shadow`/gradients | manually (few overrides) | ✅ but over-eager → needs `rtl:ignore` | n/a | ✅ but over-eager |
| Handles JS (`scrollLeft`) | ❌ (must fix by hand) | ❌ | ❌ | ❌ |
| New build dependency | none | `postcss-rtlcss` + `rtlcss` | `postcss-logical` | `rtlcss` |
| Maintenance | browser vendors | active (6.1.0, Nov 2026) | active (9.0.2, Oct 2026) | active (4.4.0, Nov 2026) |
| Silent failure mode | none | logical prop left unflipped | wrong direction baked in | logical prop left unflipped |
| Fit for 30 declarations in 18 files | ✅ | overkill | wrong shape | overkill |

**Why not a hybrid** (logical properties + `postcss-rtlcss` for the stragglers): `postcss-rtlcss` would
emit `[dir="rtl"]` copies for *every* physical declaration it finds — including the `[dir="rtl"]`
overrides you wrote by hand, unless you further annotate them. Two mechanisms with a shared selector
namespace is a debugging tax with no payoff at this size.

---

## 6. Concrete migration plan

### 6.0 Direction plumbing (first, independently mergeable)

Create `src/composables/useDirection.ts`:

```ts
import { computed } from 'vue';

export type Direction = 'ltr' | 'rtl';
const RTL_LANGS = new Set(['ar', 'arc', 'dv', 'fa', 'he', 'khw', 'ks', 'ku', 'ps', 'sd', 'ur', 'yi']);

export function directionForLocale(locale: string): Direction {
  // BCP-47: use the primary subtag; script subtag overrides language (e.g. az-Arab)
  const [lang, script] = locale.toLowerCase().split('-');
  if (script === 'arab' || script === 'hebr' || script === 'thaa' || script === 'syrc' || script === 'nkoo' || script === 'adlm') {
    return 'rtl';
  }
  return RTL_LANGS.has(lang) ? 'rtl' : 'ltr';
}

/** Call once before app.mount() and again whenever the locale changes. */
export function applyDirection(locale: string) {
  const dir = directionForLocale(locale);
  const html = document.documentElement;
  html.setAttribute('dir', dir);
  html.setAttribute('lang', locale);
  return dir;
}

export function useDirection(locale: () => string) {
  return computed(() => directionForLocale(locale()));
}
```

`src/main.ts`:

```ts
import { createApp, watchEffect } from 'vue';
// …
import { applyDirection } from './composables/useDirection';

const app = createApp(App);

// Set before mount so the first paint is already correct (no LTR flash).
applyDirection(initialLocale());
watchEffect(() => applyDirection(currentLocale()));

app.use(router).mount('#app');
```

Rules:
* `dir` goes on `<html>`, **not** `#app` — only the root element flips the viewport's scroll origin and
  inherited bidi state.
* Set it before mount; a post-mount flip causes a visible reflow of every scroll container.
* Keep `lang` in sync — `dir` and `lang` are independent (W3C).
* Add `:dir` nowhere. Use `[dir="rtl"]` selectors (Chromium 120 / Safari 16.4 is too new — see §2).

Add a dev-only toggle so reviewers can flip without a locale pack:

```ts
// dev only
if (import.meta.env.DEV) {
  window.addEventListener('keydown', (e) => {
    if (e.key === 'F2') {
      const el = document.documentElement;
      el.setAttribute('dir', el.getAttribute('dir') === 'rtl' ? 'ltr' : 'rtl');
    }
  });
}
```

### 6.1 The 30 declarations (mechanical, no visual change in LTR)

| # | File:line | Current | Replace with |
|---|---|---|---|
| 1 | `layout/AppLayout.vue:182` | `border-left` | `border-inline-start` |
| 2 | `layout/AppLayout.vue:247` | `border-left` | `border-inline-start` |
| 3 | `layout/Sidebar.vue:228` | `border-right` | `border-inline-end` |
| 4 | `layout/Sidebar.vue:240` | `padding-right` | `padding-inline-end` |
| 5 | `layout/Sidebar.vue:372` | `margin-right` | `margin-inline-end` |
| 6 | `layout/Sidebar.vue:388` | `padding-right` | `padding-inline-end` |
| 7 | `layout/Sidebar.vue:401` | `margin-left: auto` | `margin-inline-start: auto` |
| 8 | `layout/Titlebar.vue:71` | `margin-left: 0.25rem` | **keep physical** (window-control cluster — see §6.3) |
| 9 | `panel/AccountDetails.vue:397` | `margin-right` | `margin-inline-end` |
| 10 | `panel/AccountDetails.vue:422` | `padding-right: 0rem` | `padding-inline-end: 0` |
| 11 | `panel/AccountEdit.vue:364` | `margin-right` | `margin-inline-end` |
| 12 | `panel/AccountEdit.vue:395` | `padding-right: 0rem` | `padding-inline-end: 0` |
| 13 | `panel/CardDetails.vue:450` | `padding-right: 0rem` | `padding-inline-end: 0` |
| 14 | `panel/CardEdit.vue:422` | `padding-right: 0rem` | `padding-inline-end: 0` |
| 15 | `panel/IdentityDetails.vue:353` | `padding-right: 0rem` | `padding-inline-end: 0` |
| 16 | `panel/IdentityEdit.vue:285` | `padding-right: 0rem` | `padding-inline-end: 0` |
| 17 | `panel/ItemList.vue:277` | `padding-left: 0.5rem` | `padding-inline-start: 0.5rem` |
| 18 | `panel/ItemList.vue:278` | `padding-right: 0.5rem` | `padding-inline-end: 0.5rem` (collapse 17+18 → `padding-inline: 0.5rem`) |
| 19 | `panel/ItemList.vue:286` | `padding-right: 0.5rem` | `padding-inline-end: 0.5rem` |
| 20 | `panel/ItemList.vue:334` | `padding-left: 0.5rem` | `padding-inline-start: 0.5rem` |
| 21 | `panel/NoteDetails.vue:346` | `padding-right: 0rem` | `padding-inline-end: 0` |
| 22 | `panel/NoteEdit.vue:274` | `padding-right: 0rem` | `padding-inline-end: 0` |
| 23 | `ui/NewAccountForm.vue:229` | `margin-right` | `margin-inline-end` |
| 24 | `ui/TagList.vue:130` | `margin-left` | `margin-inline-start` |
| 25 | `views/AuthView.vue:39` | `margin-right: auto` | `margin-inline-end: auto` |
| 26 | `views/SettingsView.vue:172` | `margin-left: auto` | `margin-inline-start: auto` |
| 27 | `views/SettingsView.vue:176` | `margin-right: auto` | `margin-inline-end: auto` |
| 28 | `ui/AlertModal.vue:90` | `text-align: left` | `text-align: start` |
| 29 | `ui/NewItemModal.vue:183` | `text-align: left` | `text-align: start` |
| 30 | `ui/Select.vue:265` | `text-align: left` | `text-align: start` |

Note on #26/#27: `.titlebar-heading { margin: auto 0; margin-left: auto }` and
`.back-button { margin-right: auto }` are both auto-margin spacers; mapping both to `inline-*` preserves
the LTR layout exactly (the heading is pushed to inline-end, the back button to inline-start).

### 6.2 Physical declarations *not* in the 30 (direction-sensitive, need explicit handling)

| File:line | Current | Action |
|---|---|---|
| `AppLayout.vue:239` | `inset: 0 0 0 auto` | `inset-block: 0; inset-inline-end: 0` (panel pinned to inline-end) |
| `AppLayout.vue:249` | `box-shadow: -8px 0 24px` | `box-shadow: calc(-8px * var(--dir)) 0 24px` |
| `AppLayout.vue:211–212` | `border-top-right-radius: 0; border-bottom-right-radius: 0` | `border-start-end-radius: 0; border-end-end-radius: 0` |
| `AppLayout.vue:198,203` | `left: 0; transform: translate(-100%, -100%)` | `inset-inline-start: -28px; transform: translateY(-100%)` (see §6.4) |
| `AppLayout.vue:251` | `transform: translateX(100%)` | `transform: translateX(calc(100% * var(--dir)))` |
| `AccountDetails.vue:368`, `CardDetails.vue:391`, `IdentityDetails.vue:306`, `NoteDetails.vue:295` | `right: -1rem` (badge) | `inset-inline-end: -1rem` |
| `ItemList.vue:416` | `right: -0.6rem` (badge) | `inset-inline-end: -0.6rem` |
| `AuthView.vue:62–63` | `left: 50%; translate(-50%, -50%)` | **no change** — direction-neutral centering |
| `Dropdown.vue:82` | JS `left: ${leftPos}px` | mirror the anchor edge (see §6.5) |

Add the sign token next to the colour tokens in `src/style.css`:

```css
:root { --dir: 1; }
[dir="rtl"] { --dir: -1; }
```

`calc(100% * var(--dir))` and `calc(-8px * var(--dir))` are valid and keep a single declaration.

### 6.3 The titlebar (must stay physically placed)

`Titlebar.vue` currently lays out `<slot />` then `.window-button-container` with
`justify-content: end`. Under `dir=rtl` the whole titlebar mirrors, which moves the window controls to the
**left** — wrong on Windows, where minimize/maximize/close stay top-right in every locale (macOS keeps
traffic lights top-left, which is also the LTR position, so "physical" is correct on both).

Recommended: take the control cluster out of the inline flow and pin it physically.

```vue
<nav v-bind="attrs" class="title-bar" data-tauri-drag-region>
  <div class="title-bar-content"><slot /></div>

  <div class="window-button-container" dir="ltr">…</div>
</nav>
```

```css
.title-bar {
  position: relative;
  padding-block: 0.75rem;
  padding-inline-start: 1rem;
  /* reserve space for the controls, which are always physically on the right */
  padding-right: calc(3 * 2.5rem + 0.25rem + 0.75rem);
}

.title-bar-content {
  display: flex;
  gap: 1.5rem;
  min-width: 0;
  height: 100%;
}

.window-button-container {
  position: absolute;
  top: 0.75rem;
  right: 0.5rem;     /* physical on purpose — see comment */
  height: calc(100% - 1.5rem);
  margin-left: 0;    /* was 0.25rem; absorbed by padding-right above */
}
```

`dir="ltr"` on the control cluster keeps the icon order (minimise, maximise, close) stable regardless of
UI language. Add a short comment explaining the physical pinning so a future "fix" doesn't logicalise it.

### 6.4 Panel toggle + slide-over

`AppLayout.vue` `.panel-toggle` currently uses `left: 0; transform: translate(-100%, -100%)` to sit
*outside* its panel on the panel's inline-start edge, with `-100%` Y offset. Replace with a fixed-size
logical offset — no direction branch needed:

```css
.panel-toggle {
  position: absolute;
  top: 50%;
  inset-inline-start: -28px;         /* width is 28px */
  transform: translateY(-100%);      /* preserves the existing vertical position */
  border-start-end-radius: 0;
  border-end-end-radius: 0;
}
```

⚠️ The existing `translate(-100%, -100%)` puts the tab's bottom edge on the 50 % line, i.e. it is **not**
vertically centred (`align-items: center` is dead code on an absolutely positioned box). The replacement
above preserves that exact position; if the intent was centring, use `translateY(-50%)` and note it as a
deliberate fix.

Slide-over panel (≤1140 px): `transform: translateX(100%)` must become
`translateX(calc(100% * var(--dir)))` so it slides off toward the inline-end. `.is-open` stays
`translateX(0)`.

### 6.5 Dropdown positioning (JS)

`Dropdown.vue:updatePosition()` measures with `getBoundingClientRect()` (physical) and aligns the menu's
**right** edge to the trigger's right edge, then clamps to the viewport. Physical `position: fixed; left`
is fine; only the anchor edge should mirror:

```ts
const rtl = getComputedStyle(document.documentElement).direction === 'rtl';
leftPos = rtl ? rect.left : rect.right - menuWidth;
```

Clamping against `viewportWidth` stays as-is (physical). Do not convert the inline style to
`inset-inline-start` — `getBoundingClientRect` is physical, so mixing the two would be wrong.

### 6.6 `LoginView.vue` wheel scroll + mask

```ts
function handleWheel(e: WheelEvent) {
  const el = scrollContainer.value;
  if (!el) return;

  // Mouse wheels report lines/pages on WebKit & Gecko; normalise to pixels.
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientWidth : 1;
  const delta = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * unit;
  if (delta === 0) return;

  e.preventDefault();

  // In RTL, scrollLeft is 0 at the inline-start edge and goes negative toward the end,
  // so "forward" is a negative delta.
  const sign = getComputedStyle(el).direction === 'rtl' ? -1 : 1;
  el.scrollBy({ left: delta * sign, behavior: 'auto' });
}
```

Template: `@wheel="handleWheel"` — **drop `.passive`**, otherwise `preventDefault()` is ignored.
(`behavior: 'auto'` respects the existing `scroll-behavior: smooth` on the wrapper.)

Mask: `mask-image: linear-gradient(to right, transparent 0%, black 8%, black 92%, transparent 100%)` is
**horizontally symmetric**, so `to right` and `to left` are visually identical. No change needed; leave a
comment so it is not "fixed" into an asymmetry later. The `-webkit-mask-image` duplicate is required for
WebKitGTK/WKWebView.

`scroll-snap-type: x proximity` and `scroll-snap-align: center` follow direction automatically. So does
`scrollIntoView()` (default `nearest`); prefer it over manual `scrollLeft` maths for "reveal the selected
user".

### 6.7 Directional icons

Only these are direction-bearing in the current UI:

| Icon | Site | Mirror? |
|---|---|---|
| `ArrowLeft` ("Back") | `AppLayout`, `AuthView`, `SettingsView` | ✅ must point inline-start |
| `ArrowRight` ("Forward") | `AppLayout` | ✅ |
| `ChevronLeft` / `ChevronRight` (panel toggle) | `AppLayout` | ✅ |
| `ChevronRight` on select/accordion | `Select`, `Sidebar` (`vaults-chevron`) | ❌ vertical `rotate(180deg)` only |
| `Plus`, `Search`, `X`, `Minus`, `Square`, `LockOpen`, `KeyRound`, `Vault` | — | ❌ |
| `logo.svg`, `logo-shield.svg` | `AuthView` | ❌ **never** (brand marks) |

Apple's HIG is explicit and matches the general convention:

> "An interface icon that depicts an object moving forward or backward needs to flip in the RTL context
> […] Displaying a flipped logo confuses people and can have legal repercussions. Always display a logo
> in its original form […] People expect universal symbols and marks like the checkmark to have a
> consistent appearance, so avoid flipping them […] it's best to avoid flipping an icon that represents a
> familiar item. For example, clocks work the same everywhere."
> — [Apple HIG, *Right to left*](https://developer.apple.com/design/human-interface-guidelines/right-to-left)

Also: "if you provide a control that means 'to the right', it must always point right, regardless of the
current context."

Implementation — use the **`scale` property, not `transform`**, so it composes with existing
`transform: rotate(180deg)` rules (`Select.vue:287`, `Sidebar.vue:376`) instead of clobbering them:

```css
/* src/style.css */
[dir="rtl"] .rtl-mirror { scale: -1 1; }
```

Then add `class="rtl-mirror"` at the six call sites above (or a `mirror` prop on `Button.vue` that emits
the class). `scale` is Chromium 104 / Safari 14.1 / Firefox 72 — below the existing floor.

### 6.8 Text direction for user content (separate from layout)

Vault item labels, notes, usernames and tag names are **data**, not UI chrome. In an RTL UI a Latin
username must still read LTR:

* `<input dir="auto">` on `Input.vue` and `Select.vue`'s trigger (W3C recommends `dir="auto"` on forms).
* Wrap rendered item names in `<bdi>` (or `dir="auto"`) in `ItemList.vue`, `Panel`, `Sidebar`.
* Number fields, card numbers, passwords: keep LTR — `dir="ltr"` explicitly on card-number/password
  inputs so digit groups don't reorder.

### 6.9 Suggested commit sequence

1. `feat(i18n): add direction composable and bind dir to <html>` — plumbing only, no visual change.
2. `refactor(css): replace 29 physical direction declarations with logical properties` — table §6.1,
   rows 1–30 minus #8.
3. `fix(css): handle direction-sensitive transforms, shadows and radii` — §6.2, §6.3, §6.4.
4. `fix(login): make horizontal wheel scrolling direction-aware` — §6.6.
5. `feat(ui): mirror directional icons` — §6.7.
6. `fix(forms): bidi-isolate user-supplied text` — §6.8.

Each step is independently shippable and reviewable; steps 2–4 are the ones that need a visual diff in
both directions.

### 6.10 Verification

There is no test harness for layout in this repo. A manual matrix is the realistic gate:

| Check | LTR | RTL |
|---|---|---|
| Sidebar on inline-start; 1 px border on the content side | ☐ | ☐ |
| Titlebar controls stay top-right, icon order unchanged | ☐ | ☐ |
| Back/forward + panel chevrons point the correct way | ☐ | ☐ |
| Detail-panel slide-over enters/exits from the inline-end | ☐ | ☐ |
| Panel toggle tab sits outside the panel on the inline-start | ☐ | ☐ |
| Badge (`right: -1rem`) on the inline-end corner | ☐ | ☐ |
| Wheel over the user list moves forward, both directions | ☐ | ☐ |
| Scrollbars on the left in RTL; `.thin-scrollbar` still styled | ☐ | ☐ |
| Latin usernames/notes render LTR inside the RTL UI | ☐ | ☐ |
| Dropdown opens under its trigger and inside the viewport | ☐ | ☐ |
| No horizontal scrollbar appears on any view | ☐ | ☐ |

Run on Windows (WebView2), macOS (WKWebView) and one WebKitGTK distro.

---

## 7. Risks and open questions

1. **macOS floor.** Tauri 2 supports macOS 10.15. Safari 13.1 there has neither `inset-inline-*`
   (14.1) nor logical corner radii (15). Mitigation: the app already needs Safari 16.5 for CSS nesting,
   and `text-box-trim` (used in five components) needs Safari 18.2. **Recommendation: declare a real
   floor** (`bundle.macOS.minimumSystemVersion: "13.3"` or similar) rather than pretending 10.15 works.
   The alternative — keeping `left`/`right` fallbacks before each logical declaration — buys nothing on a
   target that is already broken.
2. **`:dir()` vs `[dir="rtl"]`.** `:dir()` is Chromium 120 / Safari 16.4. Do not use it even though it is
   more correct for nested direction overrides; we have no nested overrides.
3. **Scrollbar side flip.** In RTL, WebKit/Chromium put the vertical scrollbar on the left. The custom
   `.thin-scrollbar` and `.no-scrollbar` rules still apply, but the visual change is noticeable in the
   settings page and item lists. W3C's normative preference is that scrollbar position is browser chrome
   and should not be affected — reality differs. Decide whether to accept it (recommended) or pin
   scroll containers to `direction: ltr` with `direction: rtl` on children (not recommended: breaks
   scroll-snap and the wheel handler's assumptions).
4. **RTL locale input for the whole app is out of scope here.** There is no i18n layer at all today
   (`main.ts` has no locale source; every string is hard-coded English). `dir` needs *some* locale signal.
   Open question: is direction derived from the OS locale (`navigator.language`, which in Tauri reflects
   the webview locale), a future in-app language setting, or both? This report assumes a
   `currentLocale()` accessor exists; #123 is blocked on that decision, not on CSS.
5. **`--dir` custom property inside `calc()` in `box-shadow`/`translateX`.** Valid, but relies on the
   custom property being defined on `:root` *and* `[dir="rtl"]` with equal-or-higher specificity. Put
   both in `style.css` next to the colour tokens. If the `dir` attribute lands on `#app` instead of
   `<html>`, the `[dir="rtl"] { --dir: -1 }` rule still matches (it is a plain attribute selector), but
   viewport-level flips (scroll origin, scrollbar side) will not happen.
6. **`text-box-trim` / `corner-shape` already in the codebase.** These are far newer than anything in this
   plan and degrade to no-ops. They are not blockers, but they reinforce that a hard minimum engine floor
   should be documented.
7. **Wheel handler is on a flex container with `overflow-y: hidden`.** After removing `.passive`, verify
   that wheel events over the *form* branch (`v-if="hasUser"`) are unaffected — the handler is only bound
   on the `v-else` branch, so it is.
8. **`@lucide/vue` has no RTL variant metadata.** Unlike SF Symbols, Lucide does not ship mirrored
   glyphs or a `mirrored` flag (checked `lucide-icons/lucide` docs tree: no RTL guide page exists), so
   the `.rtl-mirror` class list is hand-maintained. Add a comment in `Button.vue` so new directional
   icons get the class.
9. **Not investigated:** number/currency/date formatting (`Intl`), Arabic/Hebrew font stacks, and
   truncation/ellipsis behaviour under bidi. These belong to the localisation ticket, not this one.

---

## 8. Sources (primary)

**Specs / standards**
- W3C i18n, *Structural markup and right-to-left text in HTML* — https://www.w3.org/International/questions/qa-html-dir
- W3C i18n, *Inline markup and bidirectional text in HTML* — https://www.w3.org/International/articles/inline-bidi-markup/
- CSSOM View Module (`scrollLeft` origin, `scrollIntoView` algorithm) — https://drafts.csswg.org/cssom-view/
- CSS Logical Properties and Values Level 1 — https://www.w3.org/TR/css-logical-1/

**MDN / compatibility data**
- `Element.scrollLeft` (RTL negative semantics) — https://developer.mozilla.org/en-US/docs/Web/API/Element/scrollLeft
- `Element.scrollIntoView` — https://developer.mozilla.org/en-US/docs/Web/API/Element/scrollIntoView
- MDN BCD: `css/properties/{border-start-start-radius,margin-inline-start,inset-inline-start,overflow-inline,scale,translate}.json`,
  `css/selectors/{dir,nesting}.json` — https://github.com/mdn/browser-compat-data
- Can I Use `css-logical-props` (96.9 % global) — https://caniuse.com/css-logical-props

**Tauri 2**
- Webview Versions (WebView2 / WKWebView / WebKitGTK version map) — https://v2.tauri.app/reference/webview-versions/
- Prerequisites (macOS 10.15+, Windows 7+, `webkit2gtk-4.1`) — https://v2.tauri.app/start/prerequisites/

**Build pipeline**
- `@vitejs/plugin-vue` `src/style.ts` — https://github.com/vitejs/vite-plugin-vue/blob/main/packages/plugin-vue/src/style.ts
- `@vue/compiler-sfc` `src/compileStyle.ts` (plugin order: cssVars → user → trim → scoped) — https://github.com/vuejs/core/blob/main/packages/compiler-sfc/src/compileStyle.ts
- Vite 6.0.3 `src/node/plugins/css.ts` (`compileCSS`, `postcssPlugins`) — https://github.com/vitejs/vite/blob/v6.0.3/packages/vite/src/node/plugins/css.ts
- Vite `css.postcss` docs (inline config disables `postcss.config.*` discovery) — https://vite.dev/config/shared-options#css-postcss

**Plugins**
- `postcss-rtlcss` README (modes, emitted CSS, `runOnExit`, "doesn't support logical properties") — https://github.com/elchininet/postcss-rtlcss ; npm 6.1.0 (2026-11-28)
- `rtlcss` `lib/plugin.js` (exact property processors) — https://github.com/MohammadYounes/rtlcss/blob/master/lib/plugin.js ; npm 4.4.0 (2026-11-26)
- `postcss-logical` README (`inlineDirection`, logical→physical only) — https://github.com/csstools/postcss-plugins/tree/main/plugins/postcss-logical ; npm 9.0.2 (2026-10-02)

**Design guidance (icon mirroring)**
- Apple HIG, *Right to left* — https://developer.apple.com/design/human-interface-guidelines/right-to-left

**In-repo evidence**
- `src/components/layout/Titlebar.vue:71`, `src/components/layout/AppLayout.vue:198–256`,
  `src/components/layout/Sidebar.vue:228–401`, `src/components/views/LoginView.vue:44–56,167–176`,
  `src/components/views/AuthView.vue:62–63`, `src/components/ui/Dropdown.vue:55–88`,
  `src/style.css:22–90`, `vite.config.ts`, `src-tauri/tauri.conf.json`.
