import { defineMessages } from '../defineMessages';

export const itemsMessages = defineMessages<{
  sortDateUpdated: Record<never, never>;
  sortAlphabetical: Record<never, never>;
  sortOldestFirst: Record<never, never>;
  sortNewestFirst: Record<never, never>;
  sortAToZ: Record<never, never>;
  sortZToA: Record<never, never>;
  emptyTitle: Record<never, never>;
  emptyFirstRun: Record<never, never>;
  iconAlt: Record<never, never>;
  cardEndingIn: { readonly last4: string };
  selectItemPrompt: Record<never, never>;
  lastEdited: { readonly date: string };
  kindMenuLabel: { readonly kind: string };
  kindIconAlt: { readonly kind: string };
  noEmail: Record<never, never>;
  accountNotFound: Record<never, never>;
  cardNotFound: Record<never, never>;
  identityNotFound: Record<never, never>;
  noteNotFound: Record<never, never>;
}>({
  sortDateUpdated: {
    id: 'items.sort.dateUpdated',
    defaultMessage: 'Date Updated',
    description: 'Item list sort option that groups and orders by last updated date'
  },
  sortAlphabetical: {
    id: 'items.sort.alphabetical',
    defaultMessage: 'Alphabetical',
    description: 'Item list sort option that groups and orders by display label'
  },
  sortOldestFirst: {
    id: 'items.sort.oldestFirst',
    defaultMessage: 'Oldest First',
    description: 'Accessible name for the sort direction button when old dates come first'
  },
  sortNewestFirst: {
    id: 'items.sort.newestFirst',
    defaultMessage: 'Newest First',
    description: 'Accessible name for the sort direction button when new dates come first'
  },
  sortAToZ: {
    id: 'items.sort.aToZ',
    defaultMessage: 'A-Z',
    description: 'Accessible name for the sort direction button when alphabetical order is ascending'
  },
  sortZToA: {
    id: 'items.sort.zToA',
    defaultMessage: 'Z-A',
    description: 'Accessible name for the sort direction button when alphabetical order is descending'
  },
  emptyTitle: {
    id: 'items.empty.title',
    defaultMessage: 'No items found',
    description: 'Heading in the item list when the current view has no matching items'
  },
  emptyFirstRun: {
    id: 'items.empty.firstRun',
    defaultMessage: 'Add your first item to get started.',
    description: 'Guidance below the empty item list heading'
  },
  iconAlt: {
    id: 'items.iconAlt',
    defaultMessage: 'Item icon',
    description: 'Alternative text for a custom item icon in the item list'
  },
  cardEndingIn: {
    id: 'items.cardEndingIn',
    defaultMessage: 'ending in {last4}',
    description:
      'Item list subtitle fragment for a card whose last four digits are known; last4 is a digit string'
  },
  selectItemPrompt: {
    id: 'items.panel.selectItemPrompt',
    defaultMessage: 'Select an item to view details',
    description: 'Empty-state prompt in the detail panel when no item is selected'
  },
  lastEdited: {
    id: 'items.detail.lastEdited',
    defaultMessage: 'Last edited {date}',
    description:
      'Item detail footer showing when the item was last edited; date is locale-formatted'
  },
  kindMenuLabel: {
    id: 'items.detail.kindMenuLabel',
    defaultMessage: '{kind} Menu',
    description:
      'Accessible name for an item detail overflow menu button; kind is the translated item kind name'
  },
  kindIconAlt: {
    id: 'items.detail.kindIconAlt',
    defaultMessage: '{kind} icon',
    description:
      'Alternative text for an item icon in a detail view; kind is the translated item kind name'
  },
  noEmail: {
    id: 'items.account.noEmail',
    defaultMessage: 'No Email',
    description: 'Fallback shown in the account email field when no email is stored'
  },
  accountNotFound: {
    id: 'items.empty.accountNotFound',
    defaultMessage: 'No account found.',
    description: 'Empty state shown when the selected account item cannot be loaded'
  },
  cardNotFound: {
    id: 'items.empty.cardNotFound',
    defaultMessage: 'No card found.',
    description: 'Empty state shown when the selected card item cannot be loaded'
  },
  identityNotFound: {
    id: 'items.empty.identityNotFound',
    defaultMessage: 'No identity found.',
    description: 'Empty state shown when the selected identity item cannot be loaded'
  },
  noteNotFound: {
    id: 'items.empty.noteNotFound',
    defaultMessage: 'No note found.',
    description: 'Empty state shown when the selected note item cannot be loaded'
  }
});
