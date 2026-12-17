//! Master-password strength policy (F-18 / ASVS 6.2.1, 6.2.4, 6.2.11).
//!
//! The master password is the only factor that protects a vault, so the
//! trusted core refuses a password that is too short or too guessable. The
//! renderer calls the same evaluation for its pre-submit hint, but the
//! enforcement point is [`ensure_master_password`] inside `register_user` and
//! `UserManager::register`.
//!
//! zxcvbn receives the User's name and the product terms as user inputs and
//! never receives the password a second time. The context list deliberately
//! does not include the candidate password.
//!
//! The advisory payload crosses IPC as stable identifiers, thresholds and the
//! structured policy error, never as English prose: the renderer owns all
//! human-readable copy.

use serde::Serialize;
use zxcvbn::feedback::{Suggestion, Warning};
use zxcvbn::{zxcvbn, Entropy};

use crate::validation::{self, MAX_MASTER_PASSWORD_LENGTH, MAX_PROFILE_NAME_LENGTH};
use crate::{ApiError, ValidationError};

/// ASVS 6.2.1 requires at least 8 characters and recommends 15. Lockr uses
/// 12: comfortably above the minimum, long enough to combine several words,
/// and still practical for a desktop password manager.
pub const MIN_MASTER_PASSWORD_CHARS: usize = 12;

/// zxcvbn returns 0-4; 3 is the documented "safely strong" floor.
pub const MIN_MASTER_PASSWORD_SCORE: u8 = 3;

/// Product and policy terms that a master password must not be based on.
pub const PRODUCT_CONTEXT: [&str; 3] = ["lockr", "lockr password manager", "master password"];

/// Stable identifier for one row in the registration policy panel.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum MasterPasswordRuleCode {
    #[serde(rename = "min_length")]
    MinLength,
    #[serde(rename = "max_length")]
    MaxLength,
    #[serde(rename = "minimum_strength")]
    MinimumStrength,
    #[serde(rename = "context")]
    Context,
}

/// One rule row in the registration screen, with the state the UI needs to
/// render a per-item indicator. The renderer maps `code` to a descriptor and
/// interpolates the thresholds from the evaluation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MasterPasswordRule {
    pub code: MasterPasswordRuleCode,
    pub met: bool,
}

/// Stable identifier for a zxcvbn warning. The renderer translates it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum MasterPasswordWarningCode {
    #[serde(rename = "straight_rows_of_keys")]
    StraightRowsOfKeys,
    #[serde(rename = "short_keyboard_patterns")]
    ShortKeyboardPatterns,
    #[serde(rename = "repeats_like_aaa")]
    RepeatsLikeAaa,
    #[serde(rename = "repeats_like_abc_abc")]
    RepeatsLikeAbcAbc,
    #[serde(rename = "top_10_password")]
    Top10Password,
    #[serde(rename = "top_100_password")]
    Top100Password,
    #[serde(rename = "common_password")]
    CommonPassword,
    #[serde(rename = "similar_to_common_password")]
    SimilarToCommonPassword,
    #[serde(rename = "sequences_like_abc")]
    SequencesLikeAbc,
    #[serde(rename = "recent_years")]
    RecentYears,
    #[serde(rename = "single_word")]
    SingleWord,
    #[serde(rename = "dates")]
    Dates,
    #[serde(rename = "names_and_surnames")]
    NamesAndSurnames,
    #[serde(rename = "common_names_and_surnames")]
    CommonNamesAndSurnames,
}

impl From<Warning> for MasterPasswordWarningCode {
    fn from(warning: Warning) -> Self {
        match warning {
            Warning::StraightRowsOfKeysAreEasyToGuess => Self::StraightRowsOfKeys,
            Warning::ShortKeyboardPatternsAreEasyToGuess => Self::ShortKeyboardPatterns,
            Warning::RepeatsLikeAaaAreEasyToGuess => Self::RepeatsLikeAaa,
            Warning::RepeatsLikeAbcAbcAreOnlySlightlyHarderToGuess => Self::RepeatsLikeAbcAbc,
            Warning::ThisIsATop10Password => Self::Top10Password,
            Warning::ThisIsATop100Password => Self::Top100Password,
            Warning::ThisIsACommonPassword => Self::CommonPassword,
            Warning::ThisIsSimilarToACommonlyUsedPassword => Self::SimilarToCommonPassword,
            Warning::SequencesLikeAbcAreEasyToGuess => Self::SequencesLikeAbc,
            Warning::RecentYearsAreEasyToGuess => Self::RecentYears,
            Warning::AWordByItselfIsEasyToGuess => Self::SingleWord,
            Warning::DatesAreOftenEasyToGuess => Self::Dates,
            Warning::NamesAndSurnamesByThemselvesAreEasyToGuess => Self::NamesAndSurnames,
            Warning::CommonNamesAndSurnamesAreEasyToGuess => Self::CommonNamesAndSurnames,
        }
    }
}

/// Stable identifier for a zxcvbn suggestion. The renderer translates it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum MasterPasswordSuggestionCode {
    #[serde(rename = "use_a_few_words")]
    UseAFewWords,
    #[serde(rename = "no_need_for_symbols")]
    NoNeedForSymbols,
    #[serde(rename = "add_another_word_or_two")]
    AddAnotherWordOrTwo,
    #[serde(rename = "capitalization_doesnt_help")]
    CapitalizationDoesntHelp,
    #[serde(rename = "all_uppercase")]
    AllUppercase,
    #[serde(rename = "reversed_words")]
    ReversedWords,
    #[serde(rename = "predictable_substitutions")]
    PredictableSubstitutions,
    #[serde(rename = "longer_keyboard_pattern")]
    LongerKeyboardPattern,
    #[serde(rename = "avoid_repeated_words")]
    AvoidRepeatedWords,
    #[serde(rename = "avoid_sequences")]
    AvoidSequences,
    #[serde(rename = "avoid_recent_years")]
    AvoidRecentYears,
    #[serde(rename = "avoid_associated_years")]
    AvoidAssociatedYears,
    #[serde(rename = "avoid_associated_dates")]
    AvoidAssociatedDates,
}

impl From<Suggestion> for MasterPasswordSuggestionCode {
    fn from(suggestion: Suggestion) -> Self {
        match suggestion {
            Suggestion::UseAFewWordsAvoidCommonPhrases => Self::UseAFewWords,
            Suggestion::NoNeedForSymbolsDigitsOrUppercaseLetters => Self::NoNeedForSymbols,
            Suggestion::AddAnotherWordOrTwo => Self::AddAnotherWordOrTwo,
            Suggestion::CapitalizationDoesntHelpVeryMuch => Self::CapitalizationDoesntHelp,
            Suggestion::AllUppercaseIsAlmostAsEasyToGuessAsAllLowercase => Self::AllUppercase,
            Suggestion::ReversedWordsArentMuchHarderToGuess => Self::ReversedWords,
            Suggestion::PredictableSubstitutionsDontHelpVeryMuch => Self::PredictableSubstitutions,
            Suggestion::UseALongerKeyboardPatternWithMoreTurns => Self::LongerKeyboardPattern,
            Suggestion::AvoidRepeatedWordsAndCharacters => Self::AvoidRepeatedWords,
            Suggestion::AvoidSequences => Self::AvoidSequences,
            Suggestion::AvoidRecentYears => Self::AvoidRecentYears,
            Suggestion::AvoidYearsThatAreAssociatedWithYou => Self::AvoidAssociatedYears,
            Suggestion::AvoidDatesAndYearsThatAreAssociatedWithYou => Self::AvoidAssociatedDates,
        }
    }
}

/// The result the registration screen renders. It carries no secret and no
/// prose: only structured rule codes and state, a score with stable feedback
/// codes, the policy thresholds and the structured policy error.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MasterPasswordEvaluation {
    pub acceptable: bool,
    pub length_ok: bool,
    pub strength_ok: bool,
    pub context_ok: bool,
    pub score: u8,
    pub minimum_length: usize,
    pub maximum_length: usize,
    pub minimum_score: u8,
    pub warning: Option<MasterPasswordWarningCode>,
    pub suggestions: Vec<MasterPasswordSuggestionCode>,
    /// Rule identifiers and per-rule state rendered by the registration
    /// screen. The thresholds come from the same constants the core enforces,
    /// so the UI cannot silently disagree with the policy.
    pub rules: Vec<MasterPasswordRule>,
    /// The structured policy error for a rejected candidate; `None` when
    /// acceptable. Uses the same `{ code, params }` wire contract as all
    /// command failures.
    pub error: Option<ApiError>,
}

/// Rule identifiers for the registration screen. The renderer supplies the
/// localized copy and interpolates the thresholds from the evaluation.
pub fn rules(
    length_ok: bool,
    maximum_ok: bool,
    strength_ok: bool,
    context_ok: bool,
) -> Vec<MasterPasswordRule> {
    vec![
        MasterPasswordRule {
            code: MasterPasswordRuleCode::MinLength,
            met: length_ok,
        },
        MasterPasswordRule {
            code: MasterPasswordRuleCode::MaxLength,
            met: maximum_ok,
        },
        MasterPasswordRule {
            code: MasterPasswordRuleCode::MinimumStrength,
            met: strength_ok,
        },
        MasterPasswordRule {
            code: MasterPasswordRuleCode::Context,
            met: context_ok,
        },
    ]
}

/// A candidate is context-free when it does not contain the User's name or a
/// product/policy term. zxcvbn also receives these as user inputs; this direct
/// check makes the "not based on..." rule precise enough to show per-rule
/// feedback.
fn is_context_free(name: &str, password: &str) -> bool {
    let candidate = password.to_lowercase();
    let name = name.trim().to_lowercase();
    if !name.is_empty() && candidate.contains(&name) {
        return false;
    }
    !PRODUCT_CONTEXT
        .iter()
        .any(|term| candidate.contains(&term.to_lowercase()))
}

/// The zxcvbn user-input list: the User's name plus the product/policy terms.
/// An empty name is omitted rather than passed as a blank match.
pub fn context_words(name: &str) -> Vec<&str> {
    let mut words = Vec::with_capacity(PRODUCT_CONTEXT.len() + 1);
    if !name.trim().is_empty() {
        words.push(name);
    }
    words.extend_from_slice(&PRODUCT_CONTEXT);
    words
}

fn entropy_for(name: &str, password: &str) -> Entropy {
    zxcvbn(password, &context_words(name))
}

/// Evaluate a candidate master password without creating anything. Safe to
/// call before authentication: it reads only the supplied strings and the
/// static zxcvbn dictionaries.
pub fn evaluate(name: &str, password: &str) -> MasterPasswordEvaluation {
    // The minimum is a character count, matching the rule text and the
    // pre-G7 policy. Maxima are UTF-16 units, matching HTML `maxlength`.
    let length_ok = password.chars().count() >= MIN_MASTER_PASSWORD_CHARS;
    let maximum_ok = validation::within_limit(password, MAX_MASTER_PASSWORD_LENGTH);

    // Do not feed an oversize profile name into zxcvbn's user-input matching.
    // Registration and update reject it; this clamp only protects the
    // advisory pre-auth evaluator.
    let context_name = if validation::within_limit(name, MAX_PROFILE_NAME_LENGTH) {
        name
    } else {
        ""
    };
    // An oversize candidate is not scored or context-checked: a direct invoke
    // can reach this path, so skip the unbounded work entirely.
    let context_ok = maximum_ok && is_context_free(context_name, password);

    let (score, warning, suggestions) = if maximum_ok {
        let entropy = entropy_for(context_name, password);
        let feedback = entropy.feedback();
        (
            u8::from(entropy.score()),
            feedback
                .and_then(|f| f.warning())
                .map(MasterPasswordWarningCode::from),
            feedback
                .map(|f| {
                    f.suggestions()
                        .iter()
                        .map(|suggestion| MasterPasswordSuggestionCode::from(*suggestion))
                        .collect()
                })
                .unwrap_or_default(),
        )
    } else {
        (0, None, Vec::new())
    };

    let strength_ok = maximum_ok && score >= MIN_MASTER_PASSWORD_SCORE;
    let acceptable = length_ok && maximum_ok && strength_ok && context_ok;
    let error = if acceptable {
        None
    } else {
        Some(
            violation(length_ok, maximum_ok, strength_ok, context_ok)
                .unwrap_or(ValidationError::PasswordTooWeak),
        )
    };

    MasterPasswordEvaluation {
        acceptable,
        length_ok,
        strength_ok,
        context_ok,
        score,
        minimum_length: MIN_MASTER_PASSWORD_CHARS,
        maximum_length: MAX_MASTER_PASSWORD_LENGTH,
        minimum_score: MIN_MASTER_PASSWORD_SCORE,
        warning,
        suggestions,
        rules: rules(length_ok, maximum_ok, strength_ok, context_ok),
        error: error.map(|error| ApiError::new(error.code(), error.params())),
    }
}

/// Typed policy violation for the trusted-layer gate, in the same precedence
/// order as the evaluation error.
fn violation(
    length_ok: bool,
    maximum_ok: bool,
    strength_ok: bool,
    context_ok: bool,
) -> Option<ValidationError> {
    if !maximum_ok {
        Some(ValidationError::PasswordTooLong {
            max: MAX_MASTER_PASSWORD_LENGTH,
        })
    } else if !length_ok {
        Some(ValidationError::PasswordTooShort {
            min: MIN_MASTER_PASSWORD_CHARS,
        })
    } else if !context_ok {
        Some(ValidationError::PasswordContext)
    } else if !strength_ok {
        Some(ValidationError::PasswordTooWeak)
    } else {
        None
    }
}

/// The trusted-layer gate used by registration.
pub fn ensure_master_password(name: &str, password: &str) -> Result<(), ValidationError> {
    let evaluation = evaluate(name, password);
    if evaluation.acceptable {
        return Ok(());
    }
    let maximum_ok = validation::within_limit(password, MAX_MASTER_PASSWORD_LENGTH);
    Err(violation(
        evaluation.length_ok,
        maximum_ok,
        evaluation.strength_ok,
        evaluation.context_ok,
    )
    .unwrap_or(ValidationError::PasswordTooWeak))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn error_json(evaluation: &MasterPasswordEvaluation) -> serde_json::Value {
        serde_json::to_value(evaluation.error.as_ref().expect("policy error"))
            .expect("error serializes")
    }

    // rust:password-policy - seven characters is below the minimum even when
    // zxcvbn would not call it "common".
    #[test]
    fn rejects_a_password_below_the_minimum_length() {
        let evaluation = evaluate("Alice", "Ab1!xyz");
        assert!(!evaluation.acceptable);
        assert!(!evaluation.length_ok);
        assert_eq!(
            error_json(&evaluation),
            serde_json::json!({
                "code": "validation.password_too_short",
                "params": { "min": MIN_MASTER_PASSWORD_CHARS }
            })
        );
    }

    // rust:password-policy - a common password and a product/context password
    // are rejected even when they meet the length rule.
    #[test]
    fn rejects_common_and_product_passwords() {
        for (name, password) in [
            ("Alice", "passwordpassword"),
            ("Alice", "lockrlockrlockr"),
            ("Alice", "alicealicealice"),
        ] {
            let evaluation = evaluate(name, password);
            assert!(
                evaluation.length_ok,
                "{password:?} should meet the length rule so the strength rule is exercised"
            );
            assert!(
                !evaluation.acceptable,
                "{password:?} should be rejected as guessable"
            );
            assert!(evaluation.error.is_some());
        }
    }

    // rust:command-bounds - an oversize candidate is rejected before zxcvbn
    // runs, and the maximum rule is reported separately from the minimum.
    #[test]
    fn rejects_a_password_above_the_maximum_length() {
        let mut at_limit = "Marmalade-Quartz-Falcon-91".to_string();
        at_limit.push_str(&"x".repeat(MAX_MASTER_PASSWORD_LENGTH - at_limit.len()));

        let accepted_length = evaluate("Alice", &at_limit);
        assert_eq!(accepted_length.maximum_length, MAX_MASTER_PASSWORD_LENGTH);
        assert!(accepted_length
            .rules
            .iter()
            .any(|rule| rule.code == MasterPasswordRuleCode::MaxLength && rule.met));

        let over = format!("{at_limit}x");
        let rejected = evaluate("Alice", &over);
        assert!(!rejected.acceptable);
        assert_eq!(
            error_json(&rejected),
            serde_json::json!({
                "code": "validation.password_too_long",
                "params": { "max": MAX_MASTER_PASSWORD_LENGTH }
            })
        );
        assert!(
            !rejected
                .rules
                .iter()
                .find(|rule| rule.code == MasterPasswordRuleCode::MaxLength)
                .expect("maximum rule")
                .met
        );
        assert!(ensure_master_password("Alice", &over).is_err());
    }

    // rust:password-policy - the minimum stays a character count, so six
    // emoji do not satisfy a 12-character rule even though they are 12 UTF-16
    // units. Maxima remain UTF-16 units to match the renderer.
    #[test]
    fn minimum_length_counts_characters_not_utf16_units() {
        let evaluation = evaluate("Alice", "😀😀😀😀😀😀");
        assert!(!evaluation.length_ok);
        assert!(!evaluation.acceptable);
    }

    // rust:password-policy - a long, non-context passphrase is accepted.
    #[test]
    fn accepts_a_strong_passphrase() {
        let evaluation = evaluate("Alice", "Marmalade-Quartz-Falcon-91");
        assert!(
            evaluation.acceptable,
            "a strong passphrase was rejected: score {} warning {:?}",
            evaluation.score, evaluation.warning
        );
        assert!(evaluation.length_ok);
        assert!(evaluation.strength_ok);
        assert!(evaluation.context_ok);
        assert!(evaluation.error.is_none());
    }

    // rust:password-policy - a password containing the User's name or a
    // product term is rejected even when it is long and strong enough.
    #[test]
    fn context_rule_rejects_name_and_product_substrings() {
        let evaluation = evaluate("Alice", "Alice-Quartz-Falcon-77");
        assert!(evaluation.length_ok);
        assert!(!evaluation.context_ok);
        assert!(!evaluation.acceptable);
        assert_eq!(
            error_json(&evaluation),
            serde_json::json!({
                "code": "validation.password_context",
                "params": {}
            })
        );

        let product = evaluate("Alice", "Marmalade-Lockr-Falcon-77");
        assert!(!product.context_ok);
        assert!(!product.acceptable);
    }

    // rust:password-policy - every rule row carries its own met state and a
    // stable code; the strength floor is reported as the numeric score.
    #[test]
    fn rules_mark_each_row_with_stable_codes() {
        let strong = evaluate("Alice", "Marmalade-Quartz-Falcon-91");
        assert_eq!(strong.rules.len(), 4);
        assert!(strong.rules.iter().all(|rule| rule.met));
        assert_eq!(
            strong
                .rules
                .iter()
                .map(|rule| rule.code)
                .collect::<Vec<_>>(),
            vec![
                MasterPasswordRuleCode::MinLength,
                MasterPasswordRuleCode::MaxLength,
                MasterPasswordRuleCode::MinimumStrength,
                MasterPasswordRuleCode::Context,
            ]
        );
        assert_eq!(
            strong.minimum_score, MIN_MASTER_PASSWORD_SCORE,
            "the policy floor changed"
        );

        let short = evaluate("Alice", "short");
        assert!(!short.rules[0].met);
        assert!(!short.acceptable);
    }

    // rust:password-policy - the User's name is actually passed to zxcvbn as a
    // user input; the same string scores lower when it contains the name.
    #[test]
    fn context_words_lower_the_score() {
        let password = "Reginald-Quartz-Falcon-77";
        let with_name = entropy_for("Reginald", password);
        let without_name = entropy_for("Zoe", password);

        assert!(
            with_name.guesses() < without_name.guesses(),
            "the name context did not change the guess estimate: with {} vs without {}",
            with_name.guesses(),
            without_name.guesses()
        );
    }

    // rust:password-policy - the product terms are in the context list, and
    // the candidate password is not added a second time.
    #[test]
    fn context_list_contains_product_terms_and_not_the_password() {
        let name = "Alice";
        let words = context_words(name);
        assert_eq!(words[0], name);
        for product in PRODUCT_CONTEXT {
            assert!(words.contains(&product), "missing context word {product}");
        }
        let password = "Marmalade-Quartz-Falcon-91";
        assert!(
            !words.contains(&password),
            "the candidate password must not be passed as user input"
        );
    }

    // rust:password-policy - the evaluation crosses IPC as codes and numbers,
    // never as English prose: rules use stable ids and the policy error is the
    // same structured ApiError shape as every other command failure.
    #[test]
    fn evaluation_serializes_codes_not_prose() {
        let weak = evaluate("Alice", "short");
        let value = serde_json::to_value(&weak).expect("evaluation serializes");
        assert_eq!(value["error"]["code"], "validation.password_too_short");
        assert_eq!(value["error"]["params"]["min"], MIN_MASTER_PASSWORD_CHARS);
        assert!(value.get("errorMessage").is_none());
        let rules = value["rules"].as_array().expect("rules array");
        assert!(rules
            .iter()
            .all(|rule| rule.get("text").is_none() && rule["code"].is_string()));
        let wire = value.to_string();
        for prose in [
            "At least",
            "At most",
            "Strength",
            "Master password must",
            "Not based on",
        ] {
            assert!(!wire.contains(prose), "wire leaked prose: {wire}");
        }
    }

    // rust:password-policy - rules are stable identifiers with per-row state
    // and the thresholds on the evaluation come from the enforced constants.
    #[test]
    fn rules_reflect_the_enforced_thresholds_and_context() {
        let rules = rules(true, true, true, true);
        assert!(rules.iter().all(|rule| rule.met));
        assert_eq!(
            rules
                .iter()
                .map(|rule| rule.code)
                .collect::<Vec<_>>(),
            vec![
                MasterPasswordRuleCode::MinLength,
                MasterPasswordRuleCode::MaxLength,
                MasterPasswordRuleCode::MinimumStrength,
                MasterPasswordRuleCode::Context,
            ]
        );

        let evaluation = evaluate("Alice", "short");
        assert_eq!(evaluation.minimum_length, MIN_MASTER_PASSWORD_CHARS);
        assert_eq!(evaluation.maximum_length, MAX_MASTER_PASSWORD_LENGTH);
        assert_eq!(evaluation.minimum_score, MIN_MASTER_PASSWORD_SCORE);
    }

    // rust:password-policy - zxcvbn warning and suggestion feedback crosses
    // IPC as stable codes, never display prose.
    #[test]
    fn feedback_codes_serialize_as_identifiers_not_prose() {
        let warning: MasterPasswordWarningCode = Warning::ThisIsACommonPassword.into();
        assert_eq!(
            serde_json::to_value(warning).expect("warning serializes"),
            serde_json::json!("common_password")
        );
        let warning: MasterPasswordWarningCode = Warning::ThisIsATop10Password.into();
        assert_eq!(
            serde_json::to_value(warning).expect("warning serializes"),
            serde_json::json!("top_10_password")
        );
        let suggestion: MasterPasswordSuggestionCode =
            Suggestion::AddAnotherWordOrTwo.into();
        assert_eq!(
            serde_json::to_value(suggestion).expect("suggestion serializes"),
            serde_json::json!("add_another_word_or_two")
        );
    }
}
