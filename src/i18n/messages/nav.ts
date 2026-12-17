import { defineMessages } from '../defineMessages';

export const navMessages = defineMessages<{
  allItems: Record<never, never>;
  favourites: Record<never, never>;
  recentlyAccessed: Record<never, never>;
  myVaults: Record<never, never>;
  settings: Record<never, never>;
  about: Record<never, never>;
  logout: Record<never, never>;
  back: Record<never, never>;
  forward: Record<never, never>;
  searchPlaceholder: Record<never, never>;
  add: Record<never, never>;
  newVault: Record<never, never>;
  newItem: Record<never, never>;
  editVault: Record<never, never>;
  deleteVault: Record<never, never>;
  vaultOptions: Record<never, never>;
  userIconAlt: Record<never, never>;
  hideDetails: Record<never, never>;
  showDetails: Record<never, never>;
  windowMinimize: Record<never, never>;
  windowMaximize: Record<never, never>;
  windowClose: Record<never, never>;
}>({
  allItems: {
    id: 'nav.allItems',
    defaultMessage: 'All Items',
    description: 'Sidebar navigation link that lists every item across vaults'
  },
  favourites: {
    id: 'nav.favourites',
    defaultMessage: 'Favourites',
    description: 'Sidebar navigation link that filters to favourite items'
  },
  recentlyAccessed: {
    id: 'nav.recentlyAccessed',
    defaultMessage: 'Recently Accessed',
    description: 'Sidebar navigation link that shows recently accessed items'
  },
  myVaults: {
    id: 'nav.myVaults',
    defaultMessage: 'My Vaults',
    description: 'Sidebar section heading above the list of vaults'
  },
  settings: {
    id: 'nav.settings',
    defaultMessage: 'Settings',
    description: 'Navigation label and accessible name for the settings view'
  },
  about: {
    id: 'nav.about',
    defaultMessage: 'About',
    description: 'Account menu item that opens the About modal'
  },
  logout: {
    id: 'nav.logout',
    defaultMessage: 'Logout',
    description: 'Action and accessible name for signing out of the active profile'
  },
  back: {
    id: 'nav.back',
    defaultMessage: 'Back',
    description: 'Accessible name for the back navigation button'
  },
  forward: {
    id: 'nav.forward',
    defaultMessage: 'Forward',
    description: 'Accessible name for the forward navigation button'
  },
  searchPlaceholder: {
    id: 'nav.searchPlaceholder',
    defaultMessage: 'Search...',
    description: 'Placeholder text in the titlebar search input'
  },
  add: {
    id: 'nav.add',
    defaultMessage: 'Add',
    description: 'Short navigation button label that opens the create menu'
  },
  newVault: {
    id: 'nav.newVault',
    defaultMessage: 'New Vault',
    description: 'Create menu item and accessible name for adding a vault'
  },
  newItem: {
    id: 'nav.newItem',
    defaultMessage: 'New Item',
    description: 'Create menu item and button label for adding an item'
  },
  editVault: {
    id: 'nav.editVault',
    defaultMessage: 'Edit Vault',
    description: 'Vault menu item that opens the vault editor'
  },
  deleteVault: {
    id: 'nav.deleteVault',
    defaultMessage: 'Delete Vault',
    description: 'Vault menu item that opens the vault deletion confirmation'
  },
  vaultOptions: {
    id: 'nav.vaultOptions',
    defaultMessage: 'Vault Options',
    description: 'Accessible name for the vault options menu button'
  },
  userIconAlt: {
    id: 'nav.userIconAlt',
    defaultMessage: 'User icon',
    description: 'Alternative text for a user profile icon image in the sidebar'
  },
  hideDetails: {
    id: 'nav.hideDetails',
    defaultMessage: 'Hide details',
    description: 'Accessible name for the panel toggle when the details panel is open'
  },
  showDetails: {
    id: 'nav.showDetails',
    defaultMessage: 'Show details',
    description: 'Accessible name for the panel toggle when the details panel is closed'
  },
  windowMinimize: {
    id: 'nav.windowMinimize',
    defaultMessage: 'Minimize',
    description: 'Accessible name for the platform window minimize control'
  },
  windowMaximize: {
    id: 'nav.windowMaximize',
    defaultMessage: 'Maximize',
    description: 'Accessible name for the platform window maximize control'
  },
  windowClose: {
    id: 'nav.windowClose',
    defaultMessage: 'Close',
    description: 'Accessible name for the platform window close control'
  }
});
