import {
  ACCOUNT,
  CARD,
  IDENTITY,
  MASTER_PASSWORD,
  NOTE,
  PERSONAL_VAULT,
  TARGET_VAULT,
  openItem,
  openVault,
  seedProfile,
  type SeededProfile
} from '../fixtures/seed';
import { currentPath, waitForPath, waitForPathMatching } from '../helpers/auth';
import {
  dialogNoteBody,
  fieldInput,
  fieldValue,
  itemRow,
  itemRows,
  kindMenu,
  modal,
  modalButton,
  modalSubmit,
  modalTypeOption,
  moveVaultSelect,
  openMenu,
  panelHeading,
  panelNoteBody,
  panelToolbarButton,
  panelVaultName,
  vaultMenu,
  vaultRow
} from '../helpers/ui';

/**
 * #155: item authoring and destructive actions through the real app.
 *
 * `seedProfile()` (#153) has already registered, created a second vault and
 * created one item of each kind through the UI, so this spec proves creation
 * persisted, edits each kind, proves required-field validation blocks save,
 * moves an item between vaults, cancels and confirms deleting it, and deletes
 * the now-empty target vault (never the last vault).
 *
 * Every store read happens through the rendered list and detail panel, so a
 * silent write failure surfaces as a stale row. Secrets are never revealed or
 * asserted here.
 */
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

const EDITED_ACCOUNT = {
  displayName: 'E2E Account Edited',
  email: 'edited.account@example.test'
};
const EDITED_CARD = {
  cardholder: 'E2E Cardholder Edited',
  brand: 'Mastercard'
};
const EDITED_NOTE = {
  title: 'E2E Note Edited',
  body: 'Edited note body.\nSecond edited line.'
};
const EDITED_IDENTITY = {
  phone: '+1 555 0199',
  city: 'Edited City'
};

const CARD_SUBTITLE = `ending in ${CARD.number.slice(-4)}`;
const EDITED_NOTE_SUBTITLE = EDITED_NOTE.body.split('\n')[0].trim();

function lastIdOf(pathname: string): string {
  const match = pathname.match(new RegExp(`${UUID}$`, 'i'));
  if (!match) {
    throw new Error(`Expected a UUID at the end of ${pathname}`);
  }
  return match[0];
}

/** The list row's label (`h3`) and subtitle, as a person reads them. */
async function expectRow(label: string, subtitle: string): Promise<void> {
  const row = await itemRow(label);
  await expect(row).toBeDisplayed();
  await expect(row.$('.item-meta > span')).toHaveText(subtitle);
}

async function startEditing(): Promise<void> {
  const edit = await panelToolbarButton('Edit');
  await edit.waitForClickable();
  await edit.click();
  await waitForPathMatching(/\/edit$/);
  await expect($('aside .editmode-label')).toHaveText('Editing');
}

async function saveEditing(): Promise<void> {
  const save = await panelToolbarButton('Save');
  await save.waitForClickable();
  await save.click();

  await browser.waitUntil(async () => !(await currentPath()).endsWith('/edit'), {
    timeout: 15_000,
    timeoutMsg: 'Saving the item never left edit mode'
  });
}

describe('item authoring and destructive actions', () => {
  let seed: SeededProfile;

  before(async () => {
    seed = await seedProfile();
  });

  it('shows the four items the fixture created through the UI', async () => {
    const personalId = await openVault(PERSONAL_VAULT);
    expect(personalId).toBe(seed.vaults.personal.id);

    await expectRow(ACCOUNT.displayName, ACCOUNT.email);
    await expectRow(CARD.cardholder, CARD_SUBTITLE);
    await expectRow(NOTE.title, NOTE.body.split('\n')[0].trim());
    await expectRow(IDENTITY.fullName, IDENTITY.email);
    expect((await itemRows()).length).toBe(4);
  });

  it('edits an account and updates the panel and list row', async () => {
    await openVault(PERSONAL_VAULT);
    expect(await openItem(ACCOUNT.displayName)).toBe(seed.items.account.id);

    await startEditing();
    await (await fieldInput('display name')).setValue(EDITED_ACCOUNT.displayName);
    await (await fieldInput('email')).setValue(EDITED_ACCOUNT.email);
    await saveEditing();

    await expect(panelHeading()).toHaveText(EDITED_ACCOUNT.displayName);
    await expect(fieldValue('username')).toHaveText(ACCOUNT.username);
    await expect(fieldValue('email')).toHaveText(EDITED_ACCOUNT.email);

    await expectRow(EDITED_ACCOUNT.displayName, EDITED_ACCOUNT.email);
    await expect(itemRow(ACCOUNT.displayName)).not.toBeExisting();
  });

  it('edits a card and updates the panel and list row', async () => {
    await openVault(PERSONAL_VAULT);
    expect(await openItem(CARD.cardholder)).toBe(seed.items.card.id);

    await startEditing();
    await (await fieldInput('cardholder name')).setValue(EDITED_CARD.cardholder);
    await (await fieldInput('brand')).setValue(EDITED_CARD.brand);
    await saveEditing();

    await expect(panelHeading()).toHaveText(EDITED_CARD.cardholder);
    await expect(fieldValue('cardholder')).toHaveText(EDITED_CARD.cardholder);
    await expect(fieldValue('brand')).toHaveText(EDITED_CARD.brand);

    await expectRow(EDITED_CARD.cardholder, CARD_SUBTITLE);
    await expect(itemRow(CARD.cardholder)).not.toBeExisting();
  });

  it('edits a note and updates the panel body and list subtitle', async () => {
    await openVault(PERSONAL_VAULT);
    expect(await openItem(NOTE.title)).toBe(seed.items.note.id);

    await startEditing();
    await (await fieldInput('title')).setValue(EDITED_NOTE.title);
    await (await panelNoteBody()).setValue(EDITED_NOTE.body);
    await saveEditing();

    await expect(panelHeading()).toHaveText(EDITED_NOTE.title);
    await expect($('aside .note-body')).toHaveText(
      /Edited note body\.[\s\S]*Second edited line\./
    );

    await expectRow(EDITED_NOTE.title, EDITED_NOTE_SUBTITLE);
    await expect(itemRow(NOTE.title)).not.toBeExisting();
  });

  it('edits an identity and updates the panel and list row', async () => {
    await openVault(PERSONAL_VAULT);
    expect(await openItem(IDENTITY.fullName)).toBe(seed.items.identity.id);

    await startEditing();
    await (await fieldInput('phone')).setValue(EDITED_IDENTITY.phone);
    await (await fieldInput('city')).setValue(EDITED_IDENTITY.city);

    // The identity row's subtitle is email-first, so clear the email to make
    // the edited phone the visible subtitle. `setValue('')`/`clearValue()`
    // only run the WebDriver clear command, which does not fire an `input`
    // event in this webview, so type a character and delete it instead: the
    // delete fires the event and commits the empty value to `v-model`.
    const email = await fieldInput('email');
    await email.setValue('x');
    await browser.keys('Backspace');
    expect(await email.getValue()).toBe('');

    await saveEditing();

    await expect(panelHeading()).toHaveText(IDENTITY.fullName);
    await expect(fieldValue('email')).toHaveText('No Value');
    await expect(fieldValue('phone')).toHaveText(EDITED_IDENTITY.phone);
    await expect(fieldValue('city')).toHaveText(EDITED_IDENTITY.city);

    await expectRow(IDENTITY.fullName, EDITED_IDENTITY.phone);
  });

  it('blocks an empty note body with native required-field validation', async () => {
    const pathBefore = await currentPath();

    const newItem = await openMenu(await $('button[name="Create"]'), 'New Item');
    await newItem.click();

    const dialog = await modal();
    await dialog.waitForDisplayed();
    await expect(dialog.$('h2')).toHaveText('New Item');

    const noteOption = await modalTypeOption('Note');
    await noteOption.waitForClickable();
    await noteOption.click();
    await expect(dialog.$('h2')).toHaveText('New Note');

    const body = await dialogNoteBody();
    await body.waitForDisplayed();
    expect(await body.getValue()).toBe('');

    // The body is `required`; the browser must block the submit event itself.
    await modalSubmit().click();

    const validity = await browser.execute(() => {
      const textarea = document.querySelector(
        'div[role="dialog"] textarea.body-input'
      ) as HTMLTextAreaElement | null;

      return textarea
        ? { invalid: textarea.matches(':invalid'), valueMissing: textarea.validity.valueMissing }
        : null;
    });

    expect(validity).not.toBeNull();
    expect(validity?.invalid).toBe(true);
    expect(validity?.valueMissing).toBe(true);

    // No route change and no silent create: the form is still on screen.
    expect(await currentPath()).toBe(pathBefore);
    await expect(dialog).toBeDisplayed();
    await expect(dialog.$('h2')).toHaveText('New Note');

    await (await modalButton('Cancel')).click();
    await dialog.waitForExist({ reverse: true });
    expect(await currentPath()).toBe(pathBefore);
  });

  it('moves the account into the target vault with a fresh item id', async () => {
    await openVault(PERSONAL_VAULT);
    expect(await openItem(EDITED_ACCOUNT.displayName)).toBe(seed.items.account.id);

    const moveAction = await openMenu(await kindMenu('Account'), 'Move to Vault');
    await moveAction.click();

    const dialog = await modal();
    await dialog.waitForDisplayed();
    await expect(dialog.$('h2')).toHaveText('Move to Vault');

    const targetOption = await openMenu(await moveVaultSelect(), TARGET_VAULT);
    await targetOption.click();
    await modalSubmit().click();
    await dialog.waitForExist({ reverse: true });

    await waitForPathMatching(
      new RegExp(`^/vault/${seed.vaults.target.id}/${UUID}$`, 'i')
    );

    const movedId = lastIdOf(await currentPath());
    expect(movedId).not.toBe(seed.items.account.id);

    await expect(panelHeading()).toHaveText(EDITED_ACCOUNT.displayName);
    await expect(panelVaultName()).toHaveText(TARGET_VAULT);
    await expectRow(EDITED_ACCOUNT.displayName, EDITED_ACCOUNT.email);

    // The source vault no longer lists it.
    await openVault(PERSONAL_VAULT);
    await expect(itemRow(EDITED_ACCOUNT.displayName)).not.toBeExisting();
  });

  it('cancels and then confirms deleting the moved item', async () => {
    await openVault(TARGET_VAULT);
    const itemId = await openItem(EDITED_ACCOUNT.displayName);
    const pathWithItem = await currentPath();

    // Cancel leaves both the item and the route intact.
    const cancelAction = await openMenu(await kindMenu('Account'), 'Delete Account');
    await cancelAction.click();

    const dialog = await modal();
    await dialog.waitForDisplayed();
    await expect(dialog.$('h2')).toHaveText(`Delete "${EDITED_ACCOUNT.displayName}"`);
    await expect(dialog.$('p')).toHaveText(
      "Are you sure you want to continue? This can't be undone."
    );

    await (await modalButton('Cancel')).click();
    await dialog.waitForExist({ reverse: true });
    expect(await currentPath()).toBe(pathWithItem);
    await expect(itemRow(EDITED_ACCOUNT.displayName)).toBeDisplayed();

    // Reopen, type the exact label, and confirm.
    const confirmAction = await openMenu(await kindMenu('Account'), 'Delete Account');
    await confirmAction.click();

    const confirmDialog = await modal();
    await confirmDialog.waitForDisplayed();
    await expect(confirmDialog.$('h2')).toHaveText(`Delete "${EDITED_ACCOUNT.displayName}"`);

    await $('#alert-confirmation-input').setValue(EDITED_ACCOUNT.displayName);
    await (await modalButton('Delete')).click();
    await confirmDialog.waitForExist({ reverse: true });

    await waitForPathMatching(
      new RegExp(`^/vault/${seed.vaults.target.id}/?$`, 'i')
    );
    expect(await currentPath()).not.toContain(itemId);
    await expect(itemRow(EDITED_ACCOUNT.displayName)).not.toBeExisting();
    await expect($('.empty-panel p')).toHaveText('Select an item to view details');
  });

  it('rejects a wrong password and then deletes the target vault', async () => {
    await (await vaultRow(TARGET_VAULT)).moveTo();

    const deleteVaultAction = await openMenu(vaultMenu(TARGET_VAULT), 'Delete Vault');
    await deleteVaultAction.click();

    const dialog = await modal();
    await dialog.waitForDisplayed();
    await expect(dialog.$('h2')).toHaveText(`Delete "${TARGET_VAULT}"`);

    const password = await $('#delete-vault-password');
    await password.setValue('definitely-the-wrong-password');
    await modalSubmit().click();

    const error = await $('p.error[role="alert"]');
    await error.waitForDisplayed();
    await expect(error).toHaveText(
      'Could not delete this vault. Check your master password and try again.'
    );
    await expect(dialog).toBeDisplayed();

    // The wrong attempt clears the field; a fresh correct password succeeds.
    await password.setValue(MASTER_PASSWORD);
    await modalSubmit().click();
    await dialog.waitForExist({ reverse: true });

    await waitForPath('/all-items');
    await expect(vaultRow(TARGET_VAULT)).not.toBeExisting();
    await expect(vaultRow(PERSONAL_VAULT)).toBeDisplayed();
  });
});
