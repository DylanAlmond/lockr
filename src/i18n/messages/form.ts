import { defineMessages } from '../defineMessages';

export const formMessages = defineMessages<{
  newAccountTitle: Record<never, never>;
  newCardTitle: Record<never, never>;
  newNoteTitle: Record<never, never>;
  newIdentityTitle: Record<never, never>;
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
  passwordFetchFailed: {
    id: 'form.passwordFetchFailed',
    defaultMessage: "Couldn't load the stored password — password changes were not saved.",
    description:
      'Warning on the account edit form when the stored password could not be loaded and password changes are skipped'
  }
});
