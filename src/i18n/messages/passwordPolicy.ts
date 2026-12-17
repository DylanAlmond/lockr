import { defineMessages } from '../defineMessages';

export const passwordPolicyMessages = defineMessages<{
  ruleMinLength: { readonly min: number };
  ruleMaxLength: { readonly max: number };
  ruleMinimumStrength: { readonly strength: string };
  ruleContext: Record<never, never>;
  warningStraightRows: Record<never, never>;
  warningShortKeyboardPatterns: Record<never, never>;
  warningRepeatsLikeAaa: Record<never, never>;
  warningRepeatsLikeAbcAbc: Record<never, never>;
  warningTop10Password: Record<never, never>;
  warningTop100Password: Record<never, never>;
  warningCommonPassword: Record<never, never>;
  warningSimilarToCommonPassword: Record<never, never>;
  warningSequencesLikeAbc: Record<never, never>;
  warningRecentYears: Record<never, never>;
  warningSingleWord: Record<never, never>;
  warningDates: Record<never, never>;
  warningNamesAndSurnames: Record<never, never>;
  warningCommonNamesAndSurnames: Record<never, never>;
  suggestionUseAFewWords: Record<never, never>;
  suggestionNoNeedForSymbols: Record<never, never>;
  suggestionAddAnotherWordOrTwo: Record<never, never>;
  suggestionCapitalizationDoesntHelp: Record<never, never>;
  suggestionAllUppercase: Record<never, never>;
  suggestionReversedWords: Record<never, never>;
  suggestionPredictableSubstitutions: Record<never, never>;
  suggestionLongerKeyboardPattern: Record<never, never>;
  suggestionAvoidRepeatedWords: Record<never, never>;
  suggestionAvoidSequences: Record<never, never>;
  suggestionAvoidRecentYears: Record<never, never>;
  suggestionAvoidAssociatedYears: Record<never, never>;
  suggestionAvoidAssociatedDates: Record<never, never>;
}>({
  ruleMinLength: {
    id: 'auth.password.rule.minLength',
    defaultMessage: 'At least {min} characters',
    description:
      'Advisory master password rule for the minimum length; min is supplied by the backend policy'
  },
  ruleMaxLength: {
    id: 'auth.password.rule.maxLength',
    defaultMessage: 'At most {max} characters',
    description:
      'Advisory master password rule for the maximum length; max is supplied by the backend policy'
  },
  ruleMinimumStrength: {
    id: 'auth.password.rule.minimumStrength',
    defaultMessage: 'Strength: {strength} or better',
    description:
      'Advisory master password rule for the minimum strength; strength is the translated strength label'
  },
  ruleContext: {
    id: 'auth.password.rule.context',
    defaultMessage: 'Not based on your name, Lockr or "master password"',
    description:
      'Advisory master password rule forbidding the profile name, Lockr and the words master password'
  },
  warningStraightRows: {
    id: 'auth.password.warning.straightRows',
    defaultMessage: 'Straight rows of keys are easy to guess.',
    description: 'Password strength feedback when the candidate contains a straight keyboard row'
  },
  warningShortKeyboardPatterns: {
    id: 'auth.password.warning.shortKeyboardPatterns',
    defaultMessage: 'Short keyboard patterns are easy to guess.',
    description: 'Password strength feedback when the candidate contains a short keyboard pattern'
  },
  warningRepeatsLikeAaa: {
    id: 'auth.password.warning.repeatsLikeAaa',
    defaultMessage: 'Repeats like "aaa" are easy to guess.',
    description: 'Password strength feedback when the candidate repeats one character'
  },
  warningRepeatsLikeAbcAbc: {
    id: 'auth.password.warning.repeatsLikeAbcAbc',
    defaultMessage:
      'Repeats like "abcabcabc" are only slightly harder to guess than "abc".',
    description: 'Password strength feedback when the candidate repeats a short sequence'
  },
  warningTop10Password: {
    id: 'auth.password.warning.top10Password',
    defaultMessage: 'This is a top-10 common password.',
    description: 'Password strength feedback when the candidate is one of the ten most common passwords'
  },
  warningTop100Password: {
    id: 'auth.password.warning.top100Password',
    defaultMessage: 'This is a top-100 common password.',
    description: 'Password strength feedback when the candidate is one of the hundred most common passwords'
  },
  warningCommonPassword: {
    id: 'auth.password.warning.commonPassword',
    defaultMessage: 'This is a very common password.',
    description: 'Password strength feedback when the candidate is a very common password'
  },
  warningSimilarToCommonPassword: {
    id: 'auth.password.warning.similarToCommonPassword',
    defaultMessage: 'This is similar to a commonly used password.',
    description: 'Password strength feedback when the candidate resembles a common password'
  },
  warningSequencesLikeAbc: {
    id: 'auth.password.warning.sequencesLikeAbc',
    defaultMessage: 'Sequences like abc or 6543 are easy to guess.',
    description: 'Password strength feedback when the candidate contains a predictable sequence'
  },
  warningRecentYears: {
    id: 'auth.password.warning.recentYears',
    defaultMessage: 'Recent years are easy to guess.',
    description: 'Password strength feedback when the candidate contains a recent year'
  },
  warningSingleWord: {
    id: 'auth.password.warning.singleWord',
    defaultMessage: 'A word by itself is easy to guess.',
    description: 'Password strength feedback when the candidate is a single dictionary word'
  },
  warningDates: {
    id: 'auth.password.warning.dates',
    defaultMessage: 'Dates are often easy to guess.',
    description: 'Password strength feedback when the candidate contains a date'
  },
  warningNamesAndSurnames: {
    id: 'auth.password.warning.namesAndSurnames',
    defaultMessage: 'Names and surnames by themselves are easy to guess.',
    description: 'Password strength feedback when the candidate contains a name or surname'
  },
  warningCommonNamesAndSurnames: {
    id: 'auth.password.warning.commonNamesAndSurnames',
    defaultMessage: 'Common names and surnames are easy to guess.',
    description: 'Password strength feedback when the candidate contains a common name or surname'
  },
  suggestionUseAFewWords: {
    id: 'auth.password.suggestion.useAFewWords',
    defaultMessage: 'Use a few words, avoid common phrases.',
    description: 'Password strength suggestion to use a multi-word passphrase'
  },
  suggestionNoNeedForSymbols: {
    id: 'auth.password.suggestion.noNeedForSymbols',
    defaultMessage: 'No need for symbols, digits, or uppercase letters.',
    description: 'Password strength suggestion that symbols, digits and uppercase letters are optional'
  },
  suggestionAddAnotherWordOrTwo: {
    id: 'auth.password.suggestion.addAnotherWordOrTwo',
    defaultMessage: 'Add another word or two. Uncommon words are better.',
    description: 'Password strength suggestion to lengthen the passphrase with uncommon words'
  },
  suggestionCapitalizationDoesntHelp: {
    id: 'auth.password.suggestion.capitalizationDoesntHelp',
    defaultMessage: "Capitalization doesn't help very much.",
    description: 'Password strength suggestion that capitalization adds little strength'
  },
  suggestionAllUppercase: {
    id: 'auth.password.suggestion.allUppercase',
    defaultMessage: 'All-uppercase is almost as easy to guess as all-lowercase.',
    description: 'Password strength suggestion that all-uppercase adds little strength'
  },
  suggestionReversedWords: {
    id: 'auth.password.suggestion.reversedWords',
    defaultMessage: "Reversed words aren't much harder to guess.",
    description: 'Password strength suggestion that reversed words add little strength'
  },
  suggestionPredictableSubstitutions: {
    id: 'auth.password.suggestion.predictableSubstitutions',
    defaultMessage:
      'Predictable substitutions like "@" instead of "a" don\'t help very much.',
    description: 'Password strength suggestion that predictable character substitutions add little strength'
  },
  suggestionLongerKeyboardPattern: {
    id: 'auth.password.suggestion.longerKeyboardPattern',
    defaultMessage: 'Use a longer keyboard pattern with more turns.',
    description: 'Password strength suggestion to use a longer keyboard pattern'
  },
  suggestionAvoidRepeatedWords: {
    id: 'auth.password.suggestion.avoidRepeatedWords',
    defaultMessage: 'Avoid repeated words and characters.',
    description: 'Password strength suggestion to avoid repeated words and characters'
  },
  suggestionAvoidSequences: {
    id: 'auth.password.suggestion.avoidSequences',
    defaultMessage: 'Avoid sequences.',
    description: 'Password strength suggestion to avoid predictable sequences'
  },
  suggestionAvoidRecentYears: {
    id: 'auth.password.suggestion.avoidRecentYears',
    defaultMessage: 'Avoid recent years.',
    description: 'Password strength suggestion to avoid recent years'
  },
  suggestionAvoidAssociatedYears: {
    id: 'auth.password.suggestion.avoidAssociatedYears',
    defaultMessage: 'Avoid years that are associated with you.',
    description: 'Password strength suggestion to avoid years associated with the user'
  },
  suggestionAvoidAssociatedDates: {
    id: 'auth.password.suggestion.avoidAssociatedDates',
    defaultMessage: 'Avoid dates and years that are associated with you.',
    description: 'Password strength suggestion to avoid dates and years associated with the user'
  }
});
