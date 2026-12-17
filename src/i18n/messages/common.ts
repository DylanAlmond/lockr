import { defineMessages } from '../defineMessages';

export const commonMessages = defineMessages<{
  probe: { readonly language: string; readonly date: string };
  cancel: Record<never, never>;
  save: Record<never, never>;
  saveChanges: Record<never, never>;
  create: Record<never, never>;
  delete: Record<never, never>;
  edit: Record<never, never>;
  close: Record<never, never>;
  confirm: Record<never, never>;
  move: Record<never, never>;
  addTag: Record<never, never>;
  removeTag: Record<never, never>;
  noValue: Record<never, never>;
  noUser: Record<never, never>;
  untitled: Record<never, never>;
  unknownVault: Record<never, never>;
  copied: Record<never, never>;
  editing: Record<never, never>;
  lastEdited: { readonly date: string };
  loading: Record<never, never>;
  saving: Record<never, never>;
  creating: Record<never, never>;
  deleting: Record<never, never>;
  moving: Record<never, never>;
  noTags: Record<never, never>;
  selectOptionPlaceholder: Record<never, never>;
}>(
  {
    probe: {
      id: 'common.probe',
      defaultMessage: 'Probe: <strong>{language}</strong> ({date})',
      description:
        'Temporary end-to-end i18n probe shown in Settings: active language autonym and locale-formatted date'
    },
    cancel: {
      id: 'common.action.cancel',
      defaultMessage: 'Cancel',
      description: 'Shared action label that dismisses a modal or discards an edit'
    },
    save: {
      id: 'common.action.save',
      defaultMessage: 'Save',
      description: 'Shared action label that commits an edited item or settings form'
    },
    saveChanges: {
      id: 'common.action.saveChanges',
      defaultMessage: 'Save Changes',
      description: 'Action label that commits edited profile settings'
    },
    create: {
      id: 'common.action.create',
      defaultMessage: 'Create',
      description: 'Shared action label that creates a new vault or item'
    },
    delete: {
      id: 'common.action.delete',
      defaultMessage: 'Delete',
      description: 'Shared destructive action label that confirms deletion'
    },
    edit: {
      id: 'common.action.edit',
      defaultMessage: 'Edit',
      description: 'Shared action label that opens the editor for an item'
    },
    close: {
      id: 'common.action.close',
      defaultMessage: 'Close',
      description:
        'Shared action label and accessible name that closes a dialog, informational modal or the platform window'
    },
    confirm: {
      id: 'common.action.confirm',
      defaultMessage: 'Confirm',
      description: 'Default action label for a confirmation dialog'
    },
    move: {
      id: 'common.action.move',
      defaultMessage: 'Move',
      description: 'Action label that confirms moving an item to another vault'
    },
    addTag: {
      id: 'common.action.addTag',
      defaultMessage: 'Add tag',
      description: 'Accessible name for the button that starts adding a tag'
    },
    removeTag: {
      id: 'common.action.removeTag',
      defaultMessage: 'Remove tag',
      description: 'Accessible name for the button that removes a tag from an item'
    },
    noValue: {
      id: 'common.state.noValue',
      defaultMessage: 'No Value',
      description: 'Fallback shown when a field has no stored value'
    },
    noUser: {
      id: 'common.state.noUser',
      defaultMessage: 'No User',
      description: 'Fallback shown when no user profile name is available'
    },
    untitled: {
      id: 'common.state.untitled',
      defaultMessage: 'Untitled',
      description: 'Fallback title for an item with no display name or title'
    },
    unknownVault: {
      id: 'common.state.unknownVault',
      defaultMessage: 'Unknown Vault',
      description: 'Fallback shown when an item parent vault cannot be resolved'
    },
    copied: {
      id: 'common.state.copied',
      defaultMessage: 'Copied!',
      description: 'Transient confirmation shown after a field value is copied'
    },
    editing: {
      id: 'common.state.editing',
      defaultMessage: 'Editing',
      description: 'Heading shown above an item edit form'
    },
    lastEdited: {
      id: 'common.state.lastEdited',
      defaultMessage: 'Last edited {date}',
      description:
        'Timestamp line on every item details or edit view; date is the locale-formatted last-updated date and time'
    },
    loading: {
      id: 'common.state.loading',
      defaultMessage: 'Loading...',
      description: 'State text shown while an asynchronous action is running'
    },
    saving: {
      id: 'common.state.saving',
      defaultMessage: 'Saving…',
      description: 'Busy label on a save button while the request is in flight'
    },
    creating: {
      id: 'common.state.creating',
      defaultMessage: 'Creating…',
      description: 'Busy label on a create button while the request is in flight'
    },
    deleting: {
      id: 'common.state.deleting',
      defaultMessage: 'Deleting…',
      description: 'Busy label on a delete button while the request is in flight'
    },
    moving: {
      id: 'common.state.moving',
      defaultMessage: 'Moving…',
      description: 'Busy label on a move button while the request is in flight'
    },
    noTags: {
      id: 'common.state.noTags',
      defaultMessage: 'No tags.',
      description: 'Empty state shown when an item has no tags'
    },
    selectOptionPlaceholder: {
      id: 'common.placeholder.selectOption',
      defaultMessage: 'Select an option',
      description: 'Default placeholder shown in an unselected select control'
    }
  }
);
