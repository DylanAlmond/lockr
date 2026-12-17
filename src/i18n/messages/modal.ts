import { defineMessages } from '../defineMessages';

export const modalMessages = defineMessages<{
  confirmPrompt: { readonly value: string };
  deleteTitle: { readonly name: string };
  deleteUnnamedTitle: { readonly kind: string };
  deleteMessage: Record<never, never>;
  deleteVaultTitle: { readonly name: string };
  deleteVaultBody: Record<never, never>;
  deleteVaultFailure: Record<never, never>;
  moveItemDescription: { readonly item: string };
  moveItemDescriptionFallback: Record<never, never>;
  moveItemNoVaults: Record<never, never>;
  vaultEditTitle: Record<never, never>;
  vaultNewTitle: Record<never, never>;
  newItemTitle: Record<never, never>;
}>({
  confirmPrompt: {
    id: 'modal.confirmPrompt',
    defaultMessage: 'Type <strong><bdi>{value}</bdi></strong> to confirm',
    description:
      'Label above the typed confirmation input; value is the item or profile name the user must retype'
  },
  deleteTitle: {
    id: 'modal.delete.title',
    defaultMessage: 'Delete "{name}"',
    description:
      'CRITICAL: Confirmation title for deleting a named item; name is the user-generated item name'
  },
  deleteUnnamedTitle: {
    id: 'modal.delete.unnamedTitle',
    defaultMessage: 'Delete {kind}',
    description:
      'CRITICAL: Confirmation title for deleting an unnamed item; kind is the translated item kind name'
  },
  deleteMessage: {
    id: 'modal.delete.message',
    defaultMessage: "Are you sure you want to continue? This can't be undone.",
    description: 'CRITICAL: Body copy in the confirmation dialog for deleting an item'
  },
  deleteVaultTitle: {
    id: 'modal.deleteVault.title',
    defaultMessage: 'Delete "{name}"',
    description:
      'CRITICAL: Confirmation title for deleting a vault; name is the user-generated vault name'
  },
  deleteVaultBody: {
    id: 'modal.deleteVault.body',
    defaultMessage:
      "This permanently removes the vault from your profile and moves its file aside. This can't be undone from the app. Enter your master password to confirm.",
    description:
      'CRITICAL: Destructive warning body in the vault deletion confirmation dialog'
  },
  deleteVaultFailure: {
    id: 'modal.deleteVault.failure',
    defaultMessage:
      'Could not delete this vault. Check your master password and try again.',
    description:
      'CRITICAL: Generic failure message when vault deletion is rejected for any reason'
  },
  moveItemDescription: {
    id: 'modal.moveItem.description',
    defaultMessage: 'Choose a vault to move "{item}" to.',
    description:
      'Move item dialog instruction when the active item has a display label; item is user-generated'
  },
  moveItemDescriptionFallback: {
    id: 'modal.moveItem.descriptionFallback',
    defaultMessage: 'Choose a vault to move this item to.',
    description: 'Move item dialog instruction when the active item has no display label'
  },
  moveItemNoVaults: {
    id: 'modal.moveItem.noVaults',
    defaultMessage: 'No other unlocked vaults available to move this item to.',
    description: 'Hint shown when there is no destination vault for moving an item'
  },
  vaultEditTitle: {
    id: 'modal.vault.editTitle',
    defaultMessage: 'Edit Vault',
    description: 'Title of the modal that edits an existing vault'
  },
  vaultNewTitle: {
    id: 'modal.vault.newTitle',
    defaultMessage: 'New Vault',
    description: 'Title of the modal that creates a new vault'
  },
  newItemTitle: {
    id: 'modal.newItem.title',
    defaultMessage: 'New Item',
    description: 'Title of the picker modal that starts creating a new item'
  }
});
