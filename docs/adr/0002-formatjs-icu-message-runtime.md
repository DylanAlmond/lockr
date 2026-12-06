# ADR-0002: FormatJS with ICU MessageFormat

- **Status:** Proposed
- **Date:** 2026-12-06
- **Deciders:** DylanAlmond

## Context

Lockr needs a Vue 3 runtime that understands ICU MessageFormat: named interpolation, `plural`, `select`, `selectordinal`, nested messages, escaped apostrophes and Arabic's six plural categories. It must work offline, support live locale switching, allow typed message access, and integrate with extraction and CI. The repository currently has no i18n dependency and no ESLint.

The obvious candidate, `vue-i18n`, does not consume ICU. Its native syntax is named interpolation plus pipe-separated plurals, `select`/`selectordinal` are absent, and its custom `messageCompiler` bridge is experimental and lossy. The official FormatJS Vue plugin (`vue-intl`) is maintained but snapshots configuration at install and exposes no reactive locale.

## Decision

Use **FormatJS core** with a thin reactive Vue layer:

- `@formatjs/intl` for `createIntl<VNode>`, `IntlShape`, `formatMessage` and `formatDate`.
- `intl-messageformat` and `@formatjs/icu-messageformat-parser` for ICU.
- Messages authored as typed `defineMessages` descriptors under `src/i18n/messages/`; English extracted to a flat `en-GB.json`.
- A computed `IntlShape` over locale + merged catalogue, provided through a custom composable; do not use `vue-intl`'s plugin.
- Rich text through `IntlText`, a small functional component rendering `string | VNode[]` with `h(Fragment, parts)`; no `v-html`.
- `eslint-plugin-formatjs` for ICU validation, with its element blocklist overridden so `selectordinal` and non-gender `select` are allowed.

## Consequences

- Full ICU support with correct CLDR category selection through `Intl.PluralRules`, including Arabic.
- Smaller runtime than `vue-i18n` (about 13.3 KiB gzip with string catalogues; about 6 KiB with precompiled AST), at the cost of writing and owning the Vue glue.
- No cross-catalogue fallback: the loader must merge English, then the base language, then the region.
- `formatjs verify` does not check plural-category completeness; a custom AST check is part of CI.
- Messages must live in `.ts` modules, not inline SFC templates, because `}}` collides with Vue interpolation and breaks extraction.
- The Vue layer is ours to test; `vue-intl` remains a reference, not a dependency.

## Alternatives considered

- **`vue-i18n` + custom ICU compiler**: works for basics, but experimental, lossy for linked messages/SFC blocks/precompilation, slower and larger, and drags in a toolchain that misparses ICU.
- **`vue-intl` plugin**: static config; remounting the provider on locale change loses component state.
- **Lingui**: real Vue ICU support, but macros/Babel, its own CLI and catalogue format are overkill here.
- **i18next + `i18next-icu`**: maintained ICU core, but the Vue binding is stale.
