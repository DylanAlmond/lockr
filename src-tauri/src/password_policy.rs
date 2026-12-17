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

use serde::Serialize;
use zxcvbn::{zxcvbn, Entropy};

use crate::validation::{self, MAX_MASTER_PASSWORD_LENGTH, MAX_PROFILE_NAME_LENGTH};
use crate::ValidationError;

/// ASVS 6.2.1 requires at least 8 characters and recommends 15. Lockr uses
/// 12: comfortably above the minimum, long enough to combine several words,
/// and still practical for a desktop password manager.
pub const MIN_MASTER_PASSWORD_CHARS: usize = 12;

/// zxcvbn returns 0-4; 3 is the documented "safely strong" floor.
pub const MIN_MASTER_PASSWORD_SCORE: u8 = 3;

/// The labels the rest of the UI already uses for zxcvbn scores.
pub const PASSWORD_STRENGTH_LABELS: [&str; 5] = ["Very Weak", "Weak", "Fair", "Good", "Excellent"];

pub fn strength_label(score: u8) -> &'static str {
    PASSWORD_STRENGTH_LABELS[usize::from(score.min(4))]
}

/// Product and policy terms that a master password must not be based on.
pub const PRODUCT_CONTEXT: [&str; 3] = ["lockr", "lockr password manager", "master password"];

/// One rule row in the registration screen, with the state the UI needs to
/// render a per-item indicator.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MasterPasswordRule {
    pub text: String,
    pub met: bool,
}

/// The result the registration screen renders. It carries no secret: only
/// rule status, a score and advisory text.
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
    pub warning: Option<String>,
    pub suggestions: Vec<String>,
    /// Rule text and per-rule state rendered by the registration screen. The
    /// thresholds and context list come from the same constants the core
    /// enforces (the context row is a concise summary), so the UI cannot
    /// silently disagree with the policy.
    pub rules: Vec<MasterPasswordRule>,
    /// The policy error for a rejected candidate; empty when acceptable.
    pub error_message: String,
}

/// Rule text for the registration screen. The thresholds come from the same
/// enforcement constants, and the context row is a concise summary of
/// [`PRODUCT_CONTEXT`] (the full list still drives enforcement). Each row
/// carries whether it is met so the UI can render a per-rule indicator.
pub fn rules(
    length_ok: bool,
    maximum_ok: bool,
    strength_ok: bool,
    context_ok: bool,
) -> Vec<MasterPasswordRule> {
    vec![
        MasterPasswordRule {
            text: format!("At least {} characters", MIN_MASTER_PASSWORD_CHARS),
            met: length_ok,
        },
        MasterPasswordRule {
            text: format!("At most {MAX_MASTER_PASSWORD_LENGTH} characters"),
            met: maximum_ok,
        },
        MasterPasswordRule {
            text: format!(
                "Strength: {} or better",
                strength_label(MIN_MASTER_PASSWORD_SCORE)
            ),
            met: strength_ok,
        },
        MasterPasswordRule {
            // A short user-facing summary of `PRODUCT_CONTEXT`. The full list
            // is still what `is_context_free` and `context_words` enforce; the
            // row stays short so it wraps cleanly in the registration panel.
            text: "Not based on your name, Lockr or \"master password\"".to_string(),
            met: context_ok,
        },
    ]
}

fn violation_message(
    length_ok: bool,
    maximum_ok: bool,
    strength_ok: bool,
    context_ok: bool,
) -> String {
    if !maximum_ok {
        format!("Master password must be at most {MAX_MASTER_PASSWORD_LENGTH} characters long.")
    } else if !length_ok {
        format!(
            "Master password must be at least {} characters long.",
            MIN_MASTER_PASSWORD_CHARS
        )
    } else if !context_ok {
        "Master password must not be based on your name, Lockr or the words \"master password\"."
            .to_string()
    } else if !strength_ok {
        format!(
            "Master password is too weak. Aim for a strength of {} or better.",
            strength_label(MIN_MASTER_PASSWORD_SCORE)
        )
    } else {
        String::new()
    }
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
            feedback.and_then(|f| f.warning()).map(|w| w.to_string()),
            feedback
                .map(|f| f.suggestions().iter().map(|s| s.to_string()).collect())
                .unwrap_or_default(),
        )
    } else {
        (0, None, Vec::new())
    };

    let strength_ok = maximum_ok && score >= MIN_MASTER_PASSWORD_SCORE;
    let acceptable = length_ok && maximum_ok && strength_ok && context_ok;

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
        error_message: if acceptable {
            String::new()
        } else {
            violation_message(length_ok, maximum_ok, strength_ok, context_ok)
        },
    }
}

/// Typed policy violation for the trusted-layer gate, in the same precedence
/// order as [`violation_message`].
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

    // rust:password-policy - seven characters is below the minimum even when
    // zxcvbn would not call it "common".
    #[test]
    fn rejects_a_password_below_the_minimum_length() {
        let evaluation = evaluate("Alice", "Ab1!xyz");
        assert!(!evaluation.acceptable);
        assert!(!evaluation.length_ok);
        assert!(evaluation.error_message.contains("at least 12"));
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
            .any(|rule| rule.text.contains("At most") && rule.met));

        let over = format!("{at_limit}x");
        let rejected = evaluate("Alice", &over);
        assert!(!rejected.acceptable);
        assert!(rejected.error_message.contains("at most"));
        assert!(
            !rejected
                .rules
                .iter()
                .find(|rule| rule.text.contains("At most"))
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
    }

    // rust:password-policy - a password containing the User's name or a
    // product term is rejected even when it is long and strong enough.
    #[test]
    fn context_rule_rejects_name_and_product_substrings() {
        let evaluation = evaluate("Alice", "Alice-Quartz-Falcon-77");
        assert!(evaluation.length_ok);
        assert!(!evaluation.context_ok);
        assert!(!evaluation.acceptable);
        assert!(
            evaluation.error_message.contains("must not be based"),
            "unexpected error: {}",
            evaluation.error_message
        );

        let product = evaluate("Alice", "Marmalade-Lockr-Falcon-77");
        assert!(!product.context_ok);
        assert!(!product.acceptable);
    }

    // rust:password-policy - every rule row carries its own met state and the
    // strength row uses the same labels as the vault entry strength display.
    #[test]
    fn rules_mark_each_row_and_use_strength_labels() {
        let strong = evaluate("Alice", "Marmalade-Quartz-Falcon-91");
        assert_eq!(strong.rules.len(), 4);
        assert!(strong.rules.iter().all(|rule| rule.met));
        assert_eq!(
            strength_label(MIN_MASTER_PASSWORD_SCORE),
            "Good",
            "the policy floor label changed"
        );
        assert!(strong
            .rules
            .iter()
            .any(|rule| rule.text.contains("Good") && rule.met));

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

    // rust:password-policy - the rule text is generated from the enforcement
    // constants and the product context, so the UI cannot drift from the core.
    #[test]
    fn rules_reflect_the_enforced_thresholds_and_context() {
        let rules = rules(true, true, true, true);
        let text = rules
            .iter()
            .map(|rule| rule.text.as_str())
            .collect::<Vec<_>>()
            .join(" ");
        assert!(rules.iter().all(|rule| rule.met));
        assert!(text.contains(&MIN_MASTER_PASSWORD_CHARS.to_string()));
        assert!(text.contains(strength_label(MIN_MASTER_PASSWORD_SCORE)));
        // The context row is a concise summary; enforcement still uses every
        // entry in `PRODUCT_CONTEXT` (pinned by the context-list test).
        assert!(text.contains("Not based on your name"));
        assert!(text.contains("Lockr"));
        assert!(text.contains("\"master password\""));
    }
}
