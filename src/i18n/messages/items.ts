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
  }
});
