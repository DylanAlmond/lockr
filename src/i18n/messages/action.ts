import { defineMessages } from '../defineMessages';

export const actionMessages = defineMessages<{
  copyField: { readonly field: string };
  toggleFieldVisibility: { readonly field: string };
  revealField: { readonly field: string };
  hideField: { readonly field: string };
  moveToVault: Record<never, never>;
  deleteKind: { readonly kind: string };
  favourite: Record<never, never>;
  uploadImage: Record<never, never>;
  viewPassword: Record<never, never>;
  uploadAccountIcon: Record<never, never>;
  uploadCardIcon: Record<never, never>;
  uploadNoteIcon: Record<never, never>;
  uploadIdentityIcon: Record<never, never>;
  uploadIconHint: Record<never, never>;
}>({
  copyField: {
    id: 'action.copyField',
    defaultMessage: 'Copy {field}',
    description:
      'CRITICAL: Accessible name for copying a field value; field is the translated field label'
  },
  toggleFieldVisibility: {
    id: 'action.toggleFieldVisibility',
    defaultMessage: 'Toggle {field} visibility',
    description:
      'CRITICAL: Accessible name for showing or hiding a secret field value; field is the translated field label'
  },
  revealField: {
    id: 'action.revealField',
    defaultMessage: 'Show {field}',
    description:
      'CRITICAL: Accessible label for revealing a masked secret field value; field is the translated field label'
  },
  hideField: {
    id: 'action.hideField',
    defaultMessage: 'Hide {field}',
    description:
      'Accessible label for hiding a revealed secret field value; field is the translated field label'
  },
  moveToVault: {
    id: 'action.moveToVault',
    defaultMessage: 'Move to Vault',
    description: 'Action label and modal title for moving an item into another vault'
  },
  deleteKind: {
    id: 'action.deleteKind',
    defaultMessage: 'Delete {kind}',
    description:
      'CRITICAL: Destructive menu action and unnamed-item confirmation title; kind is the translated kind name'
  },
  favourite: {
    id: 'action.favourite',
    defaultMessage: 'Favourite',
    description: 'Accessible name for the star button that toggles an item favourite state'
  },
  uploadImage: {
    id: 'action.uploadImage',
    defaultMessage: 'Click to upload image',
    description: 'Default accessible name for the icon image upload control'
  },
  uploadAccountIcon: {
    id: 'action.uploadAccountIcon',
    defaultMessage: 'Click to upload account icon',
    description: 'Accessible name for the image upload control on an account form'
  },
  uploadCardIcon: {
    id: 'action.uploadCardIcon',
    defaultMessage: 'Click to upload card icon',
    description: 'Accessible name for the image upload control on a card form'
  },
  uploadNoteIcon: {
    id: 'action.uploadNoteIcon',
    defaultMessage: 'Click to upload note icon',
    description: 'Accessible name for the image upload control on a note form'
  },
  uploadIdentityIcon: {
    id: 'action.uploadIdentityIcon',
    defaultMessage: 'Click to upload identity icon',
    description: 'Accessible name for the image upload control on an identity form'
  },
  uploadIconHint: {
    id: 'action.uploadIconHint',
    defaultMessage: 'Click icon to upload image',
    description: 'Hint shown below the icon upload control on create forms'
  },
  viewPassword: {
    id: 'action.viewPassword',
    defaultMessage: 'View Password',
    description:
      'Accessible name for the eye button that reveals an account password in the item detail view'
  }
});
