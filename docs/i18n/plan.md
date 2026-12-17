# Lockr internationalisation implementation plan

- **Status:** Implemented (2026-12-17)
- **Date:** 2026-12-06
- **Source of truth:** map [#122](https://github.com/DylanAlmond/lockr/issues/122) and the decision tickets linked below
- **Audience:** a build session that must execute without re-deciding architecture

## 0. How to use this plan

Each section states the decision and the implementation shape. Section 13 slices the work into mergeable PRs with dependencies; section 14 defines the test matrix; section 17 lists the ADRs. The decision tickets remain the authoritative detail for their areas:

| Area | Ticket |
| --- | --- |
| RTL mechanism research | [#123](https://github.com/DylanAlmond/lockr/issues/123) |
| ICU4X search research | [#124](https://github.com/DylanAlmond/lockr/issues/124) |
| ICU runtime research | [#125](https://github.com/DylanAlmond/lockr/issues/125) |
| Error contract | [#126](https://github.com/DylanAlmond/lockr/issues/126) |
| Catalogue and CI | [#127](https://github.com/DylanAlmond/lockr/issues/127) |
| Locale and formatting | [#128](https://github.com/DylanAlmond/lockr/issues/128) |
| Translation workflow | [#129](https://github.com/DylanAlmond/lockr/issues/129) |
| RTL, bidi, icons, fonts | [#130](https://github.com/DylanAlmond/lockr/issues/130) |
| Search integration | [#131](https://github.com/DylanAlmond/lockr/issues/131) |
| String inventory | [#132](https://github.com/DylanAlmond/lockr/issues/132) |
| Support floor | [#134](https://github.com/DylanAlmond/lockr/issues/134) |
| Deferred visual regression | [#136](https://github.com/DylanAlmond/lockr/issues/136) |

Use `GLOSSARY.md` vocabulary throughout: **vault**, **item**, **item kind**, **field key**, **secret field**, **safe view**.

## 1. Goal and non-goals

### Goal

Full internationalisation of the renderer and its boundary with the Rust core:

- all user-facing copy in ICU MessageFormat, authored as typed descriptors and translated through flat catalogues;
- structured backend errors that the renderer localises without receiving prose;
- a device-level locale with live switching, OS detection and per-key English fallback;
- right-to-left layout, bidi-correct values, mirrored directional icons and per-script font fallback;
- locale-aware search correctness through a Unicode fold in the Rust core;
- English as the source locale, with German, Spanish and Arabic shipping as labelled beta locales;
- guardrails that keep copy, catalogues, errors, direction and support floor from drifting.

### Non-goals

- Translating user-generated vault content (names, notes, tags, item fields).
- Per-user language overrides; the locale is device-level for this effort.
- Translating the installer, native menus, clipboard UI, file dialogs, README or website.
- Fuzzy, typo-tolerant, semantic or highlighted search.
- CJK locale catalogues; CJK user content still renders through system font fallback.
- Automated browser visual regression; deferred to [#136](https://github.com/DylanAlmond/lockr/issues/136), which extends the existing native WebdriverIO harness with `@wdio/visual-service` rather than adding Playwright.
- Security-audit remediation sequencing; the security map reconciles after this lands.

## 2. Architecture at a glance

```
Rust core
  VaultError / ValidationError
        |  map to { code, params } (ApiError)
        v
Tauri IPC  ----  invoke() rejects with ApiError
        |
        v
Renderer
  parseAppError() -> useErrorStore -> ErrorBanner / inline error -> tError()
  locale registry -> loader (en-GB static, others lazy) -> merged catalogue
        |
        v
  computed IntlShape<VNode> -> t(descriptor, values) / IntlText / formatDate
        |
        v
  document.documentElement.lang / dir

Rust search
  search_fields(item) -> fold_for_search -> substring match (no locale, no cache)

Build
  FormatJS descriptors -> formatjs extract -> en-GB.json (committed, drift-gated)
  Lightning CSS -> flatten nesting to the support floor
```

Invariants:

- Secrets never cross the IPC boundary through list/detail payloads; search never touches them.
- No human-readable text crosses the backend boundary.
- No raw message IDs at call sites; descriptors carry typing.
- `dir` and `lang` come from one registry; no component owns a second locale source.
- The English catalogue is generated, never hand-edited.

## 3. Dependencies and toolchain

### Frontend runtime

| Package | Version | Purpose |
| --- | --- | --- |
| `@formatjs/intl` | 6.2.1 | `createIntl`, `IntlShape`, `formatMessage`, `formatDate` |
| `intl-messageformat` | 12.2.1 (transitive) | ICU formatting |
| `@formatjs/icu-messageformat-parser` | 3.5.23 | AST for catalog validation and pseudo-locale |

### Frontend tooling

| Package | Version | Purpose |
| --- | --- | --- |
| `@formatjs/cli` | 6.23.2 | `extract`, `verify`, optional `compile --ast` |
| `eslint` | 10.16.0 | flat config |
| `vue-eslint-parser` | 10.5.1 | SFC parsing |
| `@typescript-eslint/parser` | 8.74.0 | TS parsing |
| `eslint-plugin-formatjs` | 8.5.0 | ICU validation and authoring rules |
| `lightningcss` + `browserslist` | current | CSS flattening/targeting via Vite |

ESLint 10 requires Node 20.19+/22.13+/24+. Local Node is 24.19; CI pins Node 24.

### Rust

```toml
icu_normalizer = { version = "~2.4.0", default-features = false, features = ["compiled_data"] }
icu_casemap    = { version = "~2.4.0", default-features = false, features = ["compiled_data"] }
icu_properties = { version = "~2.4.0", default-features = false, features = ["compiled_data"] }
```

No `icu_collator`, no `icu_segmenter`, no `vue-i18n`, no `vue-intl`, no bundled fonts.

## 4. Directory layout

```
src/
  i18n/
    messages/
      common.ts  nav.ts  items.ts  kind.ts  field.ts  action.ts
      modal.ts   settings.ts  about.ts  auth.ts  validation.ts  error.ts
    locales/
      en-GB.json          # generated, committed, source of truth for runtime
      en-XA.json          # generated dev-only pseudo-locale, gitignored
      de.json  es.json  ar.json   # beta at launch
    locales.ts            # registry: tag, dir, status, reviewedBy, reviewedAt
    index.ts              # createIntl<VNode>, loader, provide/inject, t()
    IntlText.ts           # VNode renderer for rich messages
    errors.ts             # ERROR_MESSAGES: Record<ErrorCode, MessageDescriptor>, tError
    locale.ts             # detect/read/write/setLocale, display names
  types/errors.ts         # ErrorCode union, ApiError, parseAppError, local constructors
  components/ui/ErrorBanner.vue
  util/format.ts          # date/time/month helpers over IntlShape (replaces timestamp.ts)
scripts/
  i18n-check.mjs          # parity, plurals, tags, placeholders, critical keys, registry
  i18n-pseudo.mjs         # en-XA from en-GB
  i18n-new.mjs            # scaffold a locale + registry entry
  i18n-copy-audit.mjs     # hardcoded-copy and String(e) guard
  rtl-check.mjs           # static physical-property guard
  dco-check.mjs           # Signed-off-by on catalogue PRs
docs/
  i18n/plan.md            # this plan
  i18n/README.md          # contributor/review workflow
  i18n/translation-glossary.md
  i18n/qa-checklist.md    # Arabic/en-XA visual and oldest-platform release QA
  platform-support.md     # existing; add the i18n support notes
  adr/0004..0009-*.md
.github/
  workflows/compliance.yml  # existing; i18n checks added here
  workflows/e2e.yml         # existing native E2E matrix; unchanged
  ISSUE_TEMPLATE/i18n-locale.yml
src-tauri/src/
  search.rs               # fold + substring match
  error.rs                # ApiError, VaultError, ValidationError
```

## 5. Error contract

Decision: [#126](https://github.com/DylanAlmond/lockr/issues/126). ADR-0005.

### Wire format

```json
{ "code": "validation.card_expiry_range", "params": { "min": 1, "max": 12, "value": 13 } }
```

- `code`: stable dot-namespaced identifier.
- `params`: always present; values `string | number`.
- No `message` field.
- Every command returns `Result<T, ApiError>`.

### Rust shape

- `VaultError` variants map one-to-one to codes; `Validation(String)` becomes `Validation(ValidationError)`, a typed enum.
- Split `UserNotFound` into `UserNotRegistered` and `SessionNone`.
- Add `InvalidId { argument }` and `Internal`.
- `Io`, `Serialization`, `Encryption`, `Decryption` keep detail internally for logging only.
- `ApiError::from(VaultError)` lowers to code + allowlisted params.
- Param allowlist: `field`, `kind`, `min`, `max`, `value`, `argument`. Never paths, UUIDs, names, OS/serde text, key lengths or secrets.
- Unexpected detail: `eprintln!("[error] {code}: {detail}")`, never IPC.
- `lib.rs` startup `expect()` panics remain fatal; no pre-Vue localisation.

### Code table

Backend (`VaultError` / `ValidationError` mapping in `src-tauri/src/error.rs`):

```
session.none
session.expired
auth.throttled
user.not_registered
user.not_found
auth.wrong_password
vault.not_found
vault.locked
item.not_found
validation.card_expiry_range
validation.no_secret_fields
validation.unknown_secret_field
validation.kind_immutable
validation.already_in_vault
validation.no_password
validation.too_long
validation.too_many_tags
validation.invalid_icon
validation.password_too_short
validation.password_too_long
validation.password_context
validation.password_too_weak
validation.vault_tombstone_exists
request.invalid_id
crypto.encrypt_failed
crypto.decrypt_failed
storage.io_failed
storage.serialization_failed
internal.unexpected
```

Local (renderer-constructed, same shape):

```
validation.login_required
validation.registration_required
validation.required
validation.password_policy
auth.no_vaults
auth.registration_failed
file.not_image
file.empty
file.too_large
file.read_failed
image.decode_failed
image.context_unavailable
```

All 41 codes are the `ErrorCode` union in `src/types/errors.ts` (mirrored by
`ERROR_CODES`) and each has an `error.<code>` descriptor in `src/i18n/errors.ts`.

### Renderer

- `src/types/errors.ts`: `ErrorCode` union, `ApiError`, `parseAppError(rejection)` normalising strings/objects/unknown to `internal.unexpected`.
- `src/i18n/errors.ts`: `ERROR_MESSAGES: Record<ErrorCode, MessageDescriptor>`; descriptor IDs are exactly `error.<code>` (this settles the earlier `errors.<code>` shorthand). Missing code fails compilation.
- `tError(error)` resolves through the map with a fallback to `error.internal.unexpected`.
- `useErrorStore` holds `current: ApiError | null`; every `useVault`/`useUser` catch sets it; successful operations and banner dismissal clear it.
- `ErrorBanner` in `App.vue`: dismissible, `role="alert"`, `aria-live="assertive"`, translated dismiss label.
- `LoginView`/`RegisterView` keep inline `<p class="error-text">` using `tError`.
- `imageUpload.ts` throws locally constructed `ApiError` objects instead of `new Error(text)`.
- No `String(e)` remains.

### Tests

- Rust table test: every `VaultError`/`ValidationError` variant -> expected code/params.
- Serialisation test: no `message`, always `params`, allowlisted keys only.
- TS: `parseAppError` for string/object/unknown; `tError` fallback; banner render/dismiss; local code rendering.
- Catalogue: every `ErrorCode` has an `error.<code>` descriptor and an English catalogue entry.

## 6. Catalogue and messages

Decision: [#127](https://github.com/DylanAlmond/lockr/issues/127). ADR-0004.

### Source of truth

- Descriptor modules under `src/i18n/messages/`, one per namespace. Every descriptor has `id`, `defaultMessage`, `description` (mandatory; translators need context).
- `formatjs extract "src/**/*.{ts,vue}" --out-file src/i18n/locales/en-GB.json --format simple` generates flat `id -> ICU string` JSON. Commit it.
- CI re-extracts and fails on diff.
- Descriptions stay in the descriptors; the runtime catalogue is flat.
- `src/seed.ts` demo content stays untranslated.

### Keys

Flat dotted IDs with lowerCamel segments, grouped by domain:

```
common.action.cancel
common.state.noValue
nav.allItems
items.sort.dateUpdated
items.empty.firstRun
kind.account.name
field.cardNumber
action.copyField
action.toggleFieldVisibility
modal.delete.title
settings.deleteAccount.title
auth.login.unlock
validation.loginRequired
error.session.none
error.validation.card_expiry_range
```

Rules:

- Never derive IDs from English.
- Error IDs are exactly `error.<code>`.
- Renames/deletions update every catalogue in the same PR; no aliases.
- Constants become descriptors: `strength.veryWeak` ... `strength.excellent`, `color.violet` ... `color.slate`.
- Labels interpolated into sentences are passed as ICU values, never concatenated:
  `t(action.copyField, { field: t(field.username) })`.

### ICU authoring

- Named interpolation, `plural`, `select`, `selectordinal`, nested messages, escaped apostrophes.
- Author every category `Intl.PluralRules(locale).resolvedOptions().pluralCategories` can select.
- `other` mandatory; `#` for counts inside `plural`; no `=1` where `one` is meant; avoid `offset`.
- No shipped message currently needs plural/select. A test fixture (`vault.items.count`) exercises all six Arabic categories; the rule set applies to future messages.
- Messages live in `.ts` modules, never inline in an SFC template: `}}` collides with Vue interpolation and breaks `formatjs extract`.

### Runtime and typing

```ts
const m = defineMessages<{
  saveChanges: Record<never, never>;
  deleteNamed: { readonly name: string };
}>({
  saveChanges: { id: 'settings.profile.saveChanges', defaultMessage: 'Save Changes', description: '...' },
  deleteNamed: { id: 'modal.delete.title', defaultMessage: 'Delete "{name}"', description: '...' },
});

t(m.deleteNamed, { name: vaultName });
```

- `t` accepts a `MessageDescriptor`, never a bare string.
- `createIntl<VNode>` is a `computed` over locale + merged catalogue; `t` delegates to `formatMessage`.
- `IntlText` renders rich messages: `formatMessage` returns `string | VNode[]`; the component returns `h(Fragment, parts)`.
- Rich-text tag map: `strong`, `b`, `bdi`, `em`, `code` only. No `v-html`. Attributes (`aria-label`, `alt`, `placeholder`, `title`) require text-only descriptors.
- Dynamic error rendering uses `ERROR_MESSAGES` (section 5).
- No generated `MessageId` union and no committed generated type file.

### Loading and fallback

- `en-GB.json` imported statically; other locales loaded with dynamic `import()` on selection and cached.
- Merge order: `{ ...enGB, ...base(tag), ...exact(tag) }`. FormatJS has no cross-catalogue fallback.
- If an ID is missing, `formatMessage` falls back to the descriptor's English `defaultMessage`, so a raw ID is never rendered.
- String catalogues first; optional AST compilation and parser-free runtime are a later optimisation.

### Extraction and checks

```json
{
  "scripts": {
    "i18n:extract": "formatjs extract \"src/**/*.{ts,vue}\" --out-file src/i18n/locales/en-GB.json --format simple",
    "i18n:verify": "formatjs verify \"src/i18n/locales/*.json\" --source-locale en-GB --missing-keys --extra-keys --structural-equality",
    "i18n:check": "yarn i18n:extract && git diff --exit-code src/i18n/locales/en-GB.json && yarn i18n:verify && node scripts/i18n-check.mjs",
    "i18n:pseudo": "node scripts/i18n-pseudo.mjs",
    "i18n:new": "node scripts/i18n-new.mjs",
    "i18n:copy": "node scripts/i18n-copy-audit.mjs",
    "lint": "eslint ."
  }
}
```

`scripts/i18n-check.mjs` adds what `formatjs verify` does not check:

- plural-category completeness per locale using the ICU AST and `Intl.PluralRules`;
- placeholder/argument parity (names and types) across locales;
- tag parity and tag allowlist;
- ICU parse validity;
- `ERROR_MESSAGES` covers every `ErrorCode`;
- registry/file agreement and valid `status`/`dir`;
- critical-key presence; missing non-critical keys reported, `reviewed` locales fail;
- extra keys fail.

`scripts/i18n-copy-audit.mjs` (`yarn i18n:copy`, also wrapped as the
`static:source-i18n-copy` compliance check) scans every `src/**/*.{ts,vue}` file for static
template text and text-bearing attributes containing letters in any Unicode script (including
Arabic, Hebrew and CJK), prose-like script/template literals and `String(e)`
stringification. Only the documented exceptions are exempt: `src/seed.ts` demo content, the
static English Linux unsupported screen in `src/support-gate.ts` (#160), descriptor modules
(`src/i18n/messages/**`, `src/i18n/errors.ts`) and generated catalogues. `String(e)` must not
remain anywhere in renderer source.

JSON format: flat object, sorted by ID, two-space indent, one line per message.

## 7. Locale, detection and formatting

Decision: [#128](https://github.com/DylanAlmond/lockr/issues/128). ADR-0007.

### Registry

```ts
export type LocaleStatus = 'source' | 'reviewed' | 'beta' | 'draft';

export interface LocaleEntry {
  tag: string;              // BCP-47
  dir: 'ltr' | 'rtl';
  status: LocaleStatus;
  reviewedBy?: string[];
  reviewedAt?: string;
}

export const LOCALES: readonly LocaleEntry[] = [
  { tag: 'en-GB', dir: 'ltr', status: 'source' },
  // de/es/ar added as beta in the launch slice
];
```

- Display names: `Intl.DisplayNames([tag], { type: 'language' })`, tag fallback.
- Selectable: `source`, `reviewed`, `beta`. `beta` shows a translated Beta label. `draft` is not selectable.

### Persistence and detection

- Explicit choice stored in `localStorage` under `lockr.locale`; absence means detect on every launch; invalid values are removed.
- Detect from `navigator.languages`, then `navigator.language`, then `en-GB`.
- Match: canonicalise -> exact registry tag -> language+script -> base language -> `en-*` -> `en-GB`.
- One mapped registry tag drives copy, `Intl`, `dir` and `lang`. `de-AT` behaves as `de`; `en-US` as `en-GB`.
- No OS-change listener; an unpinned user picks it up on the next launch.

### Live switching

- `setLocale(tag)` validates, persists, updates the reactive locale, loads the catalogue, and sets `document.documentElement.lang`/`dir` from the registry.
- The computed `IntlShape` re-renders `t`, `IntlText`, date formatting and `tError` without a restart.
- Boot sets `lang`/`dir` before the first meaningful paint.

### Formatting

- Dates: `intl.formatDate(date, { dateStyle: 'full', timeStyle: 'medium' })`.
- Month headers: `intl.formatDate(date, { month: 'long', year: 'numeric' })`.
- Delete `src/util/timestamp.ts`, `getOrdinal`, the `p.m.` rewrite and the `ItemList` month array.
- Sorting: `a.localeCompare(b, locale)`; initials: `toLocaleUpperCase(locale)`.
- No relative time or number formatting in this effort.
- Card expiry stays `MM/YYYY`; it is an identifier, not a date.
- About copyright year stays Gregorian `getFullYear()`.

### Switcher and accessibility

- Settings "Language" section plus a compact control on the auth screen.
- Options in registry order, autonyms via `Intl.DisplayNames`; no flags.
- `aria-label` from `settings.language.label`; current value is the autonym.
- Beta locales show a Beta label.
- Changing the option applies immediately; no Save button.
- Root `lang`/`dir`; error banner re-renders via codes; no redundant language-change announcement.

## 8. RTL, bidi, icons and fonts

Decision: [#130](https://github.com/DylanAlmond/lockr/issues/130). ADR-0008.

### Direction and authoring

- Root `dir`/`lang` from the registry; components never set `dir` except bidi overrides.
- `:dir()` is outside the floor; use `[dir="rtl"]`.
- Logical properties first. Physical properties only where no logical form exists, and then in the explicit `[dir="rtl"]` layer.
- `scripts/rtl-check.mjs` rejects new physical `margin-*`, `padding-*`, `border-*`, `text-align` directionality outside an allowlist.

### Sweep

The 30 directional declarations from the inventory become logical, plus:

- panel toggle `left: 0` -> `inset-inline-start: 0`; corner radii logical;
- badge offsets `right: -1rem` / `-0.6rem` -> `inset-inline-end`;
- sidebar/detail borders -> inline logical borders;
- `margin-inline: auto` for centring.

The `[dir="rtl"]` layer:

- slide-over aside: `inset-inline-start: auto; inset-inline-end: 0`; `translateX(-100%)` closed; `box-shadow: 8px 0 24px`;
- panel-toggle horizontal transform sign (keep the existing vertical offset; the centring bug is out of scope);
- LoginView mask gradient reversed;
- `.dir-icon { scale: -1 1; }`;
- platform chrome reservations.

### Platform chrome

- Window controls are platform-owned, never direction-owned:
  - macOS: physical top-left, custom traffic-light-style controls (P0 prerequisite #159, merged into `i18n/implementation` pending the integration PR to `main`);
  - Windows/Linux: physical top-right.
- The cluster is an LTR island so button order stays minimize/maximize/close.
- Titlebar content around it follows `dir`.
- In Windows RTL the sidebar is on the right, so its header reserves a physical right strip for the cluster; macOS reserves the left strip in the titlebar.

### Bidi

- `dir="auto"`: display names, note titles/bodies, tags, identity names/addresses, vault names, user names, search input, list labels/subtitles.
- `dir="ltr"`: passwords (revealed or not), card number, security code, PIN, expiry, email, username.
- Values interpolated into sentences are wrapped in `<bdi>` or Unicode isolates (`U+2068`/`U+2069`); never concatenated.
- `Input` forwards `dir`; `ItemField` takes a direction prop; `AlertModal` confirmation input is `auto`.

### Icons

Mirror only: `ArrowLeft`, `ArrowRight`, `ChevronLeft`, `ChevronRight`, `LogOut`.

Do not mirror: `Search`, `Plus`, `Minus`, `Square`, `SquaresUnite`, `X`, `ChevronDown`, `EllipsisVertical`, `Eye`, `EyeOff`, `Copy`, `Check`, `Pencil`, `Star`, `Clock`, `KeyRound`, `Settings`, `LockOpen`, `CreditCard`, `FileText`, `IdCard`, `Image`, `Tag`, brand/logo assets.

Mechanism: `.dir-icon` plus `[dir="rtl"] .dir-icon { scale: -1 1; }`. `scale` composes with existing `transform` rotations; do not use `transform: scaleX(-1)`.

### Fonts

```css
--font-script-fallback: 'SF Arabic', 'Geeza Pro', 'Segoe UI',
  'Noto Sans Arabic', 'Noto Naskh Arabic',
  'Hiragino Sans', 'Yu Gothic UI', 'Microsoft YaHei', 'Noto Sans CJK SC',
  system-ui, sans-serif;
--font-ui: 'Cal Sans UI', var(--font-script-fallback);
--font-geo: 'Cal Sans UI Geo', var(--font-script-fallback);
--font-text: 'Cal Sans UI Text', var(--font-script-fallback);
```

No bundled fonts. No `letter-spacing`/`text-transform` exists; verify Arabic line-height and clipping visually.

### Direction-sensitive behaviours

- LoginView wheel scrolling: non-passive listener, `preventDefault()` only for translated vertical wheel, sign-aware `scrollBy`; verify start/end in RTL.
- Dropdown: `align: 'start' | 'end'` (default `start`), anchored from the trigger's computed direction, clamped against inline edges; menu text `start`.
- Slide-over panel: logical anchor, mirrored shadow/transform.
- Sidebar/detail panel flip via flex/grid direction.
- Centred/empty states stay centred.

## 9. Search

Decision: [#131](https://github.com/DylanAlmond/lockr/issues/131). ADR-0006.

### Pipeline

1. NFKD normalisation.
2. Full locale-independent case fold.
3. Strip combining marks (`M*`).
4. Strip all `Cf` (bidi controls, ZWJ, ZWNJ, BOM).
5. Fixed tables:
   - `ı -> i` (one-way; never `I -> ı`)
   - `œ -> oe`, `æ -> ae`
   - Arabic-Indic `٠–٩` and Extended Arabic-Indic `۰–۹` -> ASCII digits
   - hiragana `U+3041..U+3096`, `U+309D..U+309E` -> katakana (+0x60)
6. `folded_field.contains(&folded_query)`.

Deliberate outcomes: `İ/ı/I/i` all match `i`; `ß/ẞ -> ss`; Arabic hamza folds to alef; Cyrillic `й -> и`; `が` and `か` both match; joiners ignored.

### Fields

`display_name`; account `username`, `email`; note `title`, `body`; card `cardholder_name`, `brand`; identity `full_name`, `email`, `phone`, `address_line1`, `address_line2`, `city`, `postal_code`, `country`; **tags**.

Never: secrets, icons, IDs, timestamps, vault names.

Tag chip filtering stays exact; free-text search includes folded tags.

### API and performance

- `ItemFilter` unchanged; no locale parameter.
- `src-tauri/src/search.rs`: `fold_for_search`, `matches_query`.
- `models.rs`: `search_fields(&self) -> impl Iterator<Item = &str>` replaces `search_text()`.
- `get_all_items`: fold query once, short-circuit per field.
- No cache; no persisted derived plaintext; no logging.
- Budget: <10 ms typical (1k items), <50 ms for 10k with long notes; if exceeded, debounce the UI before considering a `Zeroizing` cache.
- `compiled_data` is infallible; no missing-data branch.

## 10. Support floor and build

Decision: [#134](https://github.com/DylanAlmond/lockr/issues/134). ADR-0009.

| Platform | Minimum |
| --- | --- |
| macOS | 14.0 Sonoma, enforced by `bundle.macOS.minimumSystemVersion` |
| Windows | Windows 10 22H2+ (WebView2 evergreen; documentation only) |
| Linux | Ubuntu 22.04+ / WebKitGTK 2.36+ (security-updated to 2.46) |

CSS constraints and handling:

- CSS nesting -> flattened by Lightning CSS; Vite `css.transformer: 'lightningcss'`, targets `safari >= 15.4`, `chrome >= 105`.
- `:has()` -> hard floor Safari 15.4; kept.
- `100dvh` -> add `height: 100vh` before each declaration.
- `text-box-trim` -> wrap in `@supports (text-box-trim: trim-both)`.
- `corner-shape` -> already guarded.
- `:dir()` -> not used.

Enforcement:

- macOS installer config.
- Linux boot capability gate for `CSS.supports('selector(:has(*))')`, static English unsupported screen, stop before Vue mount.
- Update the existing `docs/platform-support.md` (add the Linux `:has()` gate and any i18n additions) and add a README requirements table; keep its existing Native E2E column intact.
- Manual oldest-platform release checklist (macOS 14, Windows 10 22H2, Ubuntu 22.04 updated): unlock, login, dates, Arabic RTL, search, long strings, sidebar, modals.

## 11. CI and guardrails

Existing workflows on `main`: `.github/workflows/compliance.yml` (static checks, vitest renderer tests, Rust checks; Node 24 pinned) and `.github/workflows/e2e.yml` (the three-OS native WebdriverIO matrix from #158). Neither should be duplicated.

Add the new i18n checks to `.github/workflows/compliance.yml` (as new jobs/steps or an extension of the existing verify job) on `pull_request` and `push` to `main`:

- **web:** checkout, Node 24, Corepack/Yarn, `yarn install --immutable`, `yarn lint`, `yarn i18n:check`, `yarn build` (`vue-tsc --noEmit && vite build`), `yarn i18n:pseudo`.
- **rust:** Rust stable, Linux WebKit packages, `cargo test --manifest-path src-tauri/Cargo.toml`.
- **privacy/licence:** DCO trailer check on PRs touching `src/i18n/locales/**`.
- Caches for Yarn (`actions/cache@v4` over the Yarn cache, keyed on `yarn.lock`) and Cargo (`Swatinem/rust-cache@v2` for `src-tauri -> target`).
- Note: `.github/workflows/e2e.yml` remains the separate, non-blocking native WebdriverIO layer; this effort does not replace, merge or duplicate it.

Guardrails:

- ESLint 10 flat config with Vue/TS parsers and `eslint-plugin-formatjs`; disable the preset's `selectordinal`/non-gender `select` blocklist; keep `prefer-pound-in-plural`, `no-offset`, `no-multiple-whitespaces`, `no-useless-message`, placeholder checks.
- i18n lint is enforced at `error` (flipped from `warn` in the final QA slice); `yarn lint` must pass with errors enabled.
- Catalogue checks as in section 6.
- `scripts/i18n-copy-audit.mjs` for hardcoded copy and `String(e)` regressions.
- `scripts/rtl-check.mjs` for physical-property regressions.
- `scripts/dco-check.mjs` for catalogue PRs.
- Renderer tests use the existing vitest + jsdom setup from the compliance harness (no new test runner).
- Automated browser visual regression is out of scope; [#136](https://github.com/DylanAlmond/lockr/issues/136) owns it and extends the existing native WebdriverIO harness with `@wdio/visual-service` rather than adding Playwright (ADR-0003).

## 12. Translation workflow and launch locales

Decision: [#129](https://github.com/DylanAlmond/lockr/issues/129).

### Launch set

| Tag | Dir | Status | Selectable |
| --- | --- | --- | --- |
| `en-GB` | ltr | `source` | yes |
| `de` | ltr | `beta` | yes, labelled Beta |
| `es` | ltr | `beta` | yes, labelled Beta |
| `ar` | rtl | `beta` | yes, labelled Beta |

Initial beta catalogues may be machine-drafted. Promotion to `reviewed` requires full review.

### Critical keys

`error.auth.*`, `error.validation.*`, `modal.delete*`, `action.copy*`, `action.reveal*`, and any descriptor whose description starts with `CRITICAL:`.

- Every selectable locale must contain every critical key; missing fails CI.
- Human review of critical copy is required for `reviewed`, not for `beta`.
- A new critical key lands in every selectable locale in the same PR; a `reviewed` locale without a human-reviewed translation is demoted to `beta`.

### Reviewed definition

Complete at review time; placeholders/tags/plurals match; glossary respected; critical copy human-reviewed; running-app spot-check; named reviewer; `reviewedBy`/`reviewedAt` recorded.

### Contributor flow

1. `[i18n] <language>` issue form (autonym, tag, direction, target status, reviewer availability, maintenance commitment).
2. Maintainer approves and labels `i18n`.
3. `yarn i18n:new <tag> --dir ltr|rtl` copies `en-GB.json` and appends a `draft` registry entry.
4. One locale per PR; contributors edit only their catalogue; English/descriptor changes are separate.
5. CI: syntax, placeholders, tags, plurals, critical keys, registry/file agreement, DCO.
6. Review; maintainer sets `draft -> beta -> reviewed` and records review fields.
7. Corrections are locale-file PRs; critical corrections are re-reviewed.

### Key stability

- Renames/deletions migrate every catalogue in the same PR.
- New non-critical keys fall back to English; CI reports gaps.
- New critical keys are handled as above.
- No alias machinery.

### Glossary, MT and licence

- `docs/i18n/translation-glossary.md`: approved terms per locale, forbidden variants, do-not-translate list (`Lockr`, field keys, brands, identifiers).
- Machine translation may draft; never sufficient for `reviewed` or critical copy.
- DCO `Signed-off-by` for catalogue PRs; contributions under the repository's terms; credit in the registry/docs, not in-app.
- `docs/i18n/README.md` holds the statuses, checklist, flow, key rules and MT policy.

## 13. Migration sequence

Slices are independently reviewable. Dependencies are explicit; parallel where no edge exists.

### P0 - macOS platform chrome (prerequisite, not i18n)

- Add macOS left-side custom window controls; keep Windows/Linux top-right.
- Reserve space on the platform side.
- Acceptance: platform-correct placement, no layout regressions; merged into the integration branch before P6 and lands on `main` with the integration PR (#174).

### P1 - Build foundation and CI

- Add Lightning CSS + targets, the base ESLint 10 config, and the i18n CI steps in the existing `compliance.yml` (web build, Rust tests, caches); update the existing `docs/platform-support.md` for the support floor and add the README requirements table.
- No application behaviour change.
- Acceptance: build output has no nested rules; CI green; support matrix documented.

### P2 - i18n core

- `src/i18n/` scaffold, registry (en-GB + dev pseudo), FormatJS runtime, `t`, `IntlText`, loader/fallback, `locale.ts` storage/detection/live switch, formatting helpers, switcher in Settings and auth, pseudo-locale script, i18n scripts and CI steps.
- One probe message proves extraction, loading, switching, formatting.
- Acceptance: switching updates `lang`/`dir`/dates live; pseudo-locale renders; extraction drift gate green; unit tests for detection and storage.

### P3 - Error contract

- Rust `ApiError`/`VaultError`/`ValidationError`, command signatures, allowlist, logging, tests.
- TS `errors.ts`, `parseAppError`, `ERROR_MESSAGES`, `useErrorStore`, `ErrorBanner`, replace `String(e)` and local error literals.
- Acceptance: no prose on the wire; every code has a descriptor; banner and inline errors work; Rust and TS tests.

### P4 - Shared primitives and shell

- `common`, `nav`, `items`, `kind`, `field`, `action`, `modal`, `about` descriptors.
- Migrate `AppLayout`, `Sidebar`, `Titlebar` copy, `ItemList` shell, shared modals and UI components, duplicate labels.
- Acceptance: no hardcoded strings in migrated files; key parity; no duplicated `Cancel`/`Save`/`No Value` keys.

### P5 - Surface migration (three PRs)

- **P5a Auth and settings:** `AuthView`, `LoginView`, `RegisterView`, `SettingsView`, language section, about modal.
- **P5b List and details:** `ItemList`, `ItemPanel`, all detail views, tags, empty states, sort labels.
- **P5c Forms and edge copy:** create/edit forms, field labels/placeholders, password strength, image upload errors, remaining aria/alt/title.
- Acceptance per PR: every string descriptor-backed; extraction; a11y text included; no hardcoded copy remains in the slice.

### P6 - RTL, bidi, icons, fonts

- Logical sweep + `[dir="rtl"]` layer + slide-over + titlebar/sidebar chrome reservation + icon mirroring + bidi attributes/isolates + font stacks + LoginView scroll + Dropdown anchoring.
- Depends P2 and P5; P0 for macOS.
- Acceptance: manual `ar` pass; `en-XA` expansion; jsdom invariants; `rtl-check` clean; no reordered secrets.

### P7 - Search fold

- `search.rs`, `Cargo.toml`, `models.rs` field iterator, `vault_manager` integration, tests.
- Independent of the frontend; can land any time after P1.
- Acceptance: fold vectors, substring, tags, empty query, secrets excluded, performance budget.

### P8 - Launch catalogues and workflow

- Add `de`, `es`, `ar` beta entries and initial catalogues; Beta labels; `reviewedBy`/`reviewedAt`.
- `docs/i18n/README.md`, glossary, issue form, `i18n:new`, critical-key CI, DCO check.
- Acceptance: three beta locales selectable; critical keys present; parity check; docs linked from README.

### P9 - Final QA and hardening

- Full `ar` + `en-XA` checklist with screenshots; oldest-platform pass; fix list.
- Flip i18n lint to `error`; run the property guard; confirm no `String(e)` and no hardcoded copy.
- Verify catalogue drift, critical keys, error coverage, search budget.
- Acceptance: section 16 definition of done.

## 14. Test matrix

### Rust

- Error mapping: every variant -> code/params; allowlist; no message field.
- Search fold vectors: `café`, decomposed `é`, `Straße`/`ẞ`, `İstanbul`/`ıstanbul`, Cyrillic `й`, Arabic hamza/digits/`U+200F`, `œ`/`æ`, kana, joiner; empty/marks-only query.
- Search behaviour: substring, tags, empty query, favourite/vault filters, secrets excluded, multi-vault, performance smoke.
- Existing vault/managers tests updated for typed errors.

### TypeScript / jsdom

- `parseAppError` string/object/unknown; `tError` fallback; banner render/dismiss; local codes.
- Locale detection table; storage valid/invalid/throwing; live switch updates `lang`/`dir`/dates/errors.
- Switcher options, autonyms, Beta label, only selectable statuses.
- Bidi attributes on value surfaces; `.dir-icon` only on the mirrored set; Dropdown start/end anchoring.
- Formatting snapshots per locale (dates, month headers); sort/casing with `de`/`tr`.

### Catalogue

- Extraction drift; missing/extra keys; placeholder/tag parity; ICU validity; plural categories; critical keys; reviewed parity; registry/file agreement; error coverage.

### Manual

- `ar` + `en-XA` visual checklist (section 8).
- Oldest platforms: macOS 14, Windows 10 22H2, Ubuntu 22.04 updated.
- Translation review per the workflow ticket.

The native WebdriverIO E2E harness (`yarn test:e2e`, `.github/workflows/e2e.yml`) exercises the real webviews and app data, but it does not assert layout or locale behaviour; this effort does not add native E2E specs. Browser/visual coverage stays with [#136](https://github.com/DylanAlmond/lockr/issues/136), which extends that harness with `@wdio/visual-service` (ADR-0003).

## 15. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| FormatJS extraction with SFC `}}` | descriptors in `.ts`; no inline ICU |
| `formatjs verify` misses plural categories | custom AST check |
| ESLint preset blocks `selectordinal`/`select` | disable that blocklist |
| `vue-intl` static config | custom `createIntl<VNode>` composable |
| No cross-catalogue fallback | merge English under base under region |
| ICU4X binary size | fold-only, measured +57 KiB deflated |
| Turkish/kana falseness | explicit vectors and documented outcomes |
| Lightning CSS scoped-style regressions | verify `:deep()`/`&` output; fallback to PostCSS nesting if needed |
| macOS chrome prerequisite slips | P0 gate before P6 |
| Beta translations in security copy | critical-key policy + Beta label + review prioritisation |
| No browser visual tests | manual screenshots; #136 extends the native WebdriverIO harness with `@wdio/visual-service` |
| CI duplication with existing compliance/e2e workflows | add i18n steps to `compliance.yml`; leave `e2e.yml` separate |
| DCO legal ambiguity | policy documented; counsel can review before first external contribution |

## 16. Definition of done

QA evidence recorded 2026-12-17; manual release sign-off items are tracked in
[qa-checklist.md](qa-checklist.md).

- [x] All slices merged into the integration branch `i18n/implementation` (slices #159-#172,
      including P0 macOS chrome #159); integration PR #174 to `main` is pending review, so none of
      these slices is claimed as merged to `main` until that PR lands.
- [x] `en-GB` source catalogue generated and drift-gated; `de`, `es`, `ar` selectable as beta;
      Arabic RTL structure verified by jsdom invariants and `yarn rtl:check` (visual RTL
      screenshot sign-off is the pending manual item below).
- [x] Every command returns `{ code, params }`; no `String(e)`; every `ErrorCode` (41 codes) has
      an `error.<code>` descriptor and a catalogue entry (verified by `yarn i18n:check`,
      `yarn i18n:copy` and Rust/TS tests).
- [x] No hardcoded user-facing copy remains outside the documented exceptions; no physical
      direction declarations outside the allowlist (`yarn i18n:copy`, `yarn rtl:check`).
- [x] Locale detection/storage/live switching and formatting work per the contract (vitest/jsdom
      suite).
- [x] Search fold passes the vector and performance tests (debug `cargo test` and release
      performance budget test); tags searchable; no secrets.
- [x] Lightning CSS output is flat for the floor; support matrix and Linux gate in place (build,
      compliance suite and support-floor tests).
- [x] CI runs lint (with i18n rules at `error`), i18n checks, build and Rust tests; DCO and
      critical-key gates active (`.github/workflows/compliance.yml`).
- [ ] Manual `ar`/`en-XA` visual checklist with screenshots and oldest-platform checklists
      (macOS 14, Windows 10 22H2, Ubuntu 22.04) signed off — **pending manual release check**.
      This environment had no macOS/Ubuntu hosts or native visual capture, so no screenshots or
      platform passes are claimed; the full checklist and automated evidence are in
      [qa-checklist.md](qa-checklist.md), and screenshot/sign-off fields remain open.
- [x] Docs: this plan, `docs/i18n/README.md`, glossary, updated `docs/platform-support.md`,
      ADRs, and [qa-checklist.md](qa-checklist.md).

## 17. ADR index

- [ADR-0004: FormatJS with ICU MessageFormat](../adr/0004-formatjs-icu-message-runtime.md)
- [ADR-0005: Structured error codes over IPC](../adr/0005-structured-error-codes.md)
- [ADR-0006: ICU4X folding for search](../adr/0006-icu4x-fold-for-search.md)
- [ADR-0007: Device-level locale with live switching](../adr/0007-device-level-locale.md)
- [ADR-0008: Logical properties with platform-owned chrome](../adr/0008-logical-properties-and-platform-chrome.md)
- [ADR-0009: Support floor and Lightning CSS transpilation](../adr/0009-support-floor-and-lightningcss.md)

## 18. Open follow-ups

- [#136](https://github.com/DylanAlmond/lockr/issues/136) Visual regression for RTL and long strings, extending the native WebdriverIO harness with `@wdio/visual-service` (ADR-0003).
- Optional AST catalogue compilation / parser-free runtime, only if profiling justifies it.
- Per-user language override, if profiles need it.
- CJK locale catalogues when there is a reviewer.
- Beta-to-reviewed promotion for `de`, `es`, `ar` per the workflow ticket.

