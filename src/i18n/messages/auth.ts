import { defineMessages } from '../defineMessages';

export const authMessages = defineMessages<{
  languageSwitch: Record<never, never>;
  masterPasswordPlaceholder: Record<never, never>;
  unlock: Record<never, never>;
  tryAgainIn: { readonly duration: string };
  newUser: Record<never, never>;
  registerNamePlaceholder: Record<never, never>;
  registerMasterPasswordPlaceholder: Record<never, never>;
  createAndUnlock: Record<never, never>;
  passwordRulesTitle: Record<never, never>;
  passwordStrength: { readonly strength: string };
  durationHours: { readonly count: number };
  durationMinutes: { readonly count: number };
  durationSeconds: { readonly count: number };
}>({
  languageSwitch: {
    id: 'auth.language.switch',
    defaultMessage: 'Change language',
    description: 'Tooltip for the compact language selector on the auth screen'
  },
  masterPasswordPlaceholder: {
    id: 'auth.login.masterPasswordPlaceholder',
    defaultMessage: 'Enter your master password...',
    description: 'Placeholder in the master password input on the login screen'
  },
  unlock: {
    id: 'auth.login.unlock',
    defaultMessage: 'Unlock',
    description: 'Submit button label on the login screen that unlocks the selected profile'
  },
  tryAgainIn: {
    id: 'auth.login.tryAgainIn',
    defaultMessage: 'Try again in {duration}',
    description:
      'Disabled login button label while the installation-wide lockout is active; duration is the localized remaining time'
  },
  newUser: {
    id: 'auth.newUser',
    defaultMessage: 'New User',
    description:
      'Label and accessible name for the tile that starts creating a new profile on the auth picker'
  },
  registerNamePlaceholder: {
    id: 'auth.register.namePlaceholder',
    defaultMessage: 'Enter a new user name...',
    description: 'Placeholder in the profile name input on the registration screen'
  },
  registerMasterPasswordPlaceholder: {
    id: 'auth.register.masterPasswordPlaceholder',
    defaultMessage: 'Enter a new master password...',
    description: 'Placeholder in the master password input on the registration screen'
  },
  createAndUnlock: {
    id: 'auth.register.createAndUnlock',
    defaultMessage: 'Create & Unlock',
    description:
      'Submit button label on the registration screen that creates the profile and unlocks it'
  },
  passwordRulesTitle: {
    id: 'auth.password.rulesTitle',
    defaultMessage: 'Master password rules',
    description: 'Heading above the advisory master password rules on the registration screen'
  },
  passwordStrength: {
    id: 'auth.password.strength',
    defaultMessage: 'Strength: {strength}',
    description:
      'Password strength line on registration; strength is the localized strength label for the current score'
  },
  durationHours: {
    id: 'auth.duration.hours',
    defaultMessage: '{count, plural, one{# hour} other{# hours}}',
    description: 'Localized hour component of a lockout countdown'
  },
  durationMinutes: {
    id: 'auth.duration.minutes',
    defaultMessage: '{count, plural, one{# minute} other{# minutes}}',
    description: 'Localized minute component of a lockout countdown'
  },
  durationSeconds: {
    id: 'auth.duration.seconds',
    defaultMessage: '{count, plural, one{# second} other{# seconds}}',
    description: 'Localized second component of a lockout countdown'
  }
});
