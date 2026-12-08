# ADR-0004: ICU4X folding for search

- **Status:** Proposed
- **Date:** 2026-12-06
- **Deciders:** DylanAlmond

## Context

Vault search lowercases every searchable field and the query, then uses `str::contains`. That is case-insensitive for simple Latin text but misses accent-free queries (`cafe` versus `café`), does not treat ligatures or other decimal digit systems, and is not a coherent multilingual rule. The product requirement is accent- and case-insensitive, locale-independent substring matching over user content.

An ICU collator is the obvious Unicode answer, but ICU4X exposes no substring or collation-element API (only whole-string compare and sort keys), and pulling collation data costs roughly 1.2 MiB. Search also does not need ordering: results sort by `updated_at`.

## Decision

Fold both query and fields through a fixed pipeline, then substring-match:

1. NFKD normalisation (`icu_normalizer`).
2. Full, locale-independent case fold (`icu_casemap`).
3. Strip combining marks (`M*`) and all format characters (`Cf`) (`icu_properties`).
4. Apply small fixed tables: `ı -> i`; `œ -> oe`, `æ -> ae`; Arabic-Indic and Extended Arabic-Indic digits to ASCII; hiragana to katakana.
5. `folded_field.contains(&folded_query)`.

Use `compiled_data` so the pipeline is infallible and adds no runtime data file. Fold the query once per `get_all_items` and fields at query time; do not cache folded text. Include tags in the searched fields; keep the tag chip filter exact.

## Consequences

- Measured cost is about 1.5 microseconds per fold, 2.8 ms for 1,000 items x 4 fields; binary size grows about 145 KiB raw / 57 KiB deflated.
- Search is identical in every UI language and needs no locale parameter.
- Deliberate equivalences: `İ/ı/I/i` all match `i`; `ß/ẞ -> ss`; Arabic hamza folds to alef; Cyrillic `й -> и`; `が` and `か` both match; joiners and bidi marks are ignored.
- No cache means repeated keystrokes re-fold fields. If the performance budget is exceeded, the first fix is a debounced input, not a plaintext cache; a future cache must use `Zeroizing` and invalidate on mutation.
- Match highlighting is out of scope because folding changes offsets.
- No fuzzy matching, stemming or ranking.

## Alternatives considered

- **`icu_collator` at primary strength**: correct equality, no substring API, about 1.2 MiB.
- **Keep `to_lowercase` + `contains`**: fails the multilingual requirement.
- **Cache folded fields at decrypt/save**: faster repeats, duplicates derived plaintext and needs invalidation.
- **Tokenised full-text search** (FTS-style): changes matching semantics (word boundaries, stemming) and is heavier than the need.
