# ICU MessageFormat runtime for Vue 3

- **Ticket:** [#125](https://github.com/DylanAlmond/lockr/issues/125)
- **Status:** decision-ready
- **Date:** 2026-12-06
- **Decision:** **Adopt FormatJS as the message runtime and retire `vue-i18n` as the message layer.**

## 1. Recommendation

Use **FormatJS core** (`@formatjs/intl` + `intl-messageformat`) behind a small Vue 3 composable/plugin. Do **not** use `vue-i18n` as the message runtime, and do **not** use its `messageCompiler` hook as the production bridge.

The chosen stack is:

| Package | Version | Role |
| --- | --- | --- |
| [`@formatjs/intl`](https://www.npmjs.com/package/@formatjs/intl) | **6.2.1** | `createIntl`, `createIntlCache`, typed `IntlShape`, formatters, message lookup/errors |
| [`intl-messageformat`](https://www.npmjs.com/package/intl-messageformat) | **12.2.1** | ICU MessageFormat parser/formatter; transitive via `@formatjs/intl`, add directly only if importing `IntlMessageFormat` yourself |
| [`@formatjs/icu-messageformat-parser`](https://www.npmjs.com/package/@formatjs/icu-messageformat-parser) | **3.5.23** | AST parsing for the plural-category CI check and optional `--ast` precompilation |
| [`@formatjs/cli`](https://www.npmjs.com/package/@formatjs/cli) | **6.23.2** | `extract` from `.vue`/`.ts`, `verify`, `compile --ast` |
| [`eslint-plugin-formatjs`](https://www.npmjs.com/package/eslint-plugin-formatjs) | **8.5.0** | ICU syntax validation in `.vue`/`.ts`; typed value generation |
| [`eslint`](https://www.npmjs.com/package/eslint) | **10.16.0** | flat config; the plugin accepts ESLint 9 or 10 |
| [`vue-eslint-parser`](https://www.npmjs.com/package/vue-eslint-parser) | **10.5.1** | parse `.vue` SFCs for ESLint |
| [`@typescript-eslint/parser`](https://www.npmjs.com/package/@typescript-eslint/parser) | **8.74.0** | parse `<script setup lang="ts">` |

Optional, not required on the three Tauri 2 targets: [`@formatjs/intl-pluralrules`](https://www.npmjs.com/package/@formatjs/intl-pluralrules) **7.2.1**, only if a WebView without `Intl.PluralRules` must be supported.

```sh
yarn add @formatjs/intl@6.2.1
yarn add -D @formatjs/cli@6.23.2 @formatjs/icu-messageformat-parser@3.5.23
yarn add -D eslint@10.16.0 eslint-plugin-formatjs@8.5.0 vue-eslint-parser@10.5.1 @typescript-eslint/parser@8.74.0
```

Add `intl-messageformat@12.2.1` as a direct dependency only if application code imports `IntlMessageFormat` directly; otherwise it is pinned transitively by `@formatjs/intl`.

Next step: record an ADR that supersedes the earlier `vue-i18n` selection, and point the i18n guardrails ticket at the ESLint/CI configuration in §10.

Do **not** add:

- `vue-i18n@11.4.25` / `@intlify/message-compiler@11.4.25` as the message layer.
- `@intlify/unplugin-vue-i18n@11.2.9` for ICU catalogues; it precompiles with the vue-i18n dialect, not ICU.
- `@intlify/eslint-plugin-vue-i18n@4.5.1`; it targets the pipe syntax.
- `vue-i18n-extract@2.0.7`; unmaintained since 2022-05-26.

`vue-intl@8.1.8` (the FormatJS Vue plugin) is maintained, but its plugin snapshots the `IntlShape` at install and has no reactive locale. It is useful as a reference implementation, not as the locale-switching layer. See §5.

## 2. Why `vue-i18n` cannot be the ICU runtime

This is not a preference between two equivalent message syntaxes. `vue-i18n` cannot parse an ICU message at all without a custom compiler, and its own plural syntax is not CLDR-based.

### 2.1 A plain `vue-i18n` message compiler rejects ICU

With `vue-i18n@11.4.25`, compiling:

```text
{count, plural, =0 {No items} one {# item} other {# items}}
```

throws:

```text
SyntaxError: Message compilation error: Invalid token in placeholder: 'count,'
1  |  {count, plural, =0 {No items} one {# item} other {# items}}
   |   ^^^^^^
```

This is the runtime `vue-i18n` path, not a tooling edge case. Its documented syntax is named/list/literal interpolation, linked messages, and a pipe-separated plural; ICU `plural`, `select`, and `selectordinal` are not part of it ([vue-i18n message syntax](https://vue-i18n.intlify.dev/guide/essentials/syntax.html), [pluralization](https://vue-i18n.intlify.dev/guide/essentials/pluralization.html)).

### 2.2 `vue-i18n`'s pipe plural is positional, not CLDR-category based

For Arabic, with six pipe alternatives:

```text
zero | one | two | few | many | other
```

`vue-i18n` selects:

| count | selected form |
| --- | --- |
| 0 | zero |
| 1 | one |
| 2, 3, 11, 100, 102 | **two** (index 2) |

Arabic needs `two` only for 2; 3 is `few`, 11 is `many`, 100 is `other`. The default pipe rule is positional (0 → first, 1 → second, everything else → third), not `Intl.PluralRules`. You can supply a custom `pluralizationRules`/`pluralRules` function per locale, but then you own a hand-maintained category-to-index map for every language, and `select`/`selectordinal` are still unavailable. That is strictly worse than writing ICU once.

### 2.3 The official custom-compiler bridge works, but is experimental and lossy

`vue-i18n` documents a `messageCompiler` hook and even shows `intl-messageformat` as the example ([Custom Message Format](https://vue-i18n.intlify.dev/guide/advanced/format.html)). It does work for basic strings; I verified named interpolation, `plural`, `select`, `selectordinal`, escaped apostrophes, nested messages, and all six Arabic categories through it.

But the documentation labels the feature:

> The feature is experimental. It may receive breaking changes or be removed in the future.

And the library emits this at runtime:

```text
[intlify] This project is using Custom Message Compiler, which is an experimental feature.
It may receive breaking changes or be removed in the future.
```

Concrete losses observed or implied by the architecture:

| Loss | Evidence |
| --- | --- |
| Linked messages stop working | `@:greeting` is returned literally (`"@:greeting"`) instead of resolving |
| Precompilation is incompatible | `@intlify/unplugin-vue-i18n` emits vue-i18n AST/functions; the custom compiler only accepts strings and its own docs say AST requires custom handling |
| SFC `<i18n>` blocks are effectively out | They are transformed by the Intlify unplugin into the same AST/function form |
| The compiler is called on every `t()` unless you memoize | 5 `t()` calls produced 5 compiler invocations; the docs explicitly suggest adding your own cache |
| Performance | Without memoization: ~15.6k ops/s; memoized: ~98k ops/s; native pipe: ~141k ops/s; direct FormatJS: ~450–510k ops/s (benchmark in §7) |
| Bundle | `vue-i18n` runtime + ICU compiler ≈ **34.6 KB gzip** vs **13.3 KB gzip** for `@formatjs/intl` alone (§7) |
| Tooling | The Intlify ESLint/unplugin stack parses the pipe dialect, not ICU; you end up using FormatJS tooling anyway |

### 2.4 `@intlify/message-compiler` is the opposite dialect, and silently misparses ICU

`@intlify/message-compiler@11.4.25` compiles the same ICU string into:

```js
function __msg__ (ctx) {
  const { normalize: _normalize, interpolate: _interpolate, named: _named } = ctx
  return _normalize([
    _interpolate(_named("count,")), " other "
  ])
}
```

It interprets `count,` as a named placeholder and drops the plural branches. This matters because `@intlify/unplugin-vue-i18n` uses this compiler for precompilation. Feeding ICU through that pipeline does not fail loudly; it produces a wrong message. That is the decisive reason not to keep the vue-i18n toolchain as an ICU adapter.

## 3. Options evaluated

| Option | Verdict |
| --- | --- |
| **A. FormatJS core + thin Vue composable** | **Chosen.** Native ICU, smallest maintained runtime, typed keys/values, first-class extraction/verification, no experimental hook. |
| **B. `vue-intl@8.1.8` plugin** | Maintained and first-party, but static: `createIntl()` snapshots config at install and provides a plain object; no locale ref/watch. Usable if you remount a keyed provider on every locale change, which loses component state. |
| **C. `vue-i18n` + custom `messageCompiler`** | Works for basic ICU, but experimental, lossy (linked messages, SFC blocks, precompilation), slower, larger, and drags in the Intlify toolchain that misparses ICU. |
| **D. `@lingui/vue@6.12.0`** | Real maintained Vue 3 ICU bridge (reactive `useLingui`, template transform, `Plural`/`Select`/`SelectOrdinal` components, typed IDs). Viable fallback, but adds Lingui macros/Babel, the Lingui CLI, and its PO/JSON catalogue format. Overkill for this app. |
| **E. `i18next-icu` + `vue-i18next`** | `i18next-icu@2.7.1` is maintained, but `vue-i18next` was last published in 2022. No reason to choose a stale Vue binding. |

`@formatjs/intl` is a thin wrapper around `intl-messageformat`; the Vue layer is ours. That is the smallest surface that still gives typed messages and error hooks.

## 4. Feature matrix

| Feature | FormatJS | `vue-i18n` native | `vue-i18n` + custom ICU compiler |
| --- | --- | --- | --- |
| Named interpolation | `{name}` | `{name}` | `{name}` |
| `plural` | yes, CLDR categories + `=n` + `offset` | pipe only, positional | yes (via ICU) |
| `select` | yes | no | yes |
| `selectordinal` | yes | no | yes |
| Escaped apostrophes | ICU rules (`'{'`, `''`) | literal interpolation/escape sequences; different rules | ICU rules |
| Nested messages | yes | no (pipe branches are strings, not nested ICU) | yes |
| Arabic six categories | yes (`zero/one/two/few/many/other`) | only via custom `pluralizationRules` + six pipes; still no select/selectordinal | yes |
| `#` count formatting | yes | no (`{count}` repeated) | yes |
| Number/date skeletons | yes (`::currency/EUR`, etc.) | no | yes |
| Reactive locale | our composable (ref/computed) | built in | built in, but compiler experimental |
| Typed keys | `FormatjsIntl.Message.ids` / descriptor generics | `DefineLocaleMessage` | vue-i18n key types, but messages are ICU strings |
| SFC extraction | `formatjs extract` supports `.vue` | `@intlify/unplugin-vue-i18n` | no: unplugin output is the wrong dialect |
| Bundle (gzip) | 13.3 KB (`@formatjs/intl`, strings); 6.0 KB (AST) | 15.9 KB runtime-only | 34.6 KB |
| Maintenance | active (FormatJS monorepo, releases 2026-11/12) | active | experimental hook |
| Translators/TMS | standard ICU | vue-i18n-specific pipes | standard ICU |

## 5. Runtime shape: why not `vue-intl` as-is

`vue-intl@8.1.8` is a 30-line plugin. Its entire install path is:

```js
const createIntl = (options) => ({ install(app) {
  const intl = createIntl$1(options);
  app.config.globalProperties.$intl = intl;
  app.config.globalProperties.$formatMessage = intl.formatMessage;
  // ...
  app.provide(intlKey, intl);
} });
```

See [`packages/vue-intl/plugin.ts`](https://github.com/formatjs/formatjs/blob/main/packages/vue-intl/plugin.ts). There is no `ref`, `watch`, or `computed`; `useIntl()` returns the injected object. If the locale changes, the `IntlShape` does not. You could wrap the app in `<Provider :key="locale">` and re-provide on every switch, but that remounts the subtree and discards component state.

The composable below keeps `vue-intl`'s provide/inject shape but makes the `IntlShape` a `computed` over `locale` and the loaded catalogue. That is the only material piece of Vue glue needed.

```ts
// src/i18n/index.ts
import {
  createIntl,
  createIntlCache,
  type IntlShape,
  type MessageDescriptor,
} from '@formatjs/intl'
import {
  computed,
  inject,
  provide,
  shallowRef,
  type ComputedRef,
  type InjectionKey,
  type Plugin,
  type Ref,
} from 'vue'
import en from './locales/en.json'

export type Locale = 'en' | 'ar'
export type MessageKey = keyof typeof en
type Catalog = Record<string, string>

interface MessageArgs {
  'vault.greeting': { readonly name: string }
  'vault.items.count': { readonly count: number | bigint }
}

type ArgsFor<K extends MessageKey> = K extends keyof MessageArgs
  ? MessageArgs[K]
  : Record<never, never>

const cache = createIntlCache()
const locale = shallowRef<Locale>('en')
const messages = shallowRef<Catalog>(en)

const loaders: Record<Locale, () => Promise<{ default: Catalog }>> = {
  en: async () => ({ default: en }),
  ar: () => import('./locales/ar.json'),
}

interface I18nContext {
  locale: Ref<Locale>
  intl: ComputedRef<IntlShape>
  t: <K extends MessageKey>(key: K, values?: ArgsFor<K>) => string
  setLocale: (next: Locale) => Promise<void>
}

const i18nKey: InjectionKey<I18nContext> = Symbol('i18n')

export function createI18n(): I18nContext {
  const intl = computed(() =>
    createIntl(
      {
        locale: locale.value,
        defaultLocale: 'en',
        // English fallback for a missing key; CI still requires parity.
        messages: messages.value,
        onError: (error) => {
          if (import.meta.env.DEV) console.error(error)
        },
      },
      cache,
    ),
  )

  const t = <K extends MessageKey>(key: K, values?: ArgsFor<K>): string =>
    intl.value.formatMessage(
      { id: key } as MessageDescriptor,
      values as never,
    ) as string

  async function setLocale(next: Locale) {
    if (next === locale.value) return
    const mod = await loaders[next]()
    messages.value = { ...en, ...mod.default } // per-key English fallback
    locale.value = next
    document.documentElement.lang = next
  }

  return { locale, intl, t, setLocale }
}

export function createI18nPlugin(): Plugin {
  const ctx = createI18n()
  return { install(app) { app.provide(i18nKey, ctx) } }
}

export function useI18n(): I18nContext {
  const ctx = inject(i18nKey)
  if (!ctx) throw new Error('createI18nPlugin() was not installed')
  return ctx
}
```

For direct `intl.formatMessage({ id })` key checking, add a module augmentation:

```ts
// src/i18n/formatjs.d.ts
import type en from './locales/en.json'

type MessageKey = keyof typeof en

declare global {
  namespace FormatjsIntl {
    interface Message {
      ids: MessageKey
    }
    interface MessageArguments {
      'vault.greeting': { readonly name: string }
      'vault.items.count': { readonly count: number | bigint }
    }
  }
}
```

I compiled both forms with TypeScript 5.6.3: unknown IDs and wrong value types are rejected. `@formatjs/intl` v6 requires TypeScript 5.4+; the repo is on 5.6, so this is safe.

## 6. Sample SFC and catalogue

```vue
<!-- src/App.vue -->
<script setup lang="ts">
import { useI18n, type Locale } from '@/i18n'

const { t, locale, setLocale } = useI18n()
</script>

<template>
  <main>
    <h1>{{ t('app.title') }}</h1>
    <p>{{ t('vault.greeting', { name: 'Dylan' }) }}</p>
    <p>{{ t('vault.items.count', { count: 3 }) }}</p>

    <select
      :value="locale"
      @change="setLocale(($event.target as HTMLSelectElement).value as Locale)"
    >
      <option value="en">English</option>
      <option value="ar">العربية</option>
    </select>
  </main>
</template>
```

English catalogue (generated from `messages.ts` by `formatjs extract`):

```json
{
  "app.title": "Lockr",
  "vault.greeting": "Welcome back, {name}.",
  "vault.items.count": "{count, plural, =0 {No items} one {# item} other {# items}}"
}
```

Arabic catalogue, with all six CLDR categories:

```json
{
  "app.title": "لوكر",
  "vault.greeting": "مرحبًا بعودتك، {name}.",
  "vault.items.count": "{count, plural, zero {لا عناصر} one {عنصر واحد} two {عنصران} few {# عناصر} many {# عنصرًا} other {# عنصر}}"
}
```

The extraction source is a normal TypeScript module, not an SFC template:

```ts
// src/i18n/messages.ts
import { defineMessages } from '@formatjs/intl'

export const messages = defineMessages<{
  appTitle: Record<never, never>
  vaultGreeting: { readonly name: string }
  vaultItemCount: { readonly count: number | bigint }
}>({
  appTitle: {
    id: 'app.title',
    defaultMessage: 'Lockr',
    description: 'Product name shown in the window title',
  },
  vaultGreeting: {
    id: 'vault.greeting',
    defaultMessage: 'Welcome back, {name}.',
    description: 'Greeting above the vault list',
  },
  vaultItemCount: {
    id: 'vault.items.count',
    defaultMessage: '{count, plural, =0 {No items} one {# item} other {# items}}',
    description: 'Number of items in the open vault',
  },
})
```

Why put messages in `.ts` rather than inline in the template? Vue treats `}}` as the end of a template interpolation. FormatJS documents this exact collision and recommends writing `} }` with a space ([Vue Intl caveats](https://formatjs.github.io/docs/vue-intl)). I reproduced it: an inline `$formatMessage` with an ICU message ending in `}}` fails extraction with `Unterminated string constant`; adding a space fixes it. Descriptor modules avoid the issue entirely and make messages reviewable.

## 7. Bundle size and performance

Measured with `esbuild@0.25.0` (`bundle`, `minify`, `format=esm`, `platform=browser`, Vue external), gzip level 9. These are library deltas, not full-app totals.

| Entry | min | gzip | Note |
| --- | ---: | ---: | --- |
| `intl-messageformat` (string messages) | 34.0 KB | **10.1 KB** | parser + formatter |
| `@formatjs/intl` (string messages) | 46.1 KB | **13.3 KB** | `createIntl` + all formatters |
| `vue-intl` plugin | 46.9 KB | **13.5 KB** | `@formatjs/intl` + Vue glue |
| `@formatjs/intl` (pre-parsed AST) | 19.7 KB | **6.0 KB** | parser dropped |
| `intl-messageformat` (pre-parsed AST) | 7.6 KB | **2.7 KB** | parser dropped |
| `vue-i18n` production runtime (flags set) | 41.8 KB | **15.9 KB** | runtime-only build |
| `vue-i18n` + ICU compiler (memoized) | 106.6 KB | **34.6 KB** | 2.6× the 13.3 KB FormatJS core |

If the app keeps string catalogues, the parser is included and the first format of each message costs a parse. If catalogues are precompiled with `formatjs compile --ast`, the runtime can drop the parser via a Vite alias to `@formatjs/icu-messageformat-parser/no-parser.js`. At that point `@formatjs/intl` is 6.0 KB gzip. Two caveats: the parser-free path only works if runtime descriptors do **not** carry a string `defaultMessage` (keep defaults in `messages.ts` for extraction, not in the runtime lookup); and `formatjs verify` expects string catalogues, so keep AST output in a separate `compiled/` directory. Start with string catalogues for authoring simplicity; add AST only if profiling justifies it. For a password manager's message volume, string parsing is not the bottleneck.

Indicative microbenchmark (Node 24, Windows, same plural message, 300k iterations after warm-up):

| Path | ops/s | µs/op |
| --- | ---: | ---: |
| `IntlMessageFormat` instance reused | 450k–510k | ~2 |
| `@formatjs/intl.formatMessage` | 283k–309k | ~3.3 |
| `vue-i18n` native pipe | 128k–141k | ~7.5 |
| `vue-i18n` + ICU compiler, **no** memoization | ~15.6k | ~64 |
| `vue-i18n` + ICU compiler, memoized | ~98k | ~10 |

The last row is the important one: the vue-i18n custom compiler is called on every `t()` unless you add a cache. The docs hint at this ("tune your message compiler performance more with your cache strategy or also memoization"). A memoized compiler is usable, but it is still slower than native vue-i18n and far slower than calling FormatJS directly. FormatJS's own benchmark reports the same shape: cold complex message ~12.8k ops/s, pre-parsed ~719k ops/s, cached complex message ~154k ops/s ([intl-messageformat benchmark](https://formatjs.github.io/docs/intl-messageformat/)).

## 8. `Intl.PluralRules` in the three Tauri WebViews

ICU plural/selectordinal selection ultimately calls `Intl.PluralRules`. Availability is not a problem on the supported Tauri 2 targets:

| Platform | WebView | Minimum relevant version | `Intl.PluralRules` |
| --- | --- | --- | --- |
| Windows | WebView2 (Chromium, evergreen) | Chromium 63+ | yes since Chrome 63 |
| macOS | WKWebView | Tauri 2 requires macOS 10.15+; that ships Safari 13.0.x | yes since Safari 13 |
| Linux | WebKitGTK 4.1 | Ubuntu 22.04 ships webkitgtk 2.36 (WebKit 614, Safari 16 equivalent) | yes; well above Safari 13 |

Sources: [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) (macOS Catalina 10.15+; Linux `libwebkit2gtk-4.1-dev`), [Tauri WebView versions](https://v2.tauri.app/reference/webview-versions/) (WebView2 is evergreen Chromium; Ubuntu 22.04 = webkitgtk 2.36), [MDN BCD for `Intl.PluralRules`](https://github.com/mdn/browser-compat-data/blob/main/javascript/builtins/Intl/PluralRules.json) (Chrome 63, Safari 13), and [V8's `Intl.PluralRules` announcement](https://v8.dev/features/intl-pluralrules) (including `{ type: 'ordinal' }`). The ordinal `type` was part of the original API, so `selectordinal` should work without a polyfill. Note that BCD's `options` row (Chrome 106 / Safari 15.4) tracks the later NumberFormat-derived options such as `notation` and `roundingMode`, not the original `type`; add a boot assertion (`new Intl.PluralRules('en', { type: 'ordinal' }).select(1) === 'one'`) if you want to turn that assumption into a hard check.

Residual risk: WebKitGTK data/version varies by distro. Add one smoke test per platform that formats an Arabic plural and an English `selectordinal` at startup, and fail the release if the result is wrong. If a target older than Safari 13 ever appears, import `@formatjs/intl-pluralrules/polyfill-force.js` plus the needed `locale-data/*.js`; do not add it pre-emptively, because it costs more than the entire AST-only runtime.

## 9. Gain/loss versus `vue-i18n`

### Gains

- **One standard syntax** for translators and TMS: ICU MessageFormat, not a Vue-specific pipe dialect.
- **Full feature set**: `plural`, `select`, `selectordinal`, nested messages, `offset`, `#`, number/date skeletons, escaped apostrophes, Arabic's six categories.
- **Correct CLDR selection** through `Intl.PluralRules`, not positional pipe indices.
- **Smaller runtime**: 13.3 KB gzip for `@formatjs/intl` strings, or 6.0 KB with pre-parsed AST, versus 15.9 KB for vue-i18n's runtime-only build.
- **Faster hot path**: ~3.3 µs per `formatMessage` versus ~7.5 µs for vue-i18n's native pipe and ~10 µs for a memoized ICU compiler.
- **Typed keys and values**: `keyof typeof en` for IDs, `FormatjsIntl.MessageArguments` for value contracts, or `defineMessage<V>` for descriptor contracts; `eslint-plugin-formatjs` can generate and refresh the generics.
- **Strong CI**: `formatjs extract` reads `.vue` and `.ts`; `formatjs verify` checks missing/extra keys and structural equality; `formatjs compile --ast` precompiles; `eslint-plugin-formatjs` validates ICU in `.vue`.
- **No `eval`/CSP issue** in the parser.

### Losses

- **No `vue-i18n` ecosystem**: no `<i18n-t>` component interpolation, `<i18n>` SFC blocks, `@intlify/unplugin-vue-i18n` precompilation, vue-i18n devtools, message functions, linked messages (`@:key`), `v-t` directive, or `te`/`tm` APIs.
- **You write the reactive layer**. `vue-intl` does not switch locale reactively; the composable above is ~60 lines. This is a one-time cost, not ongoing complexity.
- **No built-in locale fallback chain**. `createIntl` falls back to `defaultMessage`/id, not to another catalogue. Merge `en` under the target catalogue (`{ ...en, ...ar }`) or implement a per-key lookup. CI parity is still required.
- **Rich text is different**. FormatJS uses ICU tags (`<b>...</b>`) with handler functions, not Vue slots/components. Plain `{{ t(...) }}` output is a string; use `v-html` only for trusted catalogues, or build a VNode-producing wrapper if inline components are needed.
- **Extraction needs descriptors**. `formatjs extract` extracts `defaultMessage` descriptors, not bare `t('key')` strings. Keep `messages.ts` as the source of IDs/defaults/descriptions; the flat `en.json` is generated.
- **Catalogue shape changes** from nested vue-i18n objects to flat key→ICU strings. This is simpler for parity but loses nested namespaces; use dotted key prefixes.
- **Plural authoring is stricter**. Every locale must carry the CLDR categories that locale actually selects; `formatjs verify` does not check this (see §10).
- **ESLint recommended preset is not usable as-is**: it blocklists `selectordinal` and non-gender `select` (see §10).

## 10. Consequences for catalogue layout, plural authoring, and CI

### Catalogue layout

Use one flat JSON file per locale under `src/i18n/locales/`:

```text
src/i18n/
  messages.ts          # IDs, defaultMessage, description (extraction source)
  index.ts             # createIntl + provide/inject + t()
  formatjs.d.ts        # optional global key/value registry
  locales/
    en.json            # generated by formatjs extract
    ar.json            # translated
  compiled/            # optional, generated by formatjs compile --ast
    en.json
    ar.json
```

- Keys are stable dotted IDs (`vault.items.count`), not content hashes. Explicit IDs keep typed keys stable when English copy changes.
- `messages.ts` is the translator-context source; `en.json` is generated from it.
- `formatjs extract` with `--format simple` produces flat `id: message` JSON; descriptions stay in `messages.ts`. If the TMS needs descriptions in the handoff, extract with the default descriptor format and compile to the flat runtime format afterward.
- Keep ICU strings on one line in JSON, or use a YAML authoring file plus a small flatten step. `formatjs verify` and `formatjs compile` read JSON; there is no YAML multi-line ICU in this pipeline.

### Plural authoring

- Author every category that the locale's CLDR rules can select. Use `new Intl.PluralRules(locale).resolvedOptions().pluralCategories` as the source of truth: `en` → `one, other`; `ar` → `zero, one, two, few, many, other`; `ru`/`pl` → `one, few, many, other`; `ja` → `other`.
- For ordinals, use `new Intl.PluralRules(locale, { type: 'ordinal' }).resolvedOptions().pluralCategories`.
- `other` is mandatory on `plural`, `select`, and `selectordinal`; the parser rejects messages without it.
- Use `#` for the count inside plural branches, not `{count}`. `formatjs/prefer-pound-in-plural` enforces this.
- Do not use `=1` where `one` is meant; `one` can match 21, 31, etc. in some locales.
- Avoid `offset` unless the wording truly needs it; `formatjs/no-offset` can enforce that.

### CI tooling

Tested commands:

```jsonc
{
  "scripts": {
    "i18n:extract": "formatjs extract \"src/**/*.{ts,vue}\" --out-file src/i18n/locales/en.json --format simple",
    "i18n:compile": "formatjs compile-folder src/i18n/locales src/i18n/compiled --ast --format simple",
    "i18n:verify": "formatjs verify \"src/i18n/locales/*.json\" --source-locale en --missing-keys --extra-keys --structural-equality",
    "i18n:check": "yarn i18n:extract && git diff --exit-code src/i18n/locales/en.json && yarn i18n:verify"
  }
}
```

- `extract` reads `.vue` and `.ts`; I verified it extracts `defineMessages` from a `.ts` module and `$formatMessage` from an SFC template. The SFC form needs the `} }` spacing workaround; the `.ts` descriptor form does not.
- `verify --missing-keys` catches absent keys; `--extra-keys` catches obsolete keys; `--structural-equality` catches placeholder/variable mismatch (e.g. `{name}` translated as `{nom}`). All three were verified.
- **`verify` does not check plural-category completeness.** I removed `two` from an Arabic message and `--structural-equality` still passed. Add a small script:

```js
// scripts/check-plural-categories.mjs
import { readFileSync, readdirSync } from 'node:fs'
import { parse, TYPE } from '@formatjs/icu-messageformat-parser'

const dir = process.argv[2] ?? 'src/i18n/locales'
const locales = ['en', 'ar'] // or read from config
const errors = []

function walk(nodes, locale, key) {
  for (const n of nodes) {
    if (n.type === TYPE.plural) {
      const need = new Intl.PluralRules(locale, {
        type: n.pluralType,
      }).resolvedOptions().pluralCategories
      const missing = need.filter((c) => !(c in n.options))
      if (missing.length) {
        errors.push(`${locale}/${key}: missing ${missing.join(', ')} for {${n.value}, ${n.pluralType}}`)
      }
      for (const branch of Object.values(n.options)) walk(branch.value, locale, key)
    } else if (n.type === TYPE.select) {
      for (const branch of Object.values(n.options)) walk(branch.value, locale, key)
    } else if (n.type === TYPE.tag) {
      walk(n.children, locale, key)
    }
  }
}

for (const locale of locales) {
  const catalog = JSON.parse(readFileSync(`${dir}/${locale}.json`, 'utf8'))
  for (const [key, message] of Object.entries(catalog)) {
    if (typeof message === 'string') walk(parse(message), locale, key)
  }
}

if (errors.length) {
  console.error(errors.join('\n'))
  process.exit(1)
}
```

I ran this against a complete Arabic catalogue (`plural categories OK`) and a catalogue with `two` removed (`ar/vault.items.count: missing two for {count, cardinal}`). Add it to `i18n:check`.

### ESLint

The repo has no ESLint yet. Adopt flat config with ESLint 10, `vue-eslint-parser`, and `@typescript-eslint/parser`:

```js
import formatjs from 'eslint-plugin-formatjs'
import vueParser from 'vue-eslint-parser'
import tsParser from '@typescript-eslint/parser'

export default [
  {
    files: ['**/*.{ts,vue}'],
    languageOptions: {
      parser: vueParser,
      parserOptions: { parser: tsParser, ecmaVersion: 'latest', sourceType: 'module' },
    },
    plugins: { formatjs },
    rules: {
      // Do NOT spread formatjs.configs.recommended: its blocklist-elements
      // forbids selectordinal and non-gender select.
      'formatjs/blocklist-elements': 'off',
      'formatjs/no-invalid-icu': 'error',
      'formatjs/enforce-plural-rules': ['error', { one: true, other: true }],
      'formatjs/no-missing-icu-plural-one-placeholders': 'error',
      'formatjs/prefer-pound-in-plural': 'error',
      'formatjs/enforce-message-types': ['error', { generateTypes: true }],
    },
  },
]
```

Important gotchas, both verified:

1. **`formatjs.configs.recommended` blocks the features this ticket requires.** Its `blocklist-elements` is configured to block `selectordinal` and to allow `select` only for `gender` with `male/female/other`. Running it on a valid `selectordinal` message reports `selectordinal element is blocklisted`; on a valid `select` message reports `select element is blocklisted`. Either do not use the preset or override `blocklist-elements: 'off'`.
2. **`enforce-message-types` is not in the presets.** Enable it explicitly with `generateTypes: true` to get `defineMessage<{ readonly count: number | bigint }>` contracts. It works with `defineMessage`/`defineMessages` from `@formatjs/intl`; it does not advertise `vue-intl` as a `moduleSource`.

The Intlify ESLint plugin is not a substitute: it parses vue-i18n's word/pipe syntax, not ICU. `vue-i18n-extract` is unmaintained (last publish 2022-05-26), and `@intlify/unplugin-vue-i18n` is actively harmful here because its precompiler misreads ICU.

## 11. Risks and open questions

1. **`formatjs verify` is not a plural-category linter.** The custom script above is required; otherwise a translator can ship an Arabic catalogue missing `two` and CI will pass.
2. **ESLint preset trap.** Do not add `formatjs.configs.recommended` without overriding `blocklist-elements`; it forbids `selectordinal` and general `select`.
3. **`vue-intl` is not reactive.** If the team wants the official plugin, budget for a keyed provider remount or a wrapper; the composable above is the simpler path.
4. **SFC inline ICU has a `}}` collision.** Prefer descriptor modules. If messages must live in templates, write `} }` and add an extraction test.
5. **Rich text / component interpolation.** FormatJS tags return strings by default. If the UI needs inline Vue components inside messages, plan a VNode-producing wrapper (`createIntl<VNode>`) rather than assuming `<i18n-t>` parity.
6. **Per-key fallback.** Merge English under the target catalogue or implement a lookup; do not rely on `defaultLocale` to fall back across catalogues.
7. **Windows CI for `@formatjs/cli`.** The CLI prefers an optional native binding and falls back to WASI (Node 20.19/22.12+). Verify `formatjs extract` in the actual CI image; if the native binding is skipped, set `FORMATJS_FORCE_WASI=1` or upgrade Node.
8. **ESM-only runtime.** `intl-messageformat@12` and `@formatjs/intl@6` are ESM. Vite 6 is fine; any Node script that imports them must be ESM (`.mjs` or `"type": "module"`).
9. **WebKitGTK variance.** The minimum supported stack has `Intl.PluralRules`, but Linux distro WebKit builds vary. Add the per-platform smoke test in §8.
10. **Catalogue volume.** Flat JSON with dotted keys is simple, but a large catalogue benefits from a generated key union and maybe per-feature files merged by a script. Decide the split before the catalogue grows.

## 12. Sources

Primary sources used:

- Ticket #125: <https://github.com/DylanAlmond/lockr/issues/125>
- FormatJS ICU syntax: <https://formatjs.github.io/docs/core-concepts/icu-syntax>
- `intl-messageformat` API, benchmark, escaping: <https://formatjs.github.io/docs/intl-messageformat/>
- `@formatjs/intl` API and typed messages: <https://formatjs.github.io/docs/intl>
- FormatJS Vue binding and caveats: <https://formatjs.github.io/docs/vue-intl>
- FormatJS CLI (`extract`, `verify`, `compile --ast`): <https://formatjs.github.io/docs/tooling/cli>
- FormatJS ESLint plugin and rule list: <https://formatjs.github.io/docs/tooling/linter>
- FormatJS runtime requirements: <https://formatjs.github.io/docs/guides/runtime-requirements>
- `intl-messageformat` changelog (v12 typed contracts, TS 5.4): <https://github.com/formatjs/formatjs/blob/main/packages/intl-messageformat/CHANGELOG.md>
- `vue-intl` plugin source: <https://github.com/formatjs/formatjs/blob/main/packages/vue-intl/plugin.ts>
- vue-i18n message syntax: <https://vue-i18n.intlify.dev/guide/essentials/syntax.html>
- vue-i18n pluralization: <https://vue-i18n.intlify.dev/guide/essentials/pluralization.html>
- vue-i18n custom message format (experimental): <https://vue-i18n.intlify.dev/guide/advanced/format.html>
- vue-i18n optimization/JIT: <https://vue-i18n.intlify.dev/guide/advanced/optimization.html>
- Intlify unplugin precompilation: <https://github.com/intlify/bundle-tools/tree/main/packages/unplugin-vue-i18n>
- Lingui Vue (alternative): <https://lingui.dev/ref/vue>
- MDN browser-compat data for `Intl.PluralRules`: <https://github.com/mdn/browser-compat-data/blob/main/javascript/builtins/Intl/PluralRules.json>
- V8 `Intl.PluralRules` (ordinal support): <https://v8.dev/features/intl-pluralrules>
- Tauri 2 prerequisites (macOS 10.15+, webkit2gtk 4.1): <https://v2.tauri.app/start/prerequisites/>
- Tauri WebView versions: <https://v2.tauri.app/reference/webview-versions/>
- npm registry metadata for versions/publish dates: `intl-messageformat@12.2.1`, `@formatjs/intl@6.2.1`, `vue-i18n@11.4.25`, `vue-intl@8.1.8`, `@intlify/*`, `@lingui/vue@6.12.0`, `vue-i18n-extract@2.0.7`.

## Appendix: how the claims were verified

A throwaway experiment outside the repo (`%TEMP%\opencode\icu-experiment`) installed the candidate packages and ran:

- ICU golden cases: named interpolation, English plural, Arabic plural for 0/1/2/3/11/100, English `selectordinal`, nested `select` + `plural`, escaped apostrophes (`This '{isn''t}' obvious`, `I '<'3 cats`), number skeleton, date format.
- `@formatjs/intl` `createIntl` with a shared `createIntlCache()`.
- `vue-i18n` native compiler against the same ICU strings (throws), native pipe plural against Arabic (wrong categories), and `messageCompiler` + `intl-messageformat` (works, but linked messages literal and compiler called per `t()`).
- `@intlify/message-compiler` `baseCompile` against ICU (silently misparses).
- `esbuild` bundle measurements and a 300k-iteration microbenchmark.
- `formatjs extract`/`verify`/`compile --ast` against a sample `.vue` + `.ts` project, including the `}}` caveat.
- `eslint-plugin-formatjs` on `.vue`/`.ts`, including the `recommended` blocklist behavior.
- TypeScript 5.6.3 `tsc --noEmit` checks for typed keys, wrong keys, and wrong value types.

No experiment files or `node_modules` were committed.
