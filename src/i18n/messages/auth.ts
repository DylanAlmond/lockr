import { defineMessages } from '../defineMessages';

export const authMessages = defineMessages<{
  languageSwitch: Record<never, never>;
}>({
  languageSwitch: {
    id: 'auth.language.switch',
    defaultMessage: 'Change language',
    description: 'Tooltip for the compact language selector on the auth screen'
  }
});
