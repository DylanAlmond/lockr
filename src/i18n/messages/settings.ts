import { defineMessages } from '../defineMessages';

export const settingsMessages = defineMessages<{
  languageLabel: Record<never, never>;
  languageBeta: Record<never, never>;
}>({
  languageLabel: {
    id: 'settings.language.label',
    defaultMessage: 'Language',
    description: 'Section heading and accessible name for the language selector'
  },
  languageBeta: {
    id: 'settings.language.beta',
    defaultMessage: 'Beta',
    description: 'Label shown next to a beta locale in the language selector'
  }
});
