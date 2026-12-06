# ICU4X collation and normalization for locale-aware search

Research for [#124](https://github.com/DylanAlmond/lockr/issues/124). Status: **decision-ready**.
Resolver branch: `research/icu4x-search`. No PR.

All version numbers, API signatures and sizes below were checked on 2026-12-06 against crates.io
metadata, docs.rs for the exact crate versions, the crate sources in the local Cargo registry, the
ICU4X GitHub repo, and a throwaway release-build experiment. Sources are listed in §15.

---

## TL;DR

**Do not add `icu_collator`.** Search needs *matching*, not ordering, and a collator only compares
whole strings — it has no substring API, and the request to add one ([#7944](https://github.com/unicode-org/icu4x/issues/7944))
is still an open issue. Linking the collator costs **~1.17 MiB** of release binary.

**Do add the three small components** used to build a folded search key:

| crate | version | features |
|---|---|---|
| `icu_normalizer` | `2.4.0` | `default-features = false, features = ["compiled_data"]` |
| `icu_casemap` | `2.4.0` | `default-features = false, features = ["compiled_data"]` |
| `icu_properties` | `2.4.0` | `default-features = false, features = ["compiled_data"]` |

Measured cost: **+145.5 KiB** raw (`+56.9 KiB` deflated), i.e. **8.2× cheaper than the collator**,
for a fully table-driven, locale-independent fold:

1. NFKD decompose (compatibility: ligatures, fullwidth, Arabic presentation forms, halfwidth kana)
2. full, locale-independent case fold (`ß → ss`, `İ → i̇`, `ς → σ`)
3. drop `General_Category = M*` (accents, Arabic harakat, dakuten) and `Cf` (RTL marks, ZWJ)

Then substring-match with `folded_field.contains(&folded_query)` — no segmenter, no collator, no
runtime data file, no fallible constructor. Fold at query time; do not cache keys (1,000 items ×
4 fields measures **2.8 ms** per keystroke with no cache, so caching is premature).

---

## 1. What the code does today

`VaultItem::search_text()` (`src-tauri/src/models.rs:142-183`) builds a `Vec<String>` of
`to_lowercase()`d copies of the display name plus kind-specific fields. `get_all_items`
(`src-tauri/src/vault_manager.rs:637-690`) lowercases the query once and keeps an item if any field
`contains` it.

Consequences today:

- Case-insensitive only. `cafe` does not find `Café`, `strasse` does not find `Straße`.
- Every query allocates a fresh lowercased copy of every searchable field of every item — so the
  current code is already **O(items × fields) allocations per keystroke**. Folding at query time
  does not regress this; it removes the `to_lowercase` copies and replaces them with one fold each.
- Sorting is by `updated_at`, so no collation order is required — matching only, as the ticket says.

## 2. Why the collator is the wrong tool here

### 2.1 It only compares whole strings

`icu_collator` 2.4.1 exposes exactly these comparison/key entry points on
`CollatorBorrowed` ([docs.rs](https://docs.rs/icu_collator/2.4.1/icu_collator/struct.CollatorBorrowed.html)):

```
compare, compare_utf8, compare_utf16, compare_latin1, compare_latin1_utf16,
write_sort_key_to, write_sort_key_utf8_to, write_sort_key_utf16_to
```

There is no `substring`, `find`, `prefix`, or collation-element iterator. The two issues that would
provide it are **open**:

- [#3171 Access to collation elements](https://github.com/unicode-org/icu4x/issues/3171) — open since
  2023-03-04.
- [#7944 Support a full search collation API](https://github.com/unicode-org/icu4x/issues/7944) —
  open since 2026-05-06, and in a related thread an ICU4X maintainer (hsivonen) argues *against*
  collator-based find-in-page: "Collator-based Find In Page would make Firefox slower… A better
  way forward here would be to define a locale-aware accent fold operation in the scalar value
  sequence domain" ([comment](https://github.com/unicode-org/icu4x/issues/3174#issuecomment-3945330064)).

That comment is, in effect, the design this report recommends.

### 2.2 Workarounds are worse than folding

- **Incremental collation-element iteration** would let you compare per element *if* collation
  elements were exposed; they are not ([#3171](https://github.com/unicode-org/icu4x/issues/3171)).
- **Sort-key prefix matching** cannot be repurposed for substring search. UCA sort keys are
  level-separated (all primary weights, then a level separator, then all secondary weights, …), so
  the key of a substring is not a contiguous byte range of the key of the containing string. On top
  of that, `write_sort_key_to` appends the UTF-8 NFD form "for breaking ties", so even prefix
  reasoning needs care.
- **Windowed comparison** (`collator.compare(&field[i..], query)`) needs grapheme-cluster
  boundaries (→ `icu_segmenter`) and is O(n·m) collator runs per field. It is also *not* equivalent
  to substring search at primary strength for context-sensitive elements.

### 2.3 It costs ~1.17 MiB

Measured (§5): a minimal binary that only calls `Collator::compare` adds **1,195.9 KiB** over a
hello-world baseline; adding sort-key support adds another ~51 KiB. The fold pipeline adds
**145.5 KiB**.

`icu_segmenter` (grapheme clusters) is a cheap 13.5 KiB if you ever need boundaries, but the fold
design needs none — a folded substring cannot start mid-cluster because combining marks are removed
on both sides.

## 3. Recommended crate set and exact Cargo entries

```toml
# src-tauri/Cargo.toml
[dependencies]
# Locale-independent search folding: NFKD + full case fold + mark/format removal.
# `compiled_data` bakes the tables into the binary; nothing is loaded at runtime.
icu_normalizer = { version = "~2.4.0", default-features = false, features = ["compiled_data"] }
icu_casemap    = { version = "~2.4.0", default-features = false, features = ["compiled_data"] }
icu_properties = { version = "~2.4.0", default-features = false, features = ["compiled_data"] }
```

Notes:

- **No `icu` meta-crate.** Its default features enable calendar, datetime, decimal, list, plurals,
  segmenter and time with `compiled_data`, all of which compile even if the linker later drops the
  unused data. Measured, the linked result is about the same (1,188.9 KiB for a collator-only
  program), because ICU4X resolves data per call site — but compile time and dependency surface are
  wasted, and the risk of accidentally linking more is real. Use the components.
- **No `icu_collator`.**
- `~2.4.0` (not `2.4`) is deliberate: ICU4X minor releases bump CLDR/Unicode data (2.4 is Unicode 18
  / CLDR 49), which can change a handful of fold results. Since nothing is persisted, a data bump is
  safe — but tests that assert exact fold outputs would break on a `cargo update`, so pin the minor
  and bump it deliberately.
- MSRV 1.88, edition 2024 for all three; the repo is on Rust 1.96, so no toolchain change.
- All three crates already default to exactly `["compiled_data"]`, so
  `default-features = false, features = ["compiled_data"]` is currently a no-op; spelling it makes
  the intent explicit and keeps a future change to their defaults from silently adding features.

## 4. Data strategy: baked (`compiled_data`) versus runtime blob

`icu_provider`'s constructor docs
([docs.rs](https://docs.rs/icu_provider/2.4.0/icu_provider/constructors/index.html)) describe three
data sources: compiled (baked into the binary), a byte blob (`BufferProvider` /
`BlobDataProvider`), and generated/sliced data.

For lockr, **baked** is the right default:

| | baked (`compiled_data`) | runtime blob (`BlobDataProvider`) |
|---|---|---|
| packaging | nothing to ship | a data file in the Tauri bundle (`bundle.resources`) |
| failure at runtime | none — data is `&'static` in `.rdata` | `try_new_*_with_buffer_provider` returns `DataError` if missing/corrupt/incompatible |
| version skew | impossible; data matches the crate at compile time | must be regenerated per ICU4X minor (`*_unstable` requires the exact minor; `*_with_buffer_provider` only guarantees a major) |
| size | whole marker is linked if used at all; linker GC per marker | can be sliced exactly with `icu4x-datagen --keys` |
| build | plain `cargo build` | extra datagen step in CI and a reproducible-binary question |

Baked also means **no new attack surface**: no file to read, no path to validate, no parsing of
attacker-influenced bytes inside the core.

Slicing is not worth it here. The fold pipeline uses exactly three data markers (NFKD data, case
data, general-category data), the linker already drops everything else, and there is no locale
dimension to slice (see §6: there is no locale parameter at all).

## 5. Measured size impact

**Method.** Release build (`cargo build --release`, default profile — the repo defines no
`[profile.release]`, so opt-level 3, no LTO, Cargo's default debuginfo stripping), Windows MSVC,
Rust 1.96. Each variant is a one-file binary; the delta against a hello-world binary isolate the
crate's contribution, which transfers additively to the real Tauri executable. Deflated size is a
proxy for installer size. Probe sources are in the appendix; nothing was built inside the repo.

| binary | crates linked | raw bytes | KiB | Δ vs baseline | deflated | Δ deflated |
|---|---|---:|---:|---:|---:|---:|
| `base` | — | 124,928 | 122.0 | — | 65,733 | — |
| `foldmin` | normalizer + casemap + properties | 273,920 | 267.5 | **+145.5** | 123,980 | **+56.9** |
| `collmin` | `icu_collator` (compare only) | 1,349,632 | 1,318.0 | **+1,195.9** | 541,700 | **+464.8** |
| `coll` | `icu_collator` + sort keys | 1,400,832 | 1,368.0 | +1,246.0 | — | — |
| `meta` | `icu` meta-crate, collator used | 1,342,464 | 1,311.0 | +1,188.9 | — | — |
| `norm` | `icu_normalizer` (NFKD) only | 209,408 | 204.5 | +82.5 | — | — |
| `normcase` | + `icu_casemap` | 246,784 | 241.0 | +119.0 | — | — |
| `nfdcase` | NFD (not NFKD) + fold + strip | 250,880 | 245.0 | +123.0 | — | — |
| `gconly` | `icu_properties` GC map only | 150,528 | 147.0 | +25.0 | — | — |
| `seg` | `icu_segmenter` grapheme only | 138,752 | 135.5 | +13.5 | — | — |

Attribution within the fold pipeline (incremental, in this order): NFKD data **82.5 KiB**, full case
folding **36.5 KiB**, mark/format stripping **~26 KiB standalone but only ~4 KiB marginal**, because
`icu_casemap` already links `icu_properties` data. Swapping NFKD for NFD would save ~22 KiB and lose
fullwidth/ligature/presentation-form folding — not worth it.

Dependency closure: 44 packages for `foldmin` vs 49 for `collmin`; both are mostly the shared
`zerovec`/`yoke`/`icu_provider` substrate.

**Install context.** If lockr's release executable is ~10 MB, +145.5 KiB is ~1.5 %, and +56.9 KiB
deflated. The implementing PR should confirm the delta on the real bundle rather than trusting this
estimate: Tauri builds with LTO or `strip` in a future profile could shave a little more, but the
ICU4X tables are data and will not disappear.

## 6. Comparison semantics: what "primary strength" actually means

The section below is measured, not inferred: a primary/secondary/tertiary `Collator` was run on each
pair alongside the recommended fold, using the vector-printing binaries described in the appendix.

| # | case | A | B | collator primary | collator secondary | fold equal | comment |
|---|---|---|---:|---:|---|---|---|
| 1 | Latin accent | `café` | `cafe` | Equal | Greater | ✅ | the target behaviour |
| 2 | decomposed | `cafe\u{301}` | `café` | Equal | Equal | ✅ | NFD/NFC input forms agree |
| 3 | case | `MÜLLER` | `müller` | Equal | Equal | ✅ | |
| 4 | sharp s | `Straße` | `strasse` | Equal | Greater | ✅ | full case fold expands `ß → ss`; `to_lowercase` does not |
| 5 | ligature | `ﬁle` | `file` | Equal | Equal | ✅ | NFKD |
| 6 | oe ligature | `Œuvre` | `oeuvre` | Equal | Greater | ❌ | NFKD does not decompose `œ`; optional table |
| 7 | dotless i | `ıstanbul` | `istanbul` | Greater | Greater | ❌ | correct: `ı` is a different letter |
| 8 | Turkish dotted I | `İstanbul` | `istanbul` | Equal | Greater | ✅ | fold maps `İ → i + U+0307`, mark strip → `i` |
| 9 | fullwidth | `ＴＯＫＹＯ` | `tokyo` | Equal | Equal | ✅ | NFKD |
| 10 | Cyrillic case | `Москва` | `москва` | Equal | Equal | ✅ | |
| 11 | Cyrillic ё | `ёлка` | `елка` | Equal | Greater | ✅ | `ё` = `е` + diaeresis |
| 12 | Cyrillic й | `йод` | `иод` | **Greater** | Greater | ✅ | fold is *more* forgiving than UCA |
| 13 | Arabic harakat | `مُحَمَّد` | `محمد` | Equal | Greater | ✅ | mark strip |
| 14 | Arabic hamza | `أحمد` | `احمد` | **Less** | Less | ✅ | UCA treats hamza as a primary letter; fold unifies |
| 15 | Arabic hamza below | `إسلام` | `اسلام` | **Less** | Less | ✅ | same |
| 16 | Arabic presentation | `ﻻ` | `لا` | Equal | Equal | ✅ | NFKD |
| 17 | ta marbuta | `مدرسة` | `مدرسه` | Less | Less | ❌ | both distinguish; optional mapping |
| 18 | Arabic-Indic digits | `١٢٣` | `123` | **Equal** | Equal | ❌ | UCA equates them; optional digit table |
| 19 | Japanese dakuten | `ガ` | `カ` | Equal | Greater | ✅ | U+3099 is a secondary difference in UCA |
| 20 | hiragana/katakana | `か` | `カ` | **Equal** | Equal | ❌ | UCA equates kana; needs a kana fold (optional) |
| 21 | halfwidth kana | `ｶﾞ` | `ガ` | Equal | Equal | ✅ | NFKD |
| 22 | kanji vs kana | `東京` | `とうきょう` | Greater | Greater | ❌ | needs a reading dictionary; out of scope |
| 23 | Greek accent | `ά` | `α` | Equal | Greater | ✅ | |
| 24 | Greek final sigma | `ΟΔΟΣ` | `οδος` | Equal | Equal | ✅ | full fold maps `ς → σ` |
| 25 | German transliteration | `Müller` | `Mueller` | Greater | Greater | ❌ | neither handles `ü → ue`; out of scope |

Read this table as: **the fold reproduces "primary strength" for Latin, Greek and Cyrillic, is more
forgiving than primary for Arabic hamza and Cyrillic й, and less forgiving for `œ`, Arabic-Indic
digits and hiragana/katakana.** The divergences are listed as optional fix-ups in §11; none of them
is a blocker for the ticket's stated goal.

Two choices worth naming explicitly:

- **Locale-independent fold, no locale parameter.** Content language is unknown per field, and
  `CaseMapper::fold` is documented as locale-independent and context-insensitive, whereas
  `lowercase`/`fold_turkic` take a language. Root folding means `I` and `İ` both fold to `i` while
  `ı` stays distinct. That is the right default for a mixed-language vault: a Turkish user who types
  `ıstanbul` will not match `İstanbul`, which is the intentional consequence (*not* the Turkic
  variant, which would instead stop `İstanbul` matching `istanbul`).
- **No ordering.** `Collator` is never constructed, so there is no `CollatorPreferences`, no locale
  fallback, and no `DataError` to handle.

## 7. How substring matching works

ICU4X offers nothing for it (§2.1), so the algorithm is ours and is trivial once text is folded:

```rust
let folded_query = fold(query);
if folded_query.is_empty() {
    // A query made only of marks/format characters folds to nothing. `str::contains("")`
    // is always true, so the *caller* must skip filtering entirely (show all items) and the
    // helper below returns false defensively.
    return true; // no filter
}
item.search_fields().iter().any(|f| matches_folded(f, &folded_query))
```

Properties of this approach:

- **Boundaries are irrelevant.** A match cannot start inside a grapheme cluster because marks are
  removed on both sides; there is no need for `icu_segmenter`.
- **Separators are preserved.** `"a b"` does not match the query `"ab"`, and `"Müller — Straße"`
  contains `"strasse"` but not `"mullerstrasse"`. Matching stays intuitive.
- **Offsets are not preserved.** `ß → ss`, ligature expansion, and mark removal all change byte
  lengths, so a match index in the folded string does not map back to the original. lockr only needs
  a per-item boolean today, so this costs nothing; if highlight offsets are ever wanted, the fold
  must record a boundary map (a real, but bounded, piece of work).
- **Idempotent enough.** Folding already-folded text is stable for these three operations, so a
  cached folded key and a freshly folded query compare correctly.

## 8. Cache a folded key per field, or fold at query time?

**Recommendation: fold at query time.** Measurements from the probe (release build, x86-64):

- fold throughput: **1.5–1.6 µs per 77-byte string** (~48–51 MB/s), on a string deliberately dense in
  non-Latin content.
- full scan of **1,000 items × 4 fields** with no cache: **2.8 ms per search**.

That is well inside a keystroke budget, and it runs on the Tauri command thread, not the webview. It
also *replaces* the current per-query `to_lowercase` allocation of every field, so the allocation
count is unchanged and the constant factor is similar.

Caching a key per field would buy ~2.8 ms at 1,000 items, at these costs:

- **Memory**: roughly 1× the searchable UTF-8 text, plus a `String` header (~24 bytes) per field.
  1,000 items × 4 fields × 40 bytes ≈ 160 KB of text, ~260 KB with headers. Trivial in absolute
  terms, but it is a second copy of plaintext-derived data for the whole unlocked session.
- **Invalidation**: every mutation path (`add_item`, `update_item`, `move_item`, `delete_item`,
  import, migration) must refresh the key, and the key must be dropped on lock. A stale key is a
  silent wrong-result bug that is hard to spot.
- **Security surface**: the core already holds decrypted vaults for the session
  (`docs/security/secret-lifetime.md` §7 puts core plaintext out of scope but bounded by the session
  rule). A folded key is *derived* plaintext — it lowers the effort to grep memory for names — so if
  it is cached it should live in `Zeroizing<Box<str>>` and be dropped with the vault, not left in a
  plain `String`.

Revisit only if a real vault profiles badly (roughly: thousands of long note bodies). At that point
the cheaper move is to cache a per-vault folded index built on unlock, not per-field lazy caches.

## 9. What happens when ICU data is missing or corrupt

**Baked data removes the failure mode entirely.** With `compiled_data`:

- `DecomposingNormalizer::new_nfkd()` is a `const fn` returning
  `DecomposingNormalizerBorrowed<'static>` — **infallible, cannot fail**.
- `CaseMapperBorrowed::new()` is `const fn` — infallible.
- `CodePointMapData::<GeneralCategory>::new()` returns the value directly — infallible.

There is no `Result`, no `DataError`, no file, no version check. "Missing data" cannot happen at
runtime; the worst case is a corrupted or tampered executable, which is already game over for the
process and is covered by code signing / OS integrity, not by search.

If a runtime blob were used instead, the failure modes would be: blob missing from the bundle
(`DataError`), blob truncated/corrupt (deserialisation error), or blob built for a different ICU4X
minor (`*_unstable` requires an exact minor; `*_with_buffer_provider` guarantees only the major).
All three would need a fallback path — most sensibly "fall back to lowercase `contains`" — and a
way to surface the degradation. That is one more branch to test and one more thing to ship. Baked
data is the reason this section can be short.

## 10. Behaviour by script (concrete expectations)

| script | input | query | expected | why |
|---|---|---|---|---|
| Latin | `Café Müller` | `cafe muller` | match | NFKD + case fold + mark strip |
| Latin | `Straße 12` | `strasse` | match | full case fold |
| Latin | `Œuvre` | `oeuvre` | no match (default) | `œ` has no compatibility decomposition; optional table |
| Latin | `İstanbul` | `istanbul` | match | `İ` → `i` + dot, dot stripped |
| Latin | `ıstanbul` | `istanbul` | no match | dotless `ı` is a distinct letter |
| Latin | `Müller` | `Mueller` | no match | transliteration out of scope |
| Cyrillic | `Москва` | `москва` | match | case fold |
| Cyrillic | `ёлка` | `елка` | match | `ё` = `е` + diaeresis, stripped |
| Cyrillic | `йод` | `иод` | match | breve stripped (more forgiving than UCA primary) |
| Arabic | `مُحَمَّد` | `محمد` | match | harakat stripped |
| Arabic | `أحمد` / `إسلام` | `احمد` / `اسلام` | match | hamza mark stripped |
| Arabic | `مدرسة` | `مدرسه` | no match | ta marbuta ≠ ha; optional mapping |
| Arabic | `١٢٣` | `123` | no match (default) | optional digit table; UCA treats them equal |
| Arabic | `م` + U+200F + `حمد` | `محمد` | match | `Cf` (RTL mark) stripped |
| Japanese | `ガ` / `ｶﾞ` | `カ` | match | dakuten is a mark; NFKD fixes halfwidth |
| Japanese | `か` | `カ` | no match (default) | needs katakana→hiragana fold; optional |
| Japanese | `東京` | `とうきょう` | no match | needs readings; out of scope |
| Japanese | `ＴＯＫＹＯ` | `tokyo` | match | fullwidth Latin via NFKD |

## 11. Optional fix-ups (small forked-letter tables, no extra data)

Ship none of these in the first PR; each is a code-point mapping over the folded string and costs
bytes, not KiB:

1. **Katakana → hiragana** (`U+30A1..U+30F6` minus `0x60`, plus `ヴ→ゔ`, `ヷヸヹヺ`, `ヽヾ`). Makes
   `か`/`カ` match, matching UCA primary. **Do this if Japanese content is a target.**
2. **Arabic-Indic digits** (`U+0660..U+0669`, `U+06F0..U+06F9` → ASCII). Makes `١٢٣`/`123` match,
   matching UCA primary.
3. **Arabic letter variants**: `ة→ه`, `ى→ي`, `ک→ك`, `ی→ي`, `ۀ→ه`. Helps users who type the wrong
   form; diverges from UCA.
4. **Latin ligature/letter expansions**: `œ→oe`, `æ→ae`, `ø→o`, `đ→d`, `ł→l`, `þ→th`, `ð→d`.
   Matches UCA primary where NFKD does not.
5. **Multi-term AND**: split the query on whitespace, fold each term, require every term to match
   some field. Turns `doe alex` into a hit for `Alex Doe`. Cheap UX win, but a behaviour change
   worth its own ticket.

## 12. Integration plan for lockr

New module `src-tauri/src/search.rs`, so `models.rs` stays i18n-free and the folder is built once:

```rust
use std::sync::LazyLock;

use icu_casemap::CaseMapperBorrowed;
use icu_normalizer::DecomposingNormalizer;
use icu_properties::{props::GeneralCategory, CodePointMapData, CodePointMapDataBorrowed};

struct Folder {
    normalizer: icu_normalizer::DecomposingNormalizerBorrowed<'static>,
    casemapper: CaseMapperBorrowed<'static>,
    categories: CodePointMapDataBorrowed<'static, GeneralCategory>,
}

impl Folder {
    fn new() -> Self {
        Self {
            normalizer: DecomposingNormalizer::new_nfkd(),
            casemapper: CaseMapperBorrowed::new(),
            categories: CodePointMapData::new(),
        }
    }

    /// Case-, accent- and format-insensitive search key.
    fn fold(&self, input: &str) -> String {
        let decomposed = self.normalizer.normalize(input);
        let folded = self.casemapper.fold_string(&decomposed);
        folded
            .chars()
            .filter(|c| {
                !matches!(
                    self.categories.get(*c),
                    GeneralCategory::NonspacingMark
                        | GeneralCategory::SpacingMark
                        | GeneralCategory::EnclosingMark
                        | GeneralCategory::Format
                )
            })
            .collect()
    }
}

static FOLDER: LazyLock<Folder> = LazyLock::new(Folder::new);

pub fn fold(input: &str) -> String {
    FOLDER.fold(input)
}

/// `true` when `field` contains `folded_query`. An empty folded query matches nothing,
/// so a mark-only query cannot select the whole vault.
pub fn matches_folded(field: &str, folded_query: &str) -> bool {
    !folded_query.is_empty() && fold(field).contains(folded_query)
}
```

This exact module was compiled and run before writing the report (release, Rust 1.96): `Café Müller`
matches `cafe muller`, `Straße 12` matches `strasse`, `ガ`/`ｶﾞ` match `カ`, `Москва` matches
`москва`, `مُحَمَّد` matches `محمد`, `a b` does not match `ab`, and a mark-only query matches nothing.
One API detail the sketch encodes: `CodePointMapData::new()` returns a *borrowed*
`CodePointMapDataBorrowed<'static, T>`, so the struct stores the borrowed handle — no `Arc`, no
allocation.

Changes to existing code:

1. `models.rs`: replace `search_text() -> Vec<String>` with `search_fields() -> Vec<&str>` returning
   borrowed field values (display name, username, email, cardholder, brand, note title/body,
   identity fields). No lowercasing, no allocation. Keep the same field set and the same
   empty-value filtering.
2. `vault_manager.rs::get_all_items`: map the query through `search::fold`, and apply the field
   filter only when the folded query is non-empty:
   `item.search_fields().iter().any(|f| search::matches_folded(f, q))`. An empty folded query means
   "no filter", not "match nothing".
3. Add `mod search;` in `lib.rs`.
4. No schema, IPC or frontend change: `search_query` still travels as a string, results are still
   filtered in the backend, and nothing new is stored or sent.

Tests to extend (all in `vault_manager.rs`'s existing search tests, around
`test_identity_search_matches_fields`, `test_item_search_matches_note_title_and_body`,
`test_card_search_finds_cardholder_and_brand`): add accent/case pairs on the same fixtures rather
than new vaults where possible. The table in §13 is the matrix; the folded-key unit tests belong
next to `search.rs`.

## 13. Test matrix (expected outcomes)

Fields are written into an account/note/identity fixture; each row is one `get_all_items` call.

| # | fixture field | query | expect | asserts |
|---|---|---|---|---|
| 1 | `Café` | `cafe` | 1 hit | accent-insensitive |
| 2 | `Café` | `CAFÉ` | 1 hit | case + accent |
| 3 | `Cafe\u{301}` (decomposed) | `café` | 1 hit | normalisation-form independent |
| 4 | `Straße` | `strasse` | 1 hit | full case fold (`ß`) |
| 5 | `ﬁle` | `file` | 1 hit | NFKD ligature |
| 6 | `Москва` | `москва` | 1 hit | Cyrillic case |
| 7 | `ёлка` | `елка` | 1 hit | Cyrillic diacritic |
| 8 | `مُحَمَّد` | `محمد` | 1 hit | Arabic harakat |
| 9 | `أحمد` | `احمد` | 1 hit | Arabic hamza |
| 10 | `ガ` | `カ` | 1 hit | dakuten |
| 11 | `ｶﾞ` | `ガ` | 1 hit | halfwidth via NFKD |
| 12 | `ＴＯＫＹＯ` | `tokyo` | 1 hit | fullwidth |
| 13 | `Müller — Straße` | `strasse` | 1 hit | substring, not whole-field |
| 14 | `a b` | `ab` | 0 hits | separators preserved |
| 15 | any item | `\u{301}` (mark only) | unchanged list | empty folded query guard |
| 16 | `ıstanbul` | `istanbul` | 0 hits | dotless i stays distinct |
| 17 | `東京` | `とうきょう` | 0 hits | document the limit |
| 18 | `Müller` | `Mueller` | 0 hits | document the limit |

Rows 1–12 and 15 are correctness guards; 16–18 are "documented non-matches" that stop a future
contributor from "fixing" them by accident.

## 14. Risks and open questions

1. **Binary size is a product constraint, and 145.5 KiB is real but modest.** The fallback is a
   hand-rolled fold (a ~40-entry expansion table plus mark ranges), which is ~0 KiB and covers the
   ticket's four scripts but owns Unicode correctness forever. I recommend paying the 145.5 KiB.
2. **Folded text is derived plaintext.** Not persisted, not sent over IPC, and recomputed per query
   — but it does exist briefly in the core while a search runs. That is consistent with
   `docs/security/secret-lifetime.md` §7 (core plaintext is session-bounded) and adds no new
   lifetime; worth one sentence in the implementing PR so nobody caches it later without thinking.
3. **This changes what search returns.** `strasse` finding `Straße` is a feature, but it also means
   `иод` finds `йод` and `احمد` finds `أحمد`. If a user files two items that differ only by accent
   or hamza, both now appear. Acceptable for a password manager; document it in the user-facing
   notes.
4. **New question, not in the ticket: Turkish `ı`.** Root folding deliberately keeps `ı` distinct
   from `i`. If Turkish users are expected, decide whether to add an optional
   "match dotless i" toggle or leave it. Do **not** switch to `fold_turkic`: it maps `I → ı` and
   `İ → i`, so an all-caps `ISTANBUL` would stop matching `istanbul` — worse for search than the
   status quo.
5. **New question: highlight offsets.** If the UI ever highlights matched text, the folded offset
   is wrong after `ß`/ligature expansion and mark removal. Plan for a boundary map then, not now.
6. **Kana and Arabic-digit parity with UCA primary.** Two small tables close the gap (§11.1–11.2).
   Whether lockr wants them depends on whether Japanese/Arabic content is a real target or just a
   "must not crash" case; the ticket lists both scripts, so I would file them as a follow-up rather
   than block.
7. **ICU4X data version drift.** Pinning `~2.4.0` keeps results stable; a future bump to 2.5 changes
   a handful of fold outcomes. Since no keys are stored, the only impact is test churn.

## 15. Sources

Primary:

- crates.io metadata (versions, features, MSRV, edition, default features):
  [`icu_collator`](https://crates.io/api/v1/crates/icu_collator) (2.4.1, 2026-12-03),
  [`icu_normalizer`](https://crates.io/api/v1/crates/icu_normalizer) (2.4.0),
  [`icu_casemap`](https://crates.io/api/v1/crates/icu_casemap) (2.4.0),
  [`icu_properties`](https://crates.io/api/v1/crates/icu_properties) (2.4.0),
  [`icu`](https://crates.io/api/v1/crates/icu) (2.4.0), [`icu_segmenter`](https://crates.io/api/v1/crates/icu_segmenter) (2.4.0).
- API: [`Collator`](https://docs.rs/icu_collator/2.4.1/icu_collator/struct.Collator.html),
  [`CollatorBorrowed`](https://docs.rs/icu_collator/2.4.1/icu_collator/struct.CollatorBorrowed.html)
  (full method list; sort-key semantics and the NFD tie-break note),
  [`CollationKeySink`](https://docs.rs/icu_collator/2.4.1/icu_collator/trait.CollationKeySink.html),
  [`DecomposingNormalizer`](https://docs.rs/icu_normalizer/2.4.0/icu_normalizer/struct.DecomposingNormalizer.html),
  [`CaseMapperBorrowed`](https://docs.rs/icu_casemap/2.4.0/icu_casemap/struct.CaseMapperBorrowed.html)
  (`fold`, `fold_turkic`, `simple_fold`, the `Straße`/`STRASSE` note),
  [`icu_properties`](https://docs.rs/icu_properties/2.4.0/icu_properties/).
- Data strategy: [`icu_provider::constructors`](https://docs.rs/icu_provider/2.4.0/icu_provider/constructors/index.html)
  (compiled vs `*_with_buffer_provider` vs `*_unstable`, data-versioning policy).
- Crate source inspected locally (registry copy of `icu_collator` 2.4.1): no substring/CE iteration
  API; `write_sort_key_to` is reachable without the `unstable` feature (verified by compiling a
  probe that calls it).
- ICU4X issues: [#3171](https://github.com/unicode-org/icu4x/issues/3171),
  [#7944](https://github.com/unicode-org/icu4x/issues/7944),
  [#3174](https://github.com/unicode-org/icu4x/issues/3174) and
  [comment 3945330064](https://github.com/unicode-org/icu4x/issues/3174#issuecomment-3945330064).
- Release notes: [ICU4X 2.4.0](https://github.com/unicode-org/icu4x/releases/tag/icu%402.4.0)
  (Unicode 18, CLDR 49).
- Specs the crate documents itself against: [UAX #15 Normalization](https://www.unicode.org/reports/tr15/),
  [UAX #21 Case Mappings](https://www.unicode.org/reports/tr21/),
  [UTS #10 Collation](https://www.unicode.org/reports/tr10/),
  [ICU collation concepts](https://unicode-org.github.io/icu/userguide/collation/concepts.html)
  (primary/secondary/tertiary levels).

Local evidence: `src-tauri/src/models.rs:140-183`, `src-tauri/src/vault_manager.rs:637-690` and the
existing search tests at `src-tauri/src/vault_manager.rs:1753-2240`; the size and behaviour probe
below.

## Appendix: reproducing the numbers

Throwaway workspace, **outside the repo** (`C:\Users\dylan\AppData\Local\Temp\opencode\icu4x-size`),
so no build artefacts are committed: one-file members `base` (no deps), `foldmin`, `collmin`,
`norm`, `normcase`, `nfdcase`, `gconly`, `seg`, `meta`, plus the vector printer and a `sketch` member
that is exactly the module in §12 (compiled to prove it builds).

Minimum fold crate:

```toml
[package]
name = "foldmin"
version = "0.1.0"
edition = "2021"

[dependencies]
icu_normalizer = { version = "2.4.0", default-features = false, features = ["compiled_data"] }
icu_casemap = { version = "2.4.0", default-features = false, features = ["compiled_data"] }
icu_properties = { version = "2.4.0", default-features = false, features = ["compiled_data"] }
```

```rust
use icu_casemap::CaseMapper;
use icu_normalizer::DecomposingNormalizer;
use icu_properties::props::GeneralCategory;
use icu_properties::CodePointMapData;

fn fold_key(input: &str) -> String {
    let decomposed = DecomposingNormalizer::new_nfkd().normalize(input);
    let folded = CaseMapper::new().fold_string(&decomposed);
    let marks = CodePointMapData::<GeneralCategory>::new();
    folded
        .chars()
        .filter(|c| {
            !matches!(
                marks.get(*c),
                GeneralCategory::NonspacingMark
                    | GeneralCategory::SpacingMark
                    | GeneralCategory::EnclosingMark
                    | GeneralCategory::Format
            )
        })
        .collect()
}

fn main() {
    let arg = std::env::args().nth(1).unwrap_or_else(|| "café Straße 東京".to_string());
    println!("{}", fold_key(&arg));
}
```

Commands (Windows, Rust 1.96):

```powershell
cargo build --release -p base -p foldmin -p collmin
Get-ChildItem target\release\{base,foldmin,collmin}.exe | Select-Object Name,Length
# deflated size: Compress-Archive each exe and read the .zip length
```

Collator comparison crate (`collmin`): `icu_collator = { version = "2.4.1", default-features = false,
features = ["compiled_data"] }`, then `Collator::try_new(CollatorPreferences::default(), options)`
with `options.strength = Some(Strength::Primary)` and `c.compare(a, b)`.

Throughput and vault-scan timings in §8 come from the same workspace with a 20,000-iteration fold
loop (77-byte mixed-script sample) and a 1,000 × 4 synthetic-field scan, 20 repetitions, release
build.
