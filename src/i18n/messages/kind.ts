import { defineMessages } from '../defineMessages';

export const kindMessages = defineMessages<{
  accountName: Record<never, never>;
  accountDescription: Record<never, never>;
  cardName: Record<never, never>;
  cardDescription: Record<never, never>;
  noteName: Record<never, never>;
  noteDescription: Record<never, never>;
  identityName: Record<never, never>;
  identityDescription: Record<never, never>;
}>({
  accountName: {
    id: 'kind.account.name',
    defaultMessage: 'Account',
    description: 'Display name of the account item kind (a login)'
  },
  accountDescription: {
    id: 'kind.account.description',
    defaultMessage: 'Logins, emails, passwords',
    description: 'Short description of the account item kind in the new item picker'
  },
  cardName: {
    id: 'kind.card.name',
    defaultMessage: 'Card',
    description: 'Display name of the card item kind (a payment card)'
  },
  cardDescription: {
    id: 'kind.card.description',
    defaultMessage: 'Bank Cards, Credit Cards',
    description: 'Short description of the card item kind in the new item picker'
  },
  noteName: {
    id: 'kind.note.name',
    defaultMessage: 'Note',
    description: 'Display name of the note item kind (freeform text)'
  },
  noteDescription: {
    id: 'kind.note.description',
    defaultMessage: 'Plain note with a body',
    description: 'Short description of the note item kind in the new item picker'
  },
  identityName: {
    id: 'kind.identity.name',
    defaultMessage: 'Identity',
    description: 'Display name of the identity item kind (personal details)'
  },
  identityDescription: {
    id: 'kind.identity.description',
    defaultMessage: 'Names, addresses, contacts',
    description: 'Short description of the identity item kind in the new item picker'
  }
});
