import { readFileSync } from 'node:fs';
import path from 'node:path';

import { MASTER_PASSWORD } from '../fixtures/profile';
import {
  ACCOUNT,
  CARD,
  IDENTITY,
  NOTE,
  TAG,
  seedProfile
} from '../fixtures/seed';
import {
  currentPath,
  loginProfile,
  logout,
  waitForPath
} from '../helpers/auth';
import {
  fieldInput,
  itemRow,
  itemRows,
  modal,
  navLink,
  openMenu
} from '../helpers/ui';

/**
 * #154: search, settings and about against the real debug app.
 *
 * Search is the load-bearing journey here: the fixture tags the note, and a
 * tag query typed into the ordinary search box must find it. That is the
 * end-to-end proof of the `VaultItem::search_text` tag fix; before it, tags
 * were only reachable through a URL filter no control sets.
 *
 * The rename is asserted outside Settings (sidebar, and the picker after a
 * real logout/login), the delete-account dialog names the *current* profile,
 * and the About version is compared with `tauri.conf.json` read here in the
 * test process, so a renderer-side constant cannot pass.
 */

const RENAMED_PROFILE = 'E2E Profile Renamed';

const ALL_ITEM_LABELS = [
  ACCOUNT.displayName,
  CARD.cardholder,
  NOTE.title,
  IDENTITY.fullName
];

/** The app version the binary was built with, read independently of the UI. */
const APP_VERSION: string = JSON.parse(
  readFileSync(path.resolve(process.cwd(), 'src-tauri', 'tauri.conf.json'), 'utf8')
).version;

/**
 * Item rows re-render asynchronously after the search watcher refetches, so
 * wait for the rendered row count, then assert each expected label.
 *
 * Note: `$$` returns a lazy element array and indexing/iterating it re-resolves
 * each element, so a row found before the list re-renders can become "index out
 * of bounds". Count once, then look rows up by their label selector instead.
 */
async function waitForRowCount(count: number): Promise<void> {
  let actual = -1;

  try {
    await browser.waitUntil(
      async () => {
        actual = (await itemRows()).length;
        return actual === count;
      },
      { timeout: 15_000, timeoutMsg: `The list never showed ${count} row(s)` }
    );
  } catch (error) {
    throw new Error(
      `Expected ${count} item row(s), but the list showed ${actual} (cause: ${(error as Error).message})`
    );
  }
}

async function expectRows(labels: string[]): Promise<void> {
  await waitForRowCount(labels.length);

  for (const label of labels) {
    await expect(itemRow(label)).toBeDisplayed();
  }
}

async function search(query: string): Promise<void> {
  const input = await $('input[name="nav-search"]');
  await input.waitForDisplayed();
  await input.setValue(query);
}

/**
 * Clearing must go through real key events: WebDriver's clear command empties
 * the DOM value without the input event Vue's `v-model` listens for, so the
 * singleton query would stay set and the list would stay filtered.
 */
async function clearSearch(): Promise<void> {
  const input = await $('input[name="nav-search"]');
  await input.click();

  const selectAll = process.platform === 'darwin' ? ['Meta', 'a'] : ['Control', 'a'];
  await browser.keys(selectAll);
  await browser.keys('Backspace');
}

function appMenuButton() {
  return $('.logo-container button[aria-label="Vault Options"]');
}

/** A footer action inside the open modal, matched by its rendered label. */
async function modalFooterButton(
  dialog: ReturnType<typeof $>,
  label: string
): Promise<ReturnType<typeof $>> {
  const buttons = await dialog.$$('footer button');

  for (const button of buttons) {
    if ((await button.getText()).trim() === label) return button;
  }

  throw new Error(`The modal footer has no "${label}" button`);
}

describe('search, settings and about', () => {
  it('searches by name and tag, persists a rename and reports the built version', async () => {
    // 1. Seed through the UI. Ends on the tagged note's detail panel, inside
    //    the Personal vault, so the list holds the four seeded items.
    await seedProfile();
    await expectRows(ALL_ITEM_LABELS);

    // 2. A unique display-name token narrows the list to that one item.
    await search(ACCOUNT.displayName);
    await expectRows([ACCOUNT.displayName]);
    await expect(itemRow(ACCOUNT.displayName)).toBeDisplayed();

    // Clearing the box restores every seeded item.
    await clearSearch();
    await expectRows(ALL_ITEM_LABELS);

    // 3. The note's tag is a search term: only the tagged note remains.
    await search(TAG);
    await expectRows([NOTE.title]);
    await expect(itemRow(NOTE.title)).toBeDisplayed();

    await clearSearch();
    await expectRows(ALL_ITEM_LABELS);

    // 4. Settings: rename the profile. The sidebar name is the shell's copy of
    //    the profile, not the form field.
    const settingsLink = await $('a.settings-link');
    await settingsLink.waitForClickable();
    await settingsLink.click();
    await waitForPath('/settings');
    await expect($('.settings-section h2')).toHaveText('Profile');

    const nameInput = await fieldInput('name');
    await nameInput.waitForDisplayed();
    await nameInput.setValue(RENAMED_PROFILE);

    const save = await $('.profile-form button[type="submit"]');
    await save.waitForClickable();
    await save.click();

    await browser.waitUntil(
      async () => (await $('.user-name').getText()).trim() === RENAMED_PROFILE,
      {
        timeout: 15_000,
        timeoutMsg: 'The sidebar never showed the renamed profile'
      }
    );

    // 5. The rename survives a real logout/login, and the picker tile carries
    //    the new name (proving it is persisted, not just optimistic state).
    await logout();

    const renamedTile = await $(`button.user-button[aria-label="${RENAMED_PROFILE}"]`);
    await expect(renamedTile).toBeDisplayed();
    await expect($('.user-name')).not.toBeExisting();

    await loginProfile(RENAMED_PROFILE, MASTER_PASSWORD);
    await expect($('.user-name')).toHaveText(RENAMED_PROFILE);
    expect(await currentPath()).toBe('/all-items');

    // 6. Delete-account confirmation names the *current* profile and requires
    //    it exactly. The account is never deleted: the dialog is cancelled.
    const settings = await $('a.settings-link');
    await settings.waitForClickable();
    await settings.click();
    await waitForPath('/settings');

    const deleteAccount = await $('.danger-zone button');
    await deleteAccount.waitForClickable();
    await deleteAccount.click();

    const dialog = await modal();
    await dialog.waitForDisplayed();
    await expect(dialog.$('h2')).toHaveText('Delete Account');
    await expect(dialog.$('label')).toHaveText(
      `Type ${RENAMED_PROFILE} to confirm`
    );

    const confirmation = await dialog.$('#alert-confirmation-input');
    const confirmDelete = await modalFooterButton(dialog, 'Delete');

    // A wrong value keeps Delete disabled.
    await confirmation.setValue('E2E Profile');
    await expect(confirmDelete).toBeDisabled();

    // The exact current name enables it.
    await confirmation.setValue(RENAMED_PROFILE);
    await expect(confirmDelete).toBeEnabled();

    const cancel = await modalFooterButton(dialog, 'Cancel');
    await cancel.click();
    await dialog.waitForExist({ reverse: true });
    await expect($('.user-name')).toHaveText(RENAMED_PROFILE);

    // 7. About reports the version from Tauri's app API. `APP_VERSION` comes
    //    from `tauri.conf.json` in this process, so the UI must agree with the
    //    build rather than with a renderer constant.
    const about = await openMenu(appMenuButton(), 'About');
    await about.click();

    const aboutDialog = await modal();
    await aboutDialog.waitForDisplayed();

    const version = await aboutDialog.$('.version');
    await browser.waitUntil(
      async () =>
        (await version.getText()).trim() === `Version Beta ${APP_VERSION}`,
      {
        timeout: 15_000,
        timeoutMsg: `About never showed "Version Beta ${APP_VERSION}"`
      }
    );
    await expect(version).toHaveText(`Version Beta ${APP_VERSION}`);

    const close = await modalFooterButton(aboutDialog, 'Close');
    await close.click();
    await aboutDialog.waitForExist({ reverse: true });

    // 8. `useSearch` is a module singleton, so leave it empty before the spec
    //    ends. Return to All Items and clear explicitly rather than assuming
    //    the earlier clears survived.
    const allItems = await navLink('All Items');
    await allItems.waitForClickable();
    await allItems.click();
    await waitForPath('/all-items');

    await clearSearch();
    await expectRows(ALL_ITEM_LABELS);
    await expect($('input[name="nav-search"]')).toHaveValue('');
  });
});
