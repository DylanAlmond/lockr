# i18n release QA checklist

- **Prepared:** 2026-12-17 (ticket [#173](https://github.com/DylanAlmond/lockr/issues/173), map [#122](https://github.com/DylanAlmond/lockr/issues/122))
- **Scope:** Arabic (`ar`) RTL and `en-XA` pseudo-locale visual QA, oldest-platform manual pass,
  and the automated evidence recorded for the i18n implementation.
- **Related:** [implementation plan](plan.md), [translation guide](README.md),
  [translation glossary](translation-glossary.md),
  [native E2E and visual regression](../native-e2e.md#visual-regression),
  [platform support](../platform-support.md), [ADRs 0004-0009](../adr/).

## Status summary

| Area | Status | Notes |
| --- | --- | --- |
| Automated guards, catalogues, build, tests, search budget | **Verified 2026-12-17** | Exact commands and results in section 1 |
| Automated native visual regression (`en-GB`, `ar`, long strings) | **Verified 2026-12-17** | Native WebdriverIO visual matrix at 1440x980 and 940x600; 86 committed baselines per OS under `e2e/visual/baselines/`. Strict comparison passed in the `e2e` CI workflow on macOS, Ubuntu and Windows at commit `ea1f808`, and locally on Windows; a deliberately broken RTL direction rule produced 12 `ar` narrow diffs and failed the suite. See [native E2E](../native-e2e.md#visual-regression). This is webview capture regression, not the manual OS-window checklist below |
| Arabic (`ar`) RTL visual checklist and screenshots | **Deferred (not claimed)** | Structure covered by jsdom invariants and `yarn rtl:check`; screenshots have not been captured. Ticket #173 closed by dev acceptance with Windows as current focus; macOS/Linux manual checks are non-blocking |
| `en-XA` pseudo-locale visual checklist and screenshots | **Deferred (not claimed)** | Pseudo-locale generation and expansion are verified automatically; visual expansion pass has not been run. `en-XA` is dev-only and not in the production-build native visual matrix |
| Oldest platforms: macOS 14, Windows 10 22H2, Ubuntu 22.04 | **Deferred (not claimed)** | No macOS or Ubuntu host and no native visual capture in the QA environment; nothing is claimed as passed. Manual platform passes are deferred/non-blocking for this effort |
| Beta-to-reviewed translation review | **Not required for beta launch** | `de`, `es`, `ar` remain `beta`; human review remains the promotion path per [README.md](README.md) |
| Branch status | **PR #174 ready for review; CI green** | All implementation slices #159-#173 are merged into `i18n/implementation`; nothing is claimed as merged to `main` until integration PR #174 lands |

> **Closure note (2026-12-17):** Ticket #173 was closed by driving-dev acceptance with Windows
> as the current development focus. The deferred manual checklist rows and sign-off table below
> remain unclaimed for future release QA; closing #173 does not assert that those macOS/Linux
> or screenshot passes were run.

This checklist does **not** claim screenshots or visual/platform passes that were not performed.
The automated environment was a Windows development shell without macOS/Ubuntu hosts or native
visual capture. Record manual results and screenshot paths in sections 2-5 before signing off the
release.

## 1. Automated verification evidence (2026-12-17)

Environment: Windows development shell, Node 24.19.0, Yarn 4.18.1, Rust stable. Commands re-run on
the `i18n/implementation` integration branch after review fixes, the docked `ErrorBanner` update
and native E2E alignment.

| Command | Result | Evidence |
| --- | --- | --- |
| `yarn lint` | **pass** (exit 0) | All `formatjs/*` rules in `eslint.config.js` are at `error` (only `blocklist-elements` is `off`); `tests/i18n/final-qa.test.ts` asserts the severity. No source violations. |
| `yarn i18n:check` | **pass** (exit 0) | `formatjs extract` produced no diff in `src/i18n/locales/en-GB.json`; `formatjs verify --source-locale en-GB --extra-keys --structural-equality` passed; `scripts/i18n-check.mjs` passed. All four launch catalogues (`en-GB`, `de`, `es`, `ar`) have 262 messages with identical keys (the 11 duplicated identical-copy keys were consolidated). 41 `ErrorCode` values are covered by `error.<code>` descriptors and English catalogue entries; `ERROR_MESSAGES` keys and formatter checks pass; plural categories, placeholder/tag parity, registry/file agreement, critical keys and extra-key checks pass. |
| `yarn i18n:copy` | **pass** (exit 0) | `i18n-copy-audit: ok (76 file(s), 40 SFC template(s) checked; 17 documented exempt file(s))`. The audit now detects letters in any Unicode script (`\p{L}`), so non-Latin hardcoded template text and attributes are caught; fixture tests cover Arabic, Hebrew and CJK. No hardcoded user-facing template text, text attributes, template-expression copy or prose-like script literals; no `String(e)` stringification remains. Exempt sources: `src/seed.ts`, `src/support-gate.ts`, `src/i18n/messages/**` and `src/i18n/errors.ts`. |
| `yarn i18n:pseudo` | **pass** | Wrote 262 pseudo messages to the gitignored dev-only `src/i18n/locales/en-XA.json`. |
| `yarn rtl:check` | **pass** (exit 0) | `rtl-check: ok (41 file(s), 2186 declaration(s), 17 approved physical-only case(s))`. No `:dir()`, no physical direction declarations outside the allowlist. Icon mirroring test (`tests/i18n/icon-mirroring.test.ts`) confirms `.dir-icon` only on the five allowlisted icons and no `scaleX` mirroring. |
| `yarn build` | **pass** (exit 0) | `vue-tsc --noEmit` and Vite production build succeeded. |
| `yarn test` | **pass** | 42 test files, 295 tests passed (vitest + `@vue/test-utils` + jsdom). |
| `yarn test:e2e` (CI + local) | **pass** | GitHub Actions native E2E workflow green on macOS, Ubuntu and Windows for the six journey specs after aligning selectors/text with localized labels and bidi isolates; the four previously failing specs were re-run locally on Windows and passed (17 tests total). The seventh spec (`visual-regression.spec.ts`) is covered by the row below. |
| `yarn test:e2e --spec e2e/specs/visual-regression.spec.ts` (CI + local) | **pass** | Strict comparison against the committed per-OS baselines passed on macOS, Ubuntu and Windows in GitHub Actions run `50123657433` at commit `ea1f808` (7 native specs total), and locally on Windows. Baselines were captured on each hosted OS and committed under `e2e/visual/baselines/{windows,macos,linux}` (86 snapshots per OS: `en-GB` + `ar` × 2 viewports). A deliberately broken `[dir="rtl"]` open slide-over transform produced 12 `ar` narrow diffs and failed the spec; the mutation was reverted. Runtime shell/slide-over geometry assertions also enforce the direction rules independently of the pixel baselines. |
| `yarn test:compliance` | **pass** (exit 0) | 40 active static checks passed after `yarn build`, including `static:source-i18n-copy` and the support-floor checks. |
| `yarn test:e2e:typecheck` | **pass** (exit 0) | Native harness and specs type-checked. |
| `cargo test --manifest-path src-tauri/Cargo.toml` | **pass** | 182 tests passed (153 library tests + 29 integration compliance tests), 0 failed. Includes every error mapping/serialisation test, all search fold vectors, tag/multi-vault/filter/no-secrets tests and the debug-scaled performance smoke. |
| Workflow YAML parse (`node` `yaml` and Python `yaml.safe_load`) | **pass** | `.github/workflows/compliance.yml` parses cleanly with 21 verify steps, including the added Yarn and Cargo cache steps while preserving every existing step. |
| `cargo test --manifest-path src-tauri/Cargo.toml --release test_search_stays_within_performance_budget -- --nocapture` | **pass** | 1 passed, 152 filtered out, finished in 0.14s. Asserts the documented release budgets: <10 ms for 1,000 typical items and <50 ms for 10,000 items with 100,000-character long notes (ASCII and multilingual). |
| `node scripts/dco-check.mjs --base main --head HEAD` | **pass** (`dco-check: ok`) | Every commit in `main..HEAD` carries a `Signed-off-by:` trailer; subsequent commits use `git commit -s` (`Signed-off-by: Dylan Almond <dylan@dylanalmond.net>`). |

CI coverage in `.github/workflows/compliance.yml`: `yarn lint` (i18n rules at `error`),
`yarn i18n:check` (extraction drift, catalogue/registry/critical-key/error coverage),
`yarn rtl:check`, DCO trailer check on pull requests, `yarn build`, `yarn i18n:pseudo`, SBOM,
`yarn test:compliance`, `yarn test`, `yarn audit:rust` and
`cargo test --manifest-path src-tauri/Cargo.toml`.

### Automated coverage mapped to the plan matrix

- **Copy and lint:** `yarn lint`; `yarn i18n:copy`; `tests/i18n/final-qa.test.ts`;
  `static:source-i18n-copy`; existing surface-migration tests (`auth-surfaces`,
  `settings-surface`, `shell-migration`, `panel-details-migration`, `forms-edge`,
  `shared-primitives`).
- **Catalogue:** `yarn i18n:check`; `tests/i18n/scripts.test.ts`;
  `tests/i18n/launch-catalogues.test.ts` (262 keys per launch locale, Arabic six plural
  categories, complete beta catalogues, copyright symbol in every catalogue).
- **Locale/formatting:** `tests/i18n/runtime.test.ts`, `locale.test.ts` (draft entries ignored by
  detection, storage, `setLocale` and the catalogue loader; source/reviewed/beta remain
  selectable), `format.test.ts`, `component-formatting.test.ts`, `switcher.test.ts`,
  `errors.test.ts`.
- **RTL/bidi/icons/dropdown/wheel:** `tests/i18n/rtl-shell.test.ts`, `bidi-surfaces.test.ts`,
  `bidi-values.test.ts`, `icon-mirroring.test.ts`, `dropdown.test.ts`, `login-wheel.test.ts`,
  `rtl-check.test.ts`.
- **Search:** `src-tauri/src/search.rs` unit tests and `vault_manager.rs` search tests
  (fold vectors, tags, filters, secrets excluded, multi-vault, performance budget).
- **Support floor:** `tests/compliance/support-floor*.test.ts`, `static:support-floor-*`,
  and the built-CSS checks run by `yarn test:compliance` after `yarn build`.
- **Native visual regression:** `yarn test:e2e --spec e2e/specs/visual-regression.spec.ts` drives
  the real debug binary in the `e2e` workflow on Windows, macOS and Linux. It captures `en-GB` and
  `ar` at 1440x980 and 940x600 across auth, shell, details, forms, settings, About, modals,
  slide-over/panel states and long-string fixtures, comparing per-OS committed baselines under
  `e2e/visual/baselines/`. `en-XA` stays dev-only and out of this native production-bundle matrix;
  the manual checklists in sections 2-5 remain separate release sign-off steps.

## 2. Manual Arabic (`ar`) RTL visual checklist

Run on a release/dev build with the Arabic Beta locale selected from both the auth screen and
Settings. Capture real screenshots of the native window (including platform chrome) for each
ticked surface; record them in section 5. Do not tick an item without a real run.

### Shell, layout and chrome

- [ ] Auth screen: language switcher shows autonyms and translated **Beta** labels; layout flips
      correctly; Latin username/password inputs keep `dir="ltr"`; Arabic profile names read
      naturally with `dir="auto"`.
- [ ] Login user picker: mask gradient reverses to the inline-start edge; vertical wheel scrolls
      the picker horizontally and clamps at both RTL start/end; profile order and scroll position
      are understandable.
- [ ] App shell: sidebar and detail panel flip sides in RTL; borders, radii, paddings and margins
      are logical; titlebar content follows direction.
- [ ] Window controls: platform-owned placement does not move with language (macOS physical
      top-left, Windows/Linux physical top-right); the control cluster stays an LTR island
      (minimise/maximise/close order); header/sidebar reserves the platform-side strip and content
      does not sit under or clip the controls.
- [ ] Detail slide-over/panel: logical anchor, mirrored open/closed transform, mirrored shadow,
      no content clipped or pushed off-screen.
- [ ] Centred and empty states remain centred; no horizontal page overflow at normal and narrow
      window widths.

### Controls, icons and bidi

- [ ] Mirrored icons are limited to `ArrowLeft`, `ArrowRight`, `ChevronLeft`, `ChevronRight` and
      `LogOut`; Search, Plus, Minus, X, ChevronDown, EllipsisVertical, Eye/EyeOff, Copy, Check,
      Pencil, Star, Clock, KeyRound, Settings, LockOpen, CreditCard, FileText, IdCard, Image, Tag
      and brand/logo assets do not mirror. Mirroring uses individual `scale`, not `scaleX`.
- [ ] Dropdowns/selects opened from both inline-start and inline-end triggers anchor and clamp to
      the correct inline edges; menu text starts at the inline-start edge; keyboard navigation
      works (Arrow keys, Home/End, Tab, Escape).
- [ ] Password, card number, security code, PIN, expiry, email and username stay LTR whether
      masked or revealed; copying and revealing never reverse or reorder digits/characters.
- [ ] Names, note titles/bodies, tags, identity names/addresses, vault names, user names, search
      input and list labels/subtitles use natural bidi ordering.
- [ ] Interpolated values in sentences (delete item title, copy field aria-label, "ending in ..."
      card subtitle, "Toggle ... visibility") keep their value isolated and not visually reordered.
- [ ] Modals: new-item, move-item, delete confirm, delete account, vault modal, about modal and
      alert modal open with correct placement, focus trap, Escape/backdrop dismissal and readable
      RTL labels; confirmation input is `dir="auto"`.
- [ ] Form values, placeholders, labels and action buttons wrap and align correctly in create/edit
      forms; Cancel/Save/Delete remain visually distinguishable.

### Typography, copy and accessibility

- [ ] Arabic renders through the per-script system fallback stacks with no bundled fonts; no
      glyph fallback boxes; diacritics and joining forms are not clipped; line-height holds in
      headings, labels, buttons, tags, modals and error text.
- [ ] No `letter-spacing` or `text-transform` breaks Arabic joining; uppercase-only styling is not
      applied to Arabic copy.
- [ ] Long Arabic and mixed Arabic/Latin strings do not clip or overlap in the sidebar, list rows,
      detail fields, dropdown menus, buttons, modal bodies and error banner; scroll areas remain
      usable.
- [ ] Dates, timestamps and month group headers render in Arabic formatting; search results and
      empty states are localised; switching back to English/Deutsch/Español updates the whole UI
      live without reload.
- [ ] Error banner and inline errors use translated `error.<code>` copy, re-render on live locale
      switch and expose the translated dismiss label; login lockout countdown uses Arabic plural
      categories correctly.
- [ ] Accessible names and text alternatives (`aria-label`, `alt`, `placeholder`, `title`) are
      translated; keyboard focus order is logical in RTL and visible focus rings are not clipped.

### Arabic issue log

| # | Surface | Issue observed | Fix / issue link | Retest result |
| --- | --- | --- | --- | --- |
| — | Pending manual pass | | | |

## 3. Manual `en-XA` pseudo-locale visual checklist

`en-XA.json` is generated by `yarn i18n:pseudo` / `yarn dev` and is dev-only; it is not selectable
in production builds. Select `en-XA` on the auth screen or in Settings. The automated native
visual matrix covers `en-GB` and `ar` only, using explicit long-string fixtures for expansion
coverage; this dev-only pseudo-locale pass remains manual.

- [ ] Every visible string shows pseudo-expanded text (for example `[!! ... !!]` or expanded
      forms); no raw message IDs and no untranslated English UI copy remain.
- [ ] Placeholders, rich-text tags and plural branches still render correctly after pseudo
      expansion; no ICU syntax or tag names leak into the UI.
- [ ] Expanded copy wraps or truncates gracefully without clipping or overlap in: sidebar/nav,
      item list rows and subtitles, detail field labels and values, dropdown menus, buttons,
      modal titles/bodies/actions, form labels/placeholders, empty states, error banner and login
      lockout countdown.
- [ ] Expanded copy does not break layout at normal and narrow window widths; scrollable regions
      still scroll; focus rings and interactive hit areas remain usable.
- [ ] Accessible labels and text alternatives are pseudo-expanded too (`aria-label`, `alt`,
      `placeholder`, `title`), and dialogs/menus remain operable by keyboard and screen reader.
- [ ] Combined checks with Arabic: switching between `ar` and `en-XA` live keeps `lang`/`dir`,
      dates, validation errors and modals consistent.

### `en-XA` issue log

| # | Surface | Issue observed | Fix / issue link | Retest result |
| --- | --- | --- | --- | --- |
| — | Pending manual pass | | | |

## 4. Manual oldest-platform release checklist

Run this against release builds on each oldest supported target before shipping. Record the OS
build and webview version with each platform result; the shared platform notes and support
floor are in [docs/platform-support.md](../platform-support.md). Use the Arabic locale for the
RTL checks and both Arabic and `en-XA` where available (dev/pseudo build for `en-XA`).

| Platform | Target | Webview | OS build / webview version recorded | Status |
| --- | --- | --- | --- | --- |
| macOS | 14 Sonoma (minimum `14.0` enforced by bundle config) | WKWebView | _pending_ | **Pending manual release check** |
| Windows | 10 22H2+ (WebView2 Evergreen) | WebView2 | _pending_ | **Pending manual release check** |
| Linux | Ubuntu 22.04 with WebKitGTK security-updated (2.36+, 2.46 in practice) | WebKitGTK 4.1 | _pending_ | **Pending manual release check** |

For **each** platform, tick only after performing the step on that platform and capturing evidence:

- [ ] **Launch and gate:** app opens from the release build; on Linux confirm the native webview
      has `:has()` support and is not blocked by the capability gate; optionally simulate
      `CSS.supports` returning false to confirm the static English unsupported screen appears
      without mounting the app or touching profile/vault data.
- [ ] **Login and unlock:** sign in with an existing profile, unlock a vault, and confirm the
      profile and vault data load normally; wrong-password and lockout states show localised
      structured errors.
- [ ] **Registration and persistence:** register a new profile, create a vault and an item, then
      restart and unlock it again.
- [ ] **Dates:** confirm item timestamps, detail timestamps and month grouping render correctly
      in the selected locale.
- [ ] **Arabic RTL:** switch to Arabic and check sidebar, detail panel, slide-over, modals,
      mirrored icons, bidi values, Arabic diacritics/line-height/clipping with system fallback
      fonts (no bundled fonts), and window controls on the physical platform edge.
- [ ] **Search:** search across vaults and folded tags; confirm accent/case-insensitive results,
      empty states and no secrets in results.
- [ ] **Long strings:** use long item names, notes and tags; check list rows, detail panels and
      modals do not clip or overflow, including `en-XA` expansion if using a dev build.
- [ ] **Sidebar and modals:** collapse/expand the sidebar, open/close the detail panel, open the
      new-item, delete and about modals and confirm focus, placement and dismissal.

### Oldest-platform issue log

| Platform | Step | Issue observed | Fix / issue link | Retest result |
| --- | --- | --- | --- | --- |
| — | Pending manual passes | | | |

## 5. Screenshot register

Screenshots are release QA artefacts and are not committed to this repository unless the release
owner chooses to attach them to the release record. Capture the composited OS window (including
window chrome) for each required surface/locale/platform; the automated webview-only visual
baselines in `e2e/visual/baselines/` are per-OS regression references, not a substitute for the
manual OS-window visual checklist and screenshot register below.

| Platform | Locale | Surface(s) | Screenshot path / attachment | Captured by | Date | Result |
| --- | --- | --- | --- | --- | --- | --- |
| macOS 14 | `ar`, `en-XA` | Auth/login, shell, detail/slide-over, modals, long strings | _pending_ | | | |
| Windows 10 22H2 | `ar`, `en-XA` | Auth/login, shell, detail/slide-over, modals, long strings | _pending_ | | | |
| Ubuntu 22.04 | `ar`, `en-XA` | Auth/login, shell, detail/slide-over, modals, long strings | _pending_ | | | |

## 6. Automated QA fixes found during final hardening

- Flipped `eslint.config.js` `formatjs/*` rules from `warn` to `error` and removed the stale
  "starts at warn" comment. `yarn lint` passes at error severity with no source violations.
- Audited all `src/**/*.vue` and `src/**/*.ts` files: no `String(e)` remains (only numeric
  `String(...)` conversions for expiry fields remain); no hardcoded static template text or
  text-bearing attributes remain across all 40 SFC templates; no prose-like script literals
  remain outside the documented exemptions. Added `scripts/i18n-copy-audit.mjs` (`yarn i18n:copy`,
  `static:source-i18n-copy`) and `tests/i18n/final-qa.test.ts` to keep it enforced.
- Verified `yarn i18n:check`, `yarn rtl:check`, `yarn build`, the JS/TS suites, `yarn test:compliance`,
  `yarn test:e2e:typecheck` and Rust debug/release performance tests as recorded in section 1.
- Review fixes: draft locales are now rejected by detection, stored-locale read/write, `setLocale`
  and the catalogue loader; the `©` copyright symbol is restored in `de`/`es`/`ar` and pinned by
  tests; dynamic `{date}`, `{strength}`, `{duration}` and probe date values are bidi-isolated;
  the copy audit detects non-Latin scripts; 11 identical-copy pairs are consolidated to one key
  (273 -> 262 messages); component duplication/speculative props were removed; compliance,
  rich-text allowlist, error-code table, workspace cache, and P0 branch wording were aligned with
  the implementation.
- Follow-up design and E2E alignment: `ErrorBanner` is now a red-tinted docked workspace bar
  (pushing content below the titlebar) and a fixed, width-constrained auth overlay below the
  titlebar on login (no layout shift); failed passwords and login validation use the auth banner
  with structured error copy, while the throttle countdown remains inline. Native E2E spec
  selectors and expected text were updated for localized field labels and bidi isolates; CI is
  green across compliance and all three native E2E platforms.
- No manual visual/platform defects have been recorded yet because the manual passes are pending.

## 7. Sign-off

| Check | Owner | Date | Result |
| --- | --- | --- | --- |
| Automated QA evidence (section 1) | Implementer | 2026-12-17 | Pass (see section 1) |
| Arabic RTL visual checklist + screenshots | Release reviewer | _pending_ | _pending_ |
| `en-XA` visual checklist + screenshots | Release reviewer | _pending_ | _pending_ |
| macOS 14 Sonoma oldest-platform pass | Release reviewer | _pending_ | _pending_ |
| Windows 10 22H2 oldest-platform pass | Release reviewer | _pending_ | _pending_ |
| Ubuntu 22.04 oldest-platform pass | Release reviewer | _pending_ | _pending_ |

Release sign-off is complete only when every pending row has a real-platform result, OS/webview
version and screenshot or log attached; the `beta` launch locales remain subject to the
translation review workflow in [README.md](README.md).
