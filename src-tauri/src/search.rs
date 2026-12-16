//! Locale-independent search folding (#170 / ADR-0006).
//!
//! Both queries and searched fields run through the same fold pipeline before
//! substring matching. The pipeline is deliberately fixed and locale-free:
//! search behaves identically in every UI language and needs no locale
//! parameter. Folded strings are transient derived plaintext: never log them
//! or persist them, and never cache them.

use icu_casemap::CaseMapperBorrowed;
use icu_normalizer::DecomposingNormalizerBorrowed;
use icu_properties::props::GeneralCategory;
use icu_properties::CodePointMapData;

/// Fold text for search using the fixed pipeline:
/// NFKD, full locale-independent case fold, strip marks (`M*`) and format
/// characters (`Cf`), then the fixed equivalence tables (dotless `i` -> `i`,
/// `oe`/`ae`, Arabic-Indic and Extended Arabic-Indic digits to ASCII, and
/// hiragana to katakana).
pub fn fold_for_search(input: &str) -> String {
    // ASCII is already NFKD, has no marks/format characters or table entries,
    // and its full case fold is plain ASCII lowercasing.
    if input.is_ascii() {
        return input.to_ascii_lowercase();
    }

    let normalized = DecomposingNormalizerBorrowed::new_nfkd().normalize(input);
    let folded = CaseMapperBorrowed::new().fold_string(normalized.as_ref());
    let gc = CodePointMapData::<GeneralCategory>::new();

    let mut out = String::with_capacity(folded.len());
    for ch in folded.chars() {
        // After folding, ASCII characters cannot be marks, format chars or
        // table entries; skip the property lookup for them.
        if ch.is_ascii() {
            out.push(ch);
            continue;
        }
        if matches!(
            gc.get(ch),
            GeneralCategory::NonspacingMark
                | GeneralCategory::EnclosingMark
                | GeneralCategory::SpacingMark
                | GeneralCategory::Format
        ) {
            continue;
        }
        match ch {
            // Fixed tables (ADR-0006): no locale-specific tailoring.
            '\u{0131}' => out.push('i'),      // dotless i -> i (one-way)
            '\u{0153}' => out.push_str("oe"), // oe ligature
            '\u{00E6}' => out.push_str("ae"), // ae ligature
            '\u{0660}'..='\u{0669}' => {
                out.push(char::from(b'0' + (ch as u32 - 0x0660) as u8));
            }
            '\u{06F0}'..='\u{06F9}' => {
                out.push(char::from(b'0' + (ch as u32 - 0x06F0) as u8));
            }
            '\u{3041}'..='\u{3096}' | '\u{309D}'..='\u{309E}' => {
                if let Some(mapped) = char::from_u32(ch as u32 + 0x60) {
                    out.push(mapped);
                }
            }
            _ => out.push(ch),
        }
    }
    out
}

/// Whether any field contains the folded query as a substring.
///
/// An empty folded query is treated as "no search filter": it matches even when
/// there are no fields to inspect. Fields are folded one at a time and the
/// iterator short-circuits on the first match.
pub fn matches_query<'a>(fields: impl Iterator<Item = &'a str>, folded_query: &str) -> bool {
    if folded_query.is_empty() {
        return true;
    }
    fields
        .into_iter()
        .any(|field| fold_for_search(field).contains(folded_query))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn folds_cafe_and_decomposed_e() {
        assert_eq!(fold_for_search("café"), "cafe");
        assert_eq!(fold_for_search("cafe\u{0301}"), "cafe");
        assert_eq!(fold_for_search("CAFÉ"), "cafe");
    }

    #[test]
    fn applies_fixed_equivalence_tables() {
        // Dotless i folds to i one-way; ASCII I never becomes dotless.
        assert_eq!(fold_for_search("ıstanbul"), "istanbul");
        assert_eq!(fold_for_search("ISTANBUL"), "istanbul");

        assert_eq!(fold_for_search("œuf"), "oeuf");
        assert_eq!(fold_for_search("encyclopædia"), "encyclopaedia");

        assert_eq!(fold_for_search("٠١٢٣٤٥٦٧٨٩"), "0123456789");
        assert_eq!(fold_for_search("۰۱۲۳۴۵۶۷۸۹"), "0123456789");

        // Hiragana maps to katakana; dakuten is stripped first.
        assert_eq!(fold_for_search("あいうえお"), "アイウエオ");
        assert_eq!(fold_for_search("ひらがな"), "ヒラカナ");
        assert_eq!(fold_for_search("が"), "カ");
        assert_eq!(fold_for_search("か"), "カ");
        // The voiced iteration mark decomposes to base + dakuten, which is
        // stripped before the table maps both to katakana iteration marks.
        assert_eq!(fold_for_search("ゝゞ"), "ヽヽ");
        assert_eq!(fold_for_search("ゝ"), "ヽ");
        // Halfwidth katakana is NFKD-normalised before the table.
        assert_eq!(fold_for_search("ｶﾀｶﾅ"), "カタカナ");
    }

    #[test]
    fn folds_sharp_s_turkish_cyrillic_and_arabic_vectors() {
        assert_eq!(fold_for_search("Straße"), "strasse");
        assert_eq!(fold_for_search("ẞ"), "ss");
        assert_eq!(fold_for_search("İstanbul"), "istanbul");
        assert_eq!(fold_for_search("ıstanbul"), "istanbul");
        assert_eq!(fold_for_search("ISTANBUL"), "istanbul");

        // Combining breve stripped after case folding.
        assert_eq!(fold_for_search("й"), "и");
        assert_eq!(fold_for_search("Й"), "и");

        // Arabic hamza folds to bare alef; harakat are stripped too.
        assert_eq!(fold_for_search("أ"), "ا");
        assert_eq!(fold_for_search("أَحْمَد"), "احمد");

        // Bidi marks and format characters are stripped.
        assert_eq!(fold_for_search("\u{200F}مرحبا"), "مرحبا");
        assert_eq!(fold_for_search("\u{061C}مرحبا"), "مرحبا");
        assert_eq!(fold_for_search("مر\u{200F}حبا"), "مرحبا");
    }

    #[test]
    fn strips_joiners_and_bom_and_collapses_emoji_zwj() {
        assert_eq!(fold_for_search("a\u{200C}b"), "ab");
        assert_eq!(fold_for_search("a\u{200D}b"), "ab");
        assert_eq!(fold_for_search("\u{FEFF}BOM"), "bom");
        assert_eq!(fold_for_search("👨\u{200D}👩\u{200D}👧"), "👨👩👧");
    }

    #[test]
    fn folds_empty_and_marks_only_to_empty() {
        assert_eq!(fold_for_search(""), "");
        assert_eq!(fold_for_search("   "), "   ");
        assert_eq!(fold_for_search("\u{0301}\u{0308}"), "");
        assert_eq!(fold_for_search("\u{20DD}"), "");
        assert_eq!(fold_for_search("\u{200F}\u{200D}\u{FEFF}"), "");
    }

    #[test]
    fn matches_query_folds_fields_and_matches_substrings() {
        assert!(matches_query(
            ["The Caf\u{00E9} Menu"].into_iter(),
            &fold_for_search("cafe")
        ));
        assert!(matches_query(
            ["Straße"].into_iter(),
            &fold_for_search("STRASSE")
        ));
        assert!(matches_query(
            ["İstanbul"].into_iter(),
            &fold_for_search("istanbul")
        ));
        assert!(matches_query(
            ["رقم ١٢٣"].into_iter(),
            &fold_for_search("123")
        ));
        assert!(matches_query(
            ["ひらがな"].into_iter(),
            &fold_for_search("ヒラカナ")
        ));
        assert!(matches_query(
            ["hello", "world"].into_iter(),
            &fold_for_search("ell")
        ));
        // Matching is per field: a query cannot cross a field boundary.
        assert!(!matches_query(
            ["hello", "world"].into_iter(),
            &fold_for_search("lowo")
        ));
    }

    #[test]
    fn matches_query_treats_empty_folded_query_as_no_filter() {
        assert!(matches_query(std::iter::empty::<&str>(), ""));
        assert!(matches_query(
            std::iter::empty::<&str>(),
            &fold_for_search("\u{0301}")
        ));
        assert!(matches_query(["anything"].into_iter(), ""));
        assert!(matches_query(
            ["anything"].into_iter(),
            &fold_for_search("\u{200F}\u{200D}")
        ));
    }

    #[test]
    fn matches_query_short_circuits_on_the_first_matching_field() {
        use std::cell::Cell;

        let seen = Cell::new(0);
        let fields = ["match here", "second field", "third field"]
            .into_iter()
            .map(|field| {
                seen.set(seen.get() + 1);
                field
            });
        assert!(matches_query(fields, "match"));
        assert_eq!(seen.get(), 1, "later fields must not be folded");
    }
}
