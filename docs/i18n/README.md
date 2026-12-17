# Translation guide

Lockr is a local-first password manager, so translation mistakes can cause dangerous actions
(deleting a vault or item, revealing or copying a secret). This guide is the contribution and
review contract for the catalogues in `src/i18n/locales/`.

- Terminology and approved/forbidden terms: [translation-glossary.md](translation-glossary.md)
- Architecture and implementation plan: [plan.md](plan.md) and [ADR-0004](../adr/0004-formatjs-icu-message-runtime.md)
- Visual and oldest-platform release QA: [qa-checklist.md](qa-checklist.md)
- Propose a new locale with the [locale issue form](../../.github/ISSUE_TEMPLATE/i18n-locale.yml)

## Where translations live

- English is the source locale (`en-GB`). Its flat catalogue `src/i18n/locales/en-GB.json` is
  generated from the typed descriptors in `src/i18n/messages/` by `yarn i18n:extract` and is
  committed. Never hand-edit `en-GB.json`; edit the descriptor and re-extract.
- Each other locale is a flat `id -> ICU MessageFormat string` JSON file beside it, for example
  `src/i18n/locales/de.json`. Files must be valid JSON, sorted by message ID, two-space indented,
  one message per line with a trailing LF newline.
- `src/i18n/locales.ts` is the single registry: `tag` (BCP-47), `dir` (`ltr` or `rtl`), `status`
  (`source`, `reviewed`, `beta`, `draft`), and for reviewed locales `reviewedBy` and `reviewedAt`.
  Every catalogue file has a registry entry and every registry entry has a catalogue file (the
  dev-only generated `en-XA.json` pseudo-locale is exempt).
- Message keys are identifiers. Never derive a key from English text or rename one casually; see
  [Key stability](#key-stability).

## Locale statuses

`status` is `source | reviewed | beta | draft`. Only `source`, `reviewed` and `beta` are
selectable; `draft` is never selectable at runtime (`isSelectableStatus` filters it out of the
switcher and loader).

| Status | Selectable | Label in switcher | Completeness and CI | Review fields |
| --- | --- | --- | --- | --- |
| `source` | yes | none | `en-GB` only; complete, authoritative, never shipped partial; generated from descriptors | absent |
| `reviewed` | yes | none | No missing or extra keys; parity, tags/placeholders/plurals, glossary and full review checklist pass; critical keys human-reviewed | `reviewedBy` and `reviewedAt` required |
| `beta` | yes | visible **Beta** label | Every critical key present; non-critical gaps fall back to English and are reported by CI, not failed; machine-drafted copy allowed | absent |
| `draft` | no | none | In progress; may have missing keys (reported as notes, not failures); extra keys still fail; file must still parse and obey parity/format rules | absent |

The launch set ships `en-GB` (`source`, ltr), `de` (`beta`, ltr), `es` (`beta`, ltr) and `ar`
(`beta`, rtl). Their committed catalogues in `src/i18n/locales/` are complete for every key at
launch, so no launch locale has missing or extra keys; the registry entries leave `reviewedBy` and
`reviewedAt` unset until a human review promotes them to `reviewed`. The switcher lists the
selectable entries in registry order by autonym and shows a visible translated Beta label for
`beta` locales. Arabic (`ar`) is the launch right-to-left locale. A draft locale may exist as a
registry entry plus catalogue file excluded from the runtime, or live only on a PR branch. Beta
locales ship unreviewed behind the visible Beta label; the first review effort for each beta locale
prioritises critical keys. Promotion is `draft -> beta -> reviewed`.

## Critical keys

Critical keys are the strings that can cause dangerous actions or misrepresent a security state:

- `error.auth.*`
- `error.validation.*`
- `modal.delete*`
- `action.copy*`
- `action.reveal*`
- any descriptor whose `description` starts with `CRITICAL:`

The descriptor description is the source of truth for the `CRITICAL:` marker; descriptors and
`scripts/i18n-check.mjs` define the exact list.

Rules:

1. Every selectable locale (`beta` and `reviewed`) must **contain** every critical key. Missing
   critical keys fail `yarn i18n:check` and CI.
2. Human review of critical copy is required for `reviewed`, not for `beta`. A beta locale may ship
   machine-drafted critical copy behind the Beta label.
3. Adding a new critical key requires it in every selectable locale in the same PR. If a `reviewed`
   locale cannot get its translation human-reviewed in time, that locale moves to `beta` in the same
   PR rather than shipping an unreviewed critical string silently.
4. Non-critical additions may land with English fallback. CI reports the gaps and tracks them; the
   locale stays selectable.
5. Extra keys always fail, and removing a key removes it from every catalogue in the same PR.

## What "reviewed" means

A locale is `reviewed` only when all of the following are true:

- Complete at review time: no missing keys and no extra keys.
- Placeholder names and types, rich-text tag sets and plural categories match the source locale.
- Terminology follows the approved [translation glossary](translation-glossary.md); the
  do-not-translate list is respected.
- Every critical key was translated or reviewed line by line by a human, not merely machine-drafted.
- Spot-checked in the running app, including long strings and RTL layout where applicable.
- A named reviewer (a maintainer or a delegated native/professional speaker) signed off.

Record the sign-off on the registry entry:

```ts
{
  tag: 'de',
  dir: 'ltr',
  status: 'reviewed',
  reviewedBy: ['DylanAlmond', '<reviewer>'],
  reviewedAt: '2026-12-06',
}
```

`reviewedBy` and `reviewedAt` are absent for `source`, `beta` and `draft` locales. They are updated
on every subsequent review that changes critical copy. A glossary change requires re-review of the
messages that use the changed term; record the glossary version reviewed in the PR review/notes. The
current glossary version is recorded at the top of
[translation-glossary.md](translation-glossary.md).

## Contributor flow

1. **Proposal:** open an `[i18n] <language>` issue using the
   [locale issue form](../../.github/ISSUE_TEMPLATE/i18n-locale.yml). It captures the autonym,
   BCP-47 tag, direction, target status, reviewer availability and maintenance commitment. A
   maintainer labels it `i18n`, confirms the direction and approves the proposal.
2. **Scaffold:** from the repository root run
   `yarn i18n:new <tag> --dir ltr|rtl` (for example `yarn i18n:new fr --dir ltr`). The script copies
   `src/i18n/locales/en-GB.json` to `src/i18n/locales/<tag>.json` as sorted LF JSON and appends a
   `draft` registry entry (`tag`, `dir`, `status: 'draft'`). It refuses an existing tag or catalogue
   file, validates the BCP-47 tag and direction, and keeps registry/file agreement. Draft locales are
   not selectable.
3. **Translate:** keep one locale per PR. Contributors edit only their locale catalogue file;
   changes to English copy, descriptors or other locales go in a separate PR. The first PR may be
   large but is purely additive. Use branch name `i18n/<tag>` and follow the repository's existing
   commit conventions.
4. **CI:** `yarn i18n:check` and the compliance workflow enforce catalogue syntax, placeholders,
   tags, plural categories, critical-key presence, registry/file agreement, extra keys and DCO
   sign-off. `yarn lint`, `yarn build`, `yarn i18n:pseudo` and the test suites must pass.
5. **Review:** a maintainer, plus an optional native/professional reviewer, checks the checklist
   below. Only the maintainer sets `status` (`draft -> beta -> reviewed`) and records the review
   fields in the same PR.
6. **Corrections:** open a PR against the locale file. Corrections to critical copy are re-reviewed
   and update `reviewedAt`; non-critical corrections do not require a full re-review.
7. **Promotion:** `beta -> reviewed` requires full parity, human review of all critical keys, the
   glossary followed, and a running-app spot-check. A `reviewed` locale with any missing key fails
   CI and must be completed or demoted to `beta` in the same PR.
8. **Agents:** automated contributors follow `AGENTS.md` as well: `gh issue develop` linked to the
   issue, Development links, PR consent rules and the PR template.

`beta` locales show a visible Beta label in the locale switcher. The switcher test asserts that the
label appears for beta locales and that draft locales are not offered.

## Key stability

- Keys are immutable identifiers, never derived from English text. Adding a locale does not renumber
  or restructure existing keys.
- **Rename or delete migration:** update the descriptors and `en-GB` extraction **and every catalogue
  in the same PR**. Run `yarn i18n:extract` and `yarn i18n:check`; extra keys fail CI, so a stale ID
  cannot remain in any locale. FormatJS has no alias mechanism and none will be built for this
  effort: **no aliases** and no keeping old IDs as aliases for a release. If a rename changes critical
  copy in a `reviewed` locale, that locale needs human re-review and an updated `reviewedAt`, or
  moves to `beta` in the same PR.
- **New non-critical key:** lands in `en-GB`; other locales may fall back to English until
  translated, and CI reports the missing-key gaps.
- **New critical key:** must be present in every selectable locale in the same PR; `reviewed`
  locales need human review or demotion to `beta`.
- **Removing a key:** remove it from every catalogue and the descriptors in the same PR.
- English IDs are flat dotted lowerCamel segments grouped by domain; error IDs are exactly
  `error.<code>` from the error contract. Labels interpolated into larger sentences are passed as ICU
  values, never concatenated, so a key's text can change without changing its ID.

## Machine translation

Machine translation may produce drafts for any message. It is allowed for initial `beta` catalogues
behind the Beta label, but it never satisfies `reviewed`: for critical copy, machine output must be
treated as a draft until a human has reviewed it line by line against the
[translation glossary](translation-glossary.md). Non-critical machine-drafted text in a `reviewed`
locale still needs human review as part of the full completeness checklist. Do not mark a locale
`reviewed` or set `reviewedBy`/`reviewedAt` on the basis of machine translation alone.

When a glossary term changes, bump the glossary version, re-review the messages that use that term,
and record which glossary version was reviewed.

## Glossary and do-not-translate list

The approved terms per locale, forbidden variants and the shared do-not-translate list live in
[translation-glossary.md](translation-glossary.md). In particular, never translate:

- the product name `Lockr`;
- field keys and wire tags/identifiers such as `password`, `card_number`, `security_code`, `pin`,
  `account`, `card`, `note` or `identity` (the localizable `field.*` labels are translated normally,
  but the identifiers themselves are not);
- brand names such as `Visa` or `Mastercard`;
- message IDs, error-code identifiers, placeholder names, ICU syntax, allowlisted tags
  (`<strong>`, `<b>`, `<bdi>`, `<em>`, `<code>`) or the identifier-like card expiry format `MM/YYYY`.

Use the vocabulary in the root [GLOSSARY.md](../../GLOSSARY.md): **vault**, **item**, **item kind**,
**field key**, **secret field**, **safe view**. In particular, the generic thing stored in a vault is
an **item**; **account** names only the login item kind.

## DCO, licence and credit

Catalogue PRs require a Developer Certificate of Origin (DCO) `Signed-off-by:` trailer on every
commit in the PR. Sign commits with `git commit -s` (or add the trailer by hand) in the form:

```text
Signed-off-by: Your Name <you@example.com>
```

The sign-off certifies that you have the right to submit the contribution under the repository's
licence and contribution terms (see [LICENSE](../../LICENSE)); contributions are submitted under
those terms. The DCO is the [Developer Certificate of Origin 1.1](https://developercertificate.org/).

CI runs `scripts/dco-check.mjs` on pull requests that touch `src/i18n/locales/**`: every commit in
the PR range must carry a valid `Signed-off-by:` trailer. To run it locally:

```bash
node scripts/dco-check.mjs --base origin/main
```

`--base` and `--head` select the commit range (`--head` defaults to `HEAD`). With no `--base`
provided, the script skips gracefully with a note so local runs without a base ref do not fail.

Contributors and reviewers are credited in the registry (`reviewedBy`) and/or these workflow docs.
There are no in-app credits in this effort. This policy is a recommendation, not legal advice; the
DCO text can be reviewed by counsel before the first external contribution.

## Local checks

```bash
yarn i18n:new <tag> --dir ltr|rtl   # scaffold a draft locale
yarn i18n:extract                   # regenerate en-GB.json from descriptors
yarn i18n:check                     # extract drift, formatjs verify, full catalogue checks
yarn i18n:verify                    # formatjs verify alias for existing catalogues
yarn i18n:copy                      # hardcoded-copy and String(e) source audit
yarn i18n:pseudo                    # generate dev-only en-XA.json smoke test
yarn rtl:check                      # physical-property and :dir() guard
yarn lint                           # ESLint; formatjs rules are errors
yarn test
yarn build
yarn test:compliance                # static compliance checks (requires a prior build)
cargo test --manifest-path src-tauri/Cargo.toml
```

`yarn i18n:copy` scans every `src/**/*.{ts,vue}` file for static template text (letters in any
Unicode script, including Arabic, Hebrew and CJK), text-bearing attributes (`aria-label`,
`placeholder`, `title`, `alt`, `label`, `hint` and descriptive ARIA text), prose-like
script/template literals and `String(e)` stringification. The only exempt
sources are `src/seed.ts` (demo fixture content), `src/support-gate.ts` (the static English Linux
unsupported screen required by #160), descriptor modules (`src/i18n/messages/**`,
`src/i18n/errors.ts`) and generated catalogues. It is also enforced as the
`static:source-i18n-copy` compliance check and by `tests/i18n/final-qa.test.ts`.

`yarn i18n:check` validates:

- catalogue JSON syntax, flat shape, sorted keys and canonical formatting;
- ICU parse validity, placeholder/argument names and types, rich-text tag allowlist/parity;
- plural/select/selectordinal category completeness for the locale's CLDR rules and `other`;
- registry/file agreement, valid BCP-47 tags, valid `status`/`dir`, review fields only on `reviewed`
  locales and only `en-GB` as `source`;
- extra keys fail everywhere; critical-key presence in every selectable locale; `reviewed` locales
  fail on any missing key; missing non-critical keys for `beta`/`draft` are reported as notes;
- `ERROR_MESSAGES` covers every `ErrorCode` with an `error.<code>` descriptor and `en-GB` entry.

## Release QA

Final QA hardening is tracked in [qa-checklist.md](qa-checklist.md). Automated guards cover
extraction drift, registry/catalogue agreement, critical keys, error coverage, placeholder/tag/
plural parity, hardcoded copy and `String(e)`, physical-direction declarations, `:dir()` and icon
mirroring, plus the jsdom renderer suite and Rust search budget tests. The Arabic (`ar`) RTL and
`en-XA` pseudo-locale visual checklist and the oldest-platform manual pass on macOS 14,
Windows 10 22H2 and Ubuntu 22.04 remain human release sign-off steps with screenshots; the
checklist records the automated evidence and leaves those fields open until a real-platform pass
is recorded.

## Review checklist

- [ ] One locale per PR; only the locale catalogue (and, when promoting/correcting, registry review
      fields) changed; English/descriptor changes are separate.
- [ ] `yarn i18n:check`, `yarn i18n:copy`, `yarn rtl:check`, `yarn lint`, `yarn test`,
      `yarn test:compliance` (after `yarn build`) and `yarn i18n:pseudo` pass.
- [ ] Every commit has a `Signed-off-by:` trailer.
- [ ] Status and review fields match the table above; draft locales stay out of the switcher.
- [ ] All critical keys are present; for promotion to `reviewed`, every critical key was human
      translated or line-by-line reviewed against the glossary.
- [ ] Approved glossary terms used; forbidden variants and do-not-translate items avoided.
- [ ] Placeholders, tags, plurals and punctuation survive translation; no concatenated sentences.
- [ ] Running-app spot-check covers long strings and RTL layout where applicable; a named reviewer
      signed off and `reviewedAt` is recorded.
