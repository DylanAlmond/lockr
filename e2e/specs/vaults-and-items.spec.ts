import { PERSONAL_VAULT } from '../fixtures/profile';
import {
  ACCOUNT,
  ACCOUNT_PASSWORD_MASK,
  CARD,
  CARD_NUMBER_MASK,
  CARD_PIN_MASK,
  CARD_SECURITY_CODE_MASK,
  IDENTITY,
  NOTE,
  TAG,
  TARGET_VAULT,
  openItem,
  openVault,
  seedProfile
} from '../fixtures/seed';
import { waitForPath } from '../helpers/auth';
import {
  fieldValue,
  itemRow,
  itemRows,
  navLink,
  panelHeading,
  panelVaultName,
  tagItem,
  vaultRow
} from '../helpers/ui';

/**
 * #153: vaults and every item kind are browsable through the real data
 * surface. The fixture registers, creates a second vault, seeds one item of
 * each kind in `Personal` and tags the note; this spec then proves the
 * sidebar, the all-items list, the vault-scoped list and each detail panel.
 *
 * Secrets are asserted as masks only. The account password and the card
 * number/security code/PIN are typed into the real forms (that is the
 * journey), but the stored plaintext is never read back or asserted.
 */
const CARD_SUBTITLE = `ending in ${CARD.number.slice(-4)}`;
const NOTE_SUBTITLE = NOTE.body.split('\n')[0].trim();

async function expectItemRow(label: string, subtitle: string): Promise<void> {
  const row = await itemRow(label);
  await expect(row).toBeDisplayed();
  await expect(row.$('.item-meta > span')).toHaveText(subtitle);
}

async function expectAllSeededRows(): Promise<void> {
  await expectItemRow(ACCOUNT.displayName, ACCOUNT.email);
  await expectItemRow(CARD.cardholder, CARD_SUBTITLE);
  await expectItemRow(NOTE.title, NOTE_SUBTITLE);
  await expectItemRow(IDENTITY.fullName, IDENTITY.email);
  expect((await itemRows()).length).toBe(4);
}

describe('vaults and item detail views', () => {
  it('browses a seeded vault and all four item kinds through the real UI', async () => {
    // 1. Register and seed through the UI. Ends on the tagged note.
    const seed = await seedProfile();
    expect(seed.vaults.personal.id).not.toBe(seed.vaults.target.id);

    // 2. Both vaults are in the sidebar. The second vault is the fixture's,
    //    not the one registration creates.
    await expect(vaultRow(PERSONAL_VAULT)).toBeDisplayed();
    await expect(vaultRow(TARGET_VAULT)).toBeDisplayed();

    // 3. All Items aggregates every vault and still shows the target vault.
    const allItems = await navLink('All Items');
    await allItems.waitForClickable();
    await allItems.click();
    await waitForPath('/all-items');

    await expect(vaultRow(TARGET_VAULT)).toBeDisplayed();
    await expectAllSeededRows();

    // 4. The target vault exists but has nothing in it.
    const targetId = await openVault(TARGET_VAULT);
    expect(targetId).toBe(seed.vaults.target.id);
    await expect($('.empty-state h3')).toHaveText('No items found');
    await expect($('.empty-panel p')).toHaveText('Select an item to view details');
    expect((await itemRows()).length).toBe(0);

    // 5. The vault-scoped list shows exactly the four seeded rows, with the
    //    same labels and subtitles the all-items view renders.
    const personalId = await openVault(PERSONAL_VAULT);
    expect(personalId).toBe(seed.vaults.personal.id);
    await expectAllSeededRows();

    // 6. Account: display name, username and email are visible; the password
    //    renders as the structural mask, never the stored value.
    expect(await openItem(ACCOUNT.displayName)).toBe(seed.items.account.id);
    await expect(panelHeading()).toHaveText(ACCOUNT.displayName);
    await expect(panelVaultName()).toHaveText(PERSONAL_VAULT);
    await expect(fieldValue('username')).toHaveText(ACCOUNT.username);
    await expect(fieldValue('email')).toHaveText(ACCOUNT.email);
    await expect(fieldValue('password')).toHaveText(ACCOUNT_PASSWORD_MASK);
    await expect($('aside button[aria-label="View Password"]')).toBeDisplayed();

    // 7. Card: cardholder, brand and MM/YYYY expiry; all three secrets masked.
    expect(await openItem(CARD.cardholder)).toBe(seed.items.card.id);
    await expect(panelHeading()).toHaveText(CARD.cardholder);
    await expect(panelVaultName()).toHaveText(PERSONAL_VAULT);
    await expect(fieldValue('cardholder')).toHaveText(CARD.cardholder);
    await expect(fieldValue('brand')).toHaveText(CARD.brand);
    await expect(fieldValue('expiry')).toHaveText(
      `${CARD.expiryMonth}/${CARD.expiryYear}`
    );
    await expect(fieldValue('card number')).toHaveText(CARD_NUMBER_MASK);
    await expect(fieldValue('security code')).toHaveText(CARD_SECURITY_CODE_MASK);
    await expect(fieldValue('pin')).toHaveText(CARD_PIN_MASK);

    // 8. Note: title, multi-line body and the tag committed in edit mode.
    expect(await openItem(NOTE.title)).toBe(seed.items.note.id);
    await expect(panelHeading()).toHaveText(NOTE.title);
    await expect(panelVaultName()).toHaveText(PERSONAL_VAULT);
    await expect($('aside .note-body')).toHaveText(
      /E2E note body\.[\s\S]*Second line for the detail panel\./
    );
    await expect(tagItem(TAG)).toBeDisplayed();

    // 9. Identity: every stored identity field is shown verbatim.
    expect(await openItem(IDENTITY.fullName)).toBe(seed.items.identity.id);
    await expect(panelHeading()).toHaveText(IDENTITY.fullName);
    await expect(panelVaultName()).toHaveText(PERSONAL_VAULT);
    await expect(fieldValue('full name')).toHaveText(IDENTITY.fullName);
    await expect(fieldValue('email')).toHaveText(IDENTITY.email);
    await expect(fieldValue('phone')).toHaveText(IDENTITY.phone);
    await expect(fieldValue('address line 1')).toHaveText(IDENTITY.addressLine1);
    await expect(fieldValue('address line 2')).toHaveText(IDENTITY.addressLine2);
    await expect(fieldValue('city')).toHaveText(IDENTITY.city);
    await expect(fieldValue('postal code')).toHaveText(IDENTITY.postalCode);
    await expect(fieldValue('country')).toHaveText(IDENTITY.country);
  });
});
