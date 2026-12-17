/**
 * Deterministic, UI-only seed helpers for the native E2E suite (#153).
 *
 * Everything here drives the real debug app through the controls a person
 * uses. There is no IPC mocking, no `browser.tauri`, and no hidden app
 * command: registration, vault creation, item creation and tagging all go
 * through the renderer.
 *
 * Determinism and isolation rest on the runner, not on random names: each
 * spec runs in its own process with a throwaway app data directory
 * (`scripts/e2e/run.mjs`), so these fixed values are safe and make failures
 * reproducible. #154 and #155 are expected to import these constants and
 * helpers rather than inventing their own fixture.
 */
import { PERSONAL_VAULT, PROFILE_NAME } from './profile';
import { currentPath, registerProfile, waitForPathMatching } from '../helpers/auth';
import {
  closeDetailPanelIfOpen,
  dialogFieldInput,
  dialogNoteBody,
  itemRow,
  modal,
  modalSubmit,
  modalTypeOption,
  openMenu,
  panelToolbarButton,
  tagItem,
  vaultLink,
  vaultRow
} from '../helpers/ui';

export type ItemKind = 'account' | 'card' | 'note' | 'identity';

export interface AccountValues {
  displayName: string;
  username: string;
  email: string;
  password: string;
}

export interface CardValues {
  cardholder: string;
  brand: string;
  expiryMonth: string;
  expiryYear: string;
  number: string;
  securityCode: string;
  pin: string;
}

export interface NoteValues {
  title: string;
  body: string;
}

export interface IdentityValues {
  fullName: string;
  email: string;
  phone: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  postalCode: string;
  country: string;
}

/** The second vault `seedProfile` creates; the first is `PERSONAL_VAULT`. */
export const TARGET_VAULT = 'Target Vault';

export const ACCOUNT: AccountValues = {
  displayName: 'E2E Account',
  username: 'e2e.account',
  email: 'e2e.account@example.test',
  password: 'Account-Pass-91!'
};

export const CARD: CardValues = {
  cardholder: 'E2E Cardholder',
  brand: 'Visa',
  expiryMonth: '07',
  expiryYear: '2030',
  number: '4111 1111 1111 1234',
  securityCode: '123',
  pin: '4321'
};

export const NOTE: NoteValues = {
  title: 'E2E Note',
  body: 'E2E note body.\nSecond line for the detail panel.'
};

export const IDENTITY: IdentityValues = {
  fullName: 'E2E Identity',
  email: 'e2e.identity@example.test',
  phone: '+1 555 0100',
  addressLine1: '1 Test Street',
  addressLine2: 'Suite 2',
  city: 'Testville',
  postalCode: '12345',
  country: 'Testland'
};

/** Added to the note in edit mode so #154 can search by tag. */
export const TAG = 'e2e-tag';

/** Display masks pinned by `src/util/secrets.ts`; literals keep the test independent. */
export const ACCOUNT_PASSWORD_MASK = '••••••••••••••••';
export const CARD_NUMBER_MASK = `•••• •••• •••• ${CARD.number.slice(-4)}`;
export const CARD_SECURITY_CODE_MASK = '•••';
export const CARD_PIN_MASK = '••••';

/** A UUID as routes render it; shared by both specs and the fixture. */
export const UUID_PATTERN = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/**
 * `/vault/<vaultId>` and `/vault/<vaultId>/<itemId>` both end in a UUID; the
 * last segment is therefore whichever id the route is about.
 */
export function lastIdOf(pathname: string): string {
  const match = pathname.match(new RegExp(`${UUID_PATTERN}$`, 'i'));
  if (!match) {
    throw new Error(`Expected a UUID at the end of ${pathname}`);
  }
  return match[0];
}

function itemPath(vaultId: string, itemId: string): string {
  return `/vault/${vaultId}/${itemId}`;
}

function vaultPath(vaultId: string): string {
  return `/vault/${vaultId}`;
}

export interface SeededVault {
  id: string;
  path: string;
}

export interface SeededItem {
  id: string;
  path: string;
}

export interface SeededProfile {
  profile: string;
  tag: string;
  vaults: {
    personal: SeededVault;
    target: SeededVault;
  };
  items: {
    account: SeededItem;
    card: SeededItem;
    note: SeededItem;
    identity: SeededItem;
  };
}

/**
 * Create a vault through the sidebar's `New Vault` control. Creation lands on
 * `/vault/<id>`; the row is awaited so the sidebar's async refresh has
 * committed before the next helper clicks it.
 */
export async function createVault(name: string): Promise<string> {
  const create = await $('.vaults-header button[aria-label="New Vault"]');
  await create.waitForClickable();
  await create.click();

  const dialog = await modal();
  await dialog.waitForDisplayed();
  await expect(dialog.$('h2')).toHaveText('New Vault');

  await dialogFieldInput('name').setValue(name);
  await modalSubmit().click();

  await dialog.waitForExist({ reverse: true });
  await waitForPathMatching(new RegExp(`^/vault/${UUID_PATTERN}$`, 'i'));
  await (await vaultRow(name)).waitForDisplayed();

  return lastIdOf(await currentPath());
}

/** Open a vault from the sidebar and return its id. */
export async function openVault(name: string): Promise<string> {
  const link = await vaultLink(name);
  await link.waitForClickable();
  await link.click();

  await waitForPathMatching(new RegExp(`^/vault/${UUID_PATTERN}/?$`, 'i'));
  return lastIdOf(await currentPath());
}

/** Open the `Add` menu's item picker and choose a kind. */
async function chooseItemKind(kind: ItemKind): Promise<void> {
  const add = await $('button[name="Create"]');
  const newItem = await openMenu(add, 'New Item');
  await newItem.click();

  const dialog = await modal();
  await dialog.waitForDisplayed();
  await expect(dialog.$('h2')).toHaveText('New Item');

  const labels: Record<ItemKind, string> = {
    account: 'Account',
    card: 'Card',
    note: 'Note',
    identity: 'Identity'
  };

  const option = await modalTypeOption(labels[kind]);
  await option.waitForClickable();
  await option.click();

  await expect(dialog.$('h2')).toHaveText(`New ${labels[kind]}`);
}

async function fillAccount(values: AccountValues): Promise<void> {
  await dialogFieldInput('display name').setValue(values.displayName);
  await dialogFieldInput('username').setValue(values.username);
  await dialogFieldInput('email').setValue(values.email);
  await dialogFieldInput('password').setValue(values.password);
}

async function fillCard(values: CardValues): Promise<void> {
  await dialogFieldInput('cardholder name').setValue(values.cardholder);
  await dialogFieldInput('brand').setValue(values.brand);
  await dialogFieldInput('expiry month').setValue(values.expiryMonth);
  await dialogFieldInput('expiry year').setValue(values.expiryYear);
  await dialogFieldInput('card number').setValue(values.number);
  await dialogFieldInput('security code').setValue(values.securityCode);
  await dialogFieldInput('pin').setValue(values.pin);
}

async function fillNote(values: NoteValues): Promise<void> {
  await dialogFieldInput('title').setValue(values.title);
  await dialogNoteBody().setValue(values.body);
}

async function fillIdentity(values: IdentityValues): Promise<void> {
  await dialogFieldInput('full name').setValue(values.fullName);
  await dialogFieldInput('email').setValue(values.email);
  await dialogFieldInput('phone').setValue(values.phone);
  await dialogFieldInput('address line 1').setValue(values.addressLine1);
  await dialogFieldInput('address line 2').setValue(values.addressLine2);
  await dialogFieldInput('city').setValue(values.city);
  await dialogFieldInput('postal code').setValue(values.postalCode);
  await dialogFieldInput('country').setValue(values.country);
}

export async function createItem(kind: 'account', values: AccountValues): Promise<string>;
export async function createItem(kind: 'card', values: CardValues): Promise<string>;
export async function createItem(kind: 'note', values: NoteValues): Promise<string>;
export async function createItem(kind: 'identity', values: IdentityValues): Promise<string>;
/**
 * Create one item of `kind` from the current vault route. The vault picker is
 * prefilled from the route (`NewItemModal` -> form `defaultVaultId`), which is
 * why callers must `openVault` first. Returns the new item id.
 */
export async function createItem(
  kind: ItemKind,
  values: AccountValues | CardValues | NoteValues | IdentityValues
): Promise<string> {
  await chooseItemKind(kind);

  switch (kind) {
    case 'account':
      await fillAccount(values as AccountValues);
      break;
    case 'card':
      await fillCard(values as CardValues);
      break;
    case 'note':
      await fillNote(values as NoteValues);
      break;
    case 'identity':
      await fillIdentity(values as IdentityValues);
      break;
  }

  const dialog = await modal();
  await modalSubmit().click();
  await dialog.waitForExist({ reverse: true });
  await waitForPathMatching(
    new RegExp(`^/vault/${UUID_PATTERN}/${UUID_PATTERN}$`, 'i')
  );

  return lastIdOf(await currentPath());
}

/**
 * Open an already-listed item by its visible label, wait for the matching
 * detail panel and return the item id from the route.
 */
export async function openItem(label: string): Promise<string> {
  // The panel is a slide-over below 1140px, so it can cover the list after a
  // create/edit. The CI runners are narrower than a desktop window.
  await closeDetailPanelIfOpen();

  const row = await itemRow(label);
  await row.waitForClickable();
  await row.click();

  await waitForPathMatching(new RegExp(`/${UUID_PATTERN}$`, 'i'));

  const heading = await $('aside h1.display-name');
  await browser.waitUntil(async () => (await heading.getText()).trim() === label, {
    timeout: 15_000,
    timeoutMsg: `The detail panel never showed "${label}"`
  });

  return lastIdOf(await currentPath());
}

/** Enter edit mode for the open item and commit an extra tag. */
export async function addTagToEditingItem(tag: string): Promise<void> {
  const edit = await panelToolbarButton('Edit');
  await edit.waitForClickable();
  await edit.click();
  await waitForPathMatching(/\/edit$/);

  await expect($('aside .editmode-label')).toHaveText('Editing');

  const addTag = await $('aside button[aria-label="Add tag"]');
  await addTag.waitForClickable();
  await addTag.click();

  const input = await $('aside input.tag-input');
  await input.waitForDisplayed();
  await input.setValue(tag);
  await browser.keys('Enter');

  await (await tagItem(tag)).waitForDisplayed();

  const save = await panelToolbarButton('Save');
  await save.waitForClickable();
  await save.click();

  await browser.waitUntil(async () => !(await currentPath()).endsWith('/edit'), {
    timeout: 15_000,
    timeoutMsg: 'Saving the tag never left edit mode'
  });
  await (await tagItem(tag)).waitForDisplayed();
}

/**
 * The full reusable fixture: register, create a second vault, create one item
 * of each kind in `Personal`, and tag the note. Ends on the note's detail
 * panel, with the note tag persisted.
 */
export async function seedProfile(): Promise<SeededProfile> {
  await registerProfile();
  await expect($('.user-name')).toHaveText(PROFILE_NAME);

  const targetId = await createVault(TARGET_VAULT);
  const personalId = await openVault(PERSONAL_VAULT);

  const accountId = await createItem('account', ACCOUNT);
  const cardId = await createItem('card', CARD);
  const noteId = await createItem('note', NOTE);
  const identityId = await createItem('identity', IDENTITY);

  // Create forms have no tag editor, so the tag is added from edit mode.
  await openItem(NOTE.title);
  await addTagToEditingItem(TAG);

  return {
    profile: PROFILE_NAME,
    tag: TAG,
    vaults: {
      personal: { id: personalId, path: vaultPath(personalId) },
      target: { id: targetId, path: vaultPath(targetId) }
    },
    items: {
      account: { id: accountId, path: itemPath(personalId, accountId) },
      card: { id: cardId, path: itemPath(personalId, cardId) },
      note: { id: noteId, path: itemPath(personalId, noteId) },
      identity: { id: identityId, path: itemPath(personalId, identityId) }
    }
  };
}
