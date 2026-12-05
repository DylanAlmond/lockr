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

/// ASVS 6.2.1 requires at least 8 characters and recommends 15. Lockr uses
/// 12: comfortably above the minimum, long enough to combine several words,
/// and still practical for a desktop password manager.
pub const MIN_MASTER_PASSWORD_CHARS: usize = 12;

/// zxcvbn returns 0-4; 3 is the documented "safely strong" floor.
pub const MIN_MASTER_PASSWORD_SCORE: u8 = 3;

/// Product and policy terms that a master password must not be based on.
pub const PRODUCT_CONTEXT: [&str; 3] = ["lockr", "lockr password manager", "master password"];

/// The result the registration screen renders. It carries no secret: only
/// rule status, a score and advisory text.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MasterPasswordEvaluation {
    pub acceptable: bool,
    pub length_ok: bool,
    pub strength_ok: bool,
    pub score: u8,
    pub minimum_length: usize,
    pub minimum_score: u8,
    pub warning: Option<String>,
    pub suggestions: Vec<String>,
    /// Rule text rendered by the registration screen. It is generated from
    /// the same constants and context list the core enforces, so the UI cannot
    /// silently disagree with them.
    pub rules: Vec<String>,
    /// The policy error for a rejected candidate; empty when acceptable.
    pub error_message: String,
}

/// Rule text for the registration screen, generated from the enforcement
/// constants and [`PRODUCT_CONTEXT`].
pub fn rules() -> Vec<String> {
    let terms = PRODUCT_CONTEXT
        .iter()
        .map(|term| format!("\"{term}\""))
        .collect::<Vec<_>>()
        .join(", ");
    vec![
        format!("At least {} characters", MIN_MASTER_PASSWORD_CHARS),
        format!(
            "zxcvbn strength score {} of 4 or higher",
            MIN_MASTER_PASSWORD_SCORE
        ),
        format!("Not based on your name or the terms: {terms}"),
    ]
}

fn violation_message(length_ok: bool) -> String {
    if !length_ok {
        format!(
            "Master password must be at least {} characters long.",
            MIN_MASTER_PASSWORD_CHARS
        )
    } else {
        format!(
            "Master password is too weak. Use at least {} characters and a zxcvbn score of {} or higher, and avoid your name and product terms.",
            MIN_MASTER_PASSWORD_CHARS, MIN_MASTER_PASSWORD_SCORE
        )
    }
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
    let entropy = entropy_for(name, password);
    let score = u8::from(entropy.score());

    let feedback = entropy.feedback();
    let warning = feedback.and_then(|f| f.warning()).map(|w| w.to_string());
    let suggestions = feedback
        .map(|f| f.suggestions().iter().map(|s| s.to_string()).collect())
        .unwrap_or_default();

    let length_ok = password.chars().count() >= MIN_MASTER_PASSWORD_CHARS;
    let strength_ok = score >= MIN_MASTER_PASSWORD_SCORE;
    let acceptable = length_ok && strength_ok;

    MasterPasswordEvaluation {
        acceptable,
        length_ok,
        strength_ok,
        score,
        minimum_length: MIN_MASTER_PASSWORD_CHARS,
        minimum_score: MIN_MASTER_PASSWORD_SCORE,
        warning,
        suggestions,
        rules: rules(),
        error_message: if acceptable {
            String::new()
        } else {
            violation_message(length_ok)
        },
    }
}

/// The trusted-layer gate used by registration.
pub fn ensure_master_password(name: &str, password: &str) -> Result<(), String> {
    let evaluation = evaluate(name, password);
    if evaluation.acceptable {
        Ok(())
    } else {
        Err(evaluation.error_message)
    }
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

    // rust:password-policy - a long, non-context passphrase is accepted.
    #[test]
    fn accepts_a_strong_passphrase() {
        let evaluation = evaluate("Alice", "Marmalade-Quartz-Falcon-91");
        assert!(
            evaluation.acceptable,
            "a strong passphrase was rejected: score {} warning {:?}",
            evaluation.score,
            evaluation.warning
        );
        assert!(evaluation.length_ok);
        assert!(evaluation.strength_ok);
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
        let rules = rules().join(" ");
        assert!(rules.contains(&MIN_MASTER_PASSWORD_CHARS.to_string()));
        assert!(rules.contains(&MIN_MASTER_PASSWORD_SCORE.to_string()));
        for product in PRODUCT_CONTEXT {
            assert!(rules.contains(product), "rule text omits {product}");
        }
    }
}
