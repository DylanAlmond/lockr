import type { MessageDescriptor } from './defineMessages';
import { strengthMessages } from './messages/strength';
import { passwordPolicyMessages } from './messages/passwordPolicy';
import { t } from './index';
import type {
  MasterPasswordEvaluation,
  MasterPasswordRule,
  MasterPasswordSuggestionCode,
  MasterPasswordWarningCode
} from '../types/index';

type TextDescriptor = MessageDescriptor<Record<never, never>>;

const STRENGTH_DESCRIPTORS: readonly TextDescriptor[] = [
  strengthMessages.veryWeak,
  strengthMessages.weak,
  strengthMessages.fair,
  strengthMessages.good,
  strengthMessages.excellent
];

/** Localized strength band label for a zxcvbn score (0-4). */
export function passwordStrengthLabel(score: number): string {
  const index = Number.isFinite(score) ? Math.min(4, Math.max(0, Math.trunc(score))) : 0;
  return t(STRENGTH_DESCRIPTORS[index] ?? strengthMessages.veryWeak);
}

type RuleEvaluation = Pick<
  MasterPasswordEvaluation,
  'minimumLength' | 'maximumLength' | 'minimumScore'
>;

/**
 * Resolve a backend rule code to localized copy. Thresholds and the strength
 * floor are interpolated from the evaluation so the UI cannot drift from the
 * enforced policy; unknown newer codes are ignored rather than shown raw.
 */
export function masterPasswordRuleText(
  rule: Pick<MasterPasswordRule, 'code'> | { readonly code: string },
  evaluation: RuleEvaluation
): string | null {
  switch (rule.code) {
    case 'min_length':
      return t(passwordPolicyMessages.ruleMinLength, { min: evaluation.minimumLength });
    case 'max_length':
      return t(passwordPolicyMessages.ruleMaxLength, { max: evaluation.maximumLength });
    case 'minimum_strength':
      return t(passwordPolicyMessages.ruleMinimumStrength, {
        strength: passwordStrengthLabel(evaluation.minimumScore)
      });
    case 'context':
      return t(passwordPolicyMessages.ruleContext);
    default:
      return null;
  }
}

const WARNING_DESCRIPTORS: Record<MasterPasswordWarningCode, TextDescriptor> = {
  straight_rows_of_keys: passwordPolicyMessages.warningStraightRows,
  short_keyboard_patterns: passwordPolicyMessages.warningShortKeyboardPatterns,
  repeats_like_aaa: passwordPolicyMessages.warningRepeatsLikeAaa,
  repeats_like_abc_abc: passwordPolicyMessages.warningRepeatsLikeAbcAbc,
  top_10_password: passwordPolicyMessages.warningTop10Password,
  top_100_password: passwordPolicyMessages.warningTop100Password,
  common_password: passwordPolicyMessages.warningCommonPassword,
  similar_to_common_password: passwordPolicyMessages.warningSimilarToCommonPassword,
  sequences_like_abc: passwordPolicyMessages.warningSequencesLikeAbc,
  recent_years: passwordPolicyMessages.warningRecentYears,
  single_word: passwordPolicyMessages.warningSingleWord,
  dates: passwordPolicyMessages.warningDates,
  names_and_surnames: passwordPolicyMessages.warningNamesAndSurnames,
  common_names_and_surnames: passwordPolicyMessages.warningCommonNamesAndSurnames
};

const SUGGESTION_DESCRIPTORS: Record<MasterPasswordSuggestionCode, TextDescriptor> = {
  use_a_few_words: passwordPolicyMessages.suggestionUseAFewWords,
  no_need_for_symbols: passwordPolicyMessages.suggestionNoNeedForSymbols,
  add_another_word_or_two: passwordPolicyMessages.suggestionAddAnotherWordOrTwo,
  capitalization_doesnt_help: passwordPolicyMessages.suggestionCapitalizationDoesntHelp,
  all_uppercase: passwordPolicyMessages.suggestionAllUppercase,
  reversed_words: passwordPolicyMessages.suggestionReversedWords,
  predictable_substitutions: passwordPolicyMessages.suggestionPredictableSubstitutions,
  longer_keyboard_pattern: passwordPolicyMessages.suggestionLongerKeyboardPattern,
  avoid_repeated_words: passwordPolicyMessages.suggestionAvoidRepeatedWords,
  avoid_sequences: passwordPolicyMessages.suggestionAvoidSequences,
  avoid_recent_years: passwordPolicyMessages.suggestionAvoidRecentYears,
  avoid_associated_years: passwordPolicyMessages.suggestionAvoidAssociatedYears,
  avoid_associated_dates: passwordPolicyMessages.suggestionAvoidAssociatedDates
};

function lookupDescriptor(
  descriptors: Record<string, TextDescriptor>,
  code: string | null | undefined
): string | null {
  if (!code || !Object.prototype.hasOwnProperty.call(descriptors, code)) return null;
  const descriptor = descriptors[code];
  return descriptor ? t(descriptor) : null;
}

/** Localized zxcvbn warning for a stable backend warning code, or null. */
export function masterPasswordWarningText(code: string | null | undefined): string | null {
  return lookupDescriptor(WARNING_DESCRIPTORS, code);
}

/** Localized zxcvbn suggestion for a stable backend suggestion code, or null. */
export function masterPasswordSuggestionText(code: string | null | undefined): string | null {
  return lookupDescriptor(SUGGESTION_DESCRIPTORS, code);
}
