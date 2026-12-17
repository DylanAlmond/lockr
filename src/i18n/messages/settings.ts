import { defineMessages } from '../defineMessages';

export const settingsMessages = defineMessages<{
  languageLabel: Record<never, never>;
  languageBeta: Record<never, never>;
  languageBetaOption: { readonly language: string; readonly beta: string };
  profileHeading: Record<never, never>;
  uploadProfilePicture: Record<never, never>;
  vaultDataHeading: Record<never, never>;
  vaultDataHint: Record<never, never>;
  comingSoon: Record<never, never>;
  importVaults: Record<never, never>;
  exportVaults: Record<never, never>;
  dangerZoneHeading: Record<never, never>;
  dangerZoneHint: Record<never, never>;
  deleteAccount: Record<never, never>;
  deleteAccountMessage: Record<never, never>;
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
  },
  languageBetaOption: {
    id: 'settings.language.betaOption',
    defaultMessage: '{language} ({beta})',
    description:
      'Option label for a beta locale in the language selector; language is the autonym and beta is the translated Beta badge'
  },
  profileHeading: {
    id: 'settings.profile.heading',
    defaultMessage: 'Profile',
    description: 'Heading of the profile settings section'
  },
  uploadProfilePicture: {
    id: 'settings.profile.uploadPicture',
    defaultMessage: 'Click to upload profile picture',
    description: 'Accessible name for the profile picture upload control in settings'
  },
  vaultDataHeading: {
    id: 'settings.vaultData.heading',
    defaultMessage: 'Vault Data',
    description: 'Heading of the vault import and export settings section'
  },
  vaultDataHint: {
    id: 'settings.vaultData.hint',
    defaultMessage: 'Import or export your vaults. Coming soon.',
    description:
      'Hint below the vault data heading explaining that import and export are not yet available'
  },
  comingSoon: {
    id: 'settings.vaultData.comingSoon',
    defaultMessage: 'Coming soon',
    description: 'Tooltip on the disabled vault import and export buttons'
  },
  importVaults: {
    id: 'settings.vaultData.import',
    defaultMessage: 'Import Vaults',
    description: 'Label of the disabled button that will import vaults'
  },
  exportVaults: {
    id: 'settings.vaultData.export',
    defaultMessage: 'Export Vaults',
    description: 'Label of the disabled button that will export vaults'
  },
  dangerZoneHeading: {
    id: 'settings.dangerZone.heading',
    defaultMessage: 'Danger Zone',
    description: 'Heading of the destructive profile actions section in settings'
  },
  dangerZoneHint: {
    id: 'settings.dangerZone.hint',
    defaultMessage:
      "Permanently delete your account from this device. This can't be undone.",
    description:
      'Warning hint in the danger zone explaining that profile deletion is permanent'
  },
  deleteAccount: {
    id: 'settings.dangerZone.deleteAccount',
    defaultMessage: 'Delete Account',
    description:
      'CRITICAL: Button and confirmation dialog title for permanently deleting the profile from this device'
  },
  deleteAccountMessage: {
    id: 'settings.dangerZone.deleteMessage',
    defaultMessage:
      "Are you sure you want to continue? This will permanently delete your account profile from this device. This can't be undone.",
    description:
      'CRITICAL: Destructive warning body in the confirmation dialog for deleting the profile'
  }
});
