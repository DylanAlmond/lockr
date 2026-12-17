import { defineMessages } from '../defineMessages';

export const formMessages = defineMessages<{
  newAccountTitle: Record<never, never>;
  newCardTitle: Record<never, never>;
  newNoteTitle: Record<never, never>;
  newIdentityTitle: Record<never, never>;
  accountNotFound: Record<never, never>;
  cardNotFound: Record<never, never>;
  noteNotFound: Record<never, never>;
  identityNotFound: Record<never, never>;
  passwordFetchFailed: Record<never, never>;
}>({
  newAccountTitle: {
    id: 'form.newAccountTitle',
    defaultMessage: 'New Account',
    description: 'Title of the create account form'
  },
  newCardTitle: {
    id: 'form.newCardTitle',
    defaultMessage: 'New Card',
    description: 'Title of the create card form'
  },
  newNoteTitle: {
    id: 'form.newNoteTitle',
    defaultMessage: 'New Note',
    description: 'Title of the create note form'
  },
  newIdentityTitle: {
    id: 'form.newIdentityTitle',
    defaultMessage: 'New Identity',
    description: 'Title of the create identity form'
  },
  accountNotFound: {
    id: 'form.accountNotFound',
    defaultMessage: 'No account found.',
    description: 'Empty state shown when the account being edited cannot be found'
  },
  cardNotFound: {
    id: 'form.cardNotFound',
    defaultMessage: 'No card found.',
    description: 'Empty state shown when the card being edited cannot be found'
  },
  noteNotFound: {
    id: 'form.noteNotFound',
    defaultMessage: 'No note found.',
    description: 'Empty state shown when the note being edited cannot be found'
  },
  identityNotFound: {
    id: 'form.identityNotFound',
    defaultMessage: 'No identity found.',
    description: 'Empty state shown when the identity being edited cannot be found'
  },
  passwordFetchFailed: {
    id: 'form.passwordFetchFailed',
    defaultMessage: "Couldn't load the stored password — password changes were not saved.",
    description:
      'Warning on the account edit form when the stored password could not be loaded and password changes are skipped'
  }
});
