import { readFileSync } from 'node:fs';
import path from 'node:path';

import { MASTER_PASSWORD, PERSONAL_VAULT, PROFILE_NAME } from '../fixtures/profile';
import {
  ACCOUNT,
  CARD,
  IDENTITY,
  NOTE,
  TARGET_VAULT,
  createItem,
  createVault,
  openItem,
  seedProfile
} from '../fixtures/seed';
import {
  LONG_ACCOUNT,
  LONG_CARD,
  LONG_IDENTITY,
  LONG_NOTE,
  LONG_TAGS,
  LONG_VAULT
} from '../fixtures/visual';
import { currentPath, waitForPath } from '../helpers/auth';
import {
  dialogNoteBody,
  panelToolbarButton,
  tagItem
} from '../helpers/ui';
import {
  MISMATCH_THRESHOLD_PERCENT,
  VISUAL_LOCALES,
  VISUAL_VIEWPORTS,
  checkVisualSnapshot,
  closeVisibleModal,
  leaveVisualSettings,
  logoutVisual,
  openMenuItemAt,
  openVisualItem,
  openVisualSettings,
  openVisualVault,
  openVaultMenuAction,
  selectLocale,
  setViewport,
  settleVisualState,
  waitForPanelState,
  type VisualLocale,
  type VisualViewport
} from '../helpers/visual';

/**
 * #136: native visual regression matrix for RTL and long-string layouts.
 *
 * This is the only spec that calls the visual service. It drives the real
 * debug binary through the embedded provider, seeds via the ordinary UI
 * helpers, and checks en-GB and ar at 1440x980 and 940x600. Baselines are
 * committed per OS under `e2e/visual/baselines/<os>`; update them with
 * `yarn test:e2e --update-visual-baseline` on each target or from the
 * `visual-baselines` pull-request label in the e2e workflow.
 */
const APP_VERSION: string = JSON.parse(
  readFileSync(path.resolve(process.cwd(), 'src-tauri', 'tauri.conf.json'), 'utf8')
).version;

const REGISTER_NAME = 'Visual Register';
const WRONG_PASSWORD = 'definitely-wrong-password';
const NARROW_VIEWPORT = VISUAL_VIEWPORTS[1];

interface VisualFailure {
  tag: string;
  detail: string;
}

async function addTagsWhileEditing(tags: string[]): Promise<void> {
  const edit = await panelToolbarButton('Edit');
  await edit.waitForClickable();
  await edit.click();
  await browser.waitUntil(
    async () => (await currentPath()).endsWith('/edit'),
    { timeout: 10_000, timeoutMsg: 'The item never entered edit mode' }
  );

  for (const tag of tags) {
    const addTag = await $('aside button[aria-label="Add tag"]');
    await addTag.waitForClickable();
    await addTag.click();

    const input = await $('aside input.tag-input');
    await input.waitForDisplayed();
    await input.setValue(tag);
    await browser.keys('Enter');
    await (await tagItem(tag)).waitForDisplayed();
  }

  const save = await panelToolbarButton('Save');
  await save.waitForClickable();
  await save.click();
  await browser.waitUntil(
    async () => !(await currentPath()).endsWith('/edit'),
    { timeout: 15_000, timeoutMsg: 'Saving the long tags never left edit mode' }
  );
  await (await tagItem(tags[tags.length - 1])).waitForDisplayed();
}

async function seedLongStringsFixture(): Promise<void> {
  await createVault(LONG_VAULT);
  await createItem('account', LONG_ACCOUNT);
  await createItem('card', LONG_CARD);
  await createItem('note', LONG_NOTE);
  await createItem('identity', LONG_IDENTITY);

  await openItem(LONG_NOTE.title);
  await addTagsWhileEditing(LONG_TAGS);
}

async function waitForAllItemCount(count: number): Promise<void> {
  await browser.waitUntil(
    async () => (await $$('a.item').getElements()).length === count,
    {
      timeout: 15_000,
      timeoutMsg: `The all-items list never showed ${count} rows`
    }
  );
}

async function captureState(
  record: (tag: string) => Promise<void>,
  locale: VisualLocale,
  name: string,
  viewports: readonly VisualViewport[] = VISUAL_VIEWPORTS
): Promise<void> {
  for (const viewport of viewports) {
    await setViewport(viewport);
    await settleVisualState();
    await record(`${locale.slug}-${viewport.name}-${name}`);
  }
}

async function startCreateForm(): Promise<void> {
  const create = await $('button[name="Create"]');
  const newItem = await openMenuItemAt(create, 1);
  await newItem.click();

  const dialog = await $('div[role="dialog"][aria-modal="true"]');
  await dialog.waitForDisplayed();
  await browser.waitUntil(
    async () =>
      (await $$('div[role="dialog"] button.type-option').getElements()).length === 4,
    { timeout: 10_000, timeoutMsg: 'The New Item picker never opened' }
  );
}

async function startNoteCreateForm(): Promise<void> {
  await startCreateForm();
  const options = await $$('div[role="dialog"] button.type-option').getElements();
  await options[2].waitForClickable();
  await options[2].click();

  const body = await dialogNoteBody();
  await body.waitForDisplayed();
  const title = await $('div[role="dialog"] .item-field input[type="text"]');
  await title.waitForDisplayed();
  await title.setValue('Visual Note');
  await body.setValue('A deterministic note body for the visual matrix.');
}

async function openAccountEdit(): Promise<void> {
  await openVisualItem(ACCOUNT.displayName);
  const edit = await $('aside .header-toolbar > button:not([aria-label])');
  await edit.waitForClickable();
  await edit.click();
  await browser.waitUntil(
    async () => (await currentPath()).endsWith('/edit'),
    { timeout: 10_000, timeoutMsg: 'The account never entered edit mode' }
  );
  await (await $('aside .editmode-label')).waitForDisplayed();
}

async function cancelAccountEdit(): Promise<void> {
  const cancel = await $('aside .header-toolbar > button');
  await cancel.waitForClickable();
  await cancel.click();
  await browser.waitUntil(
    async () => !(await currentPath()).endsWith('/edit'),
    { timeout: 10_000, timeoutMsg: 'Cancelling edit mode never left the edit route' }
  );
}

async function openAboutModal(): Promise<void> {
  const appMenu = await $('.logo-container button');
  const about = await openMenuItemAt(appMenu, 2);
  await about.click();

  const dialog = await $('div[role="dialog"][aria-modal="true"]');
  await dialog.waitForDisplayed();
  await browser.waitUntil(
    async () => {
      const version = await $('div[role="dialog"] .version');
      if (!(await version.isExisting())) return false;
      return (await version.getText()).includes(APP_VERSION);
    },
    { timeout: 15_000, timeoutMsg: 'The About modal never showed the app version' }
  );
}

describe('visual regression matrix', function () {
  this.timeout(15 * 60_000);

  after(async () => {
    // If the matrix aborted midway, clear the stored device preference so the
    // next suite run starts from locale detection (en-GB) again.
    try {
      await browser.execute(() => localStorage.removeItem('lockr.locale'));
    } catch {
      /* the session may already be gone */
    }
  });

  it('matches en-GB and ar baselines at 1440x980 and 940x600 across auth, shell, modals and long strings', async () => {
    // Visual runs switch the device locale; reset it before the English UI
    // seeding/helpers and restore it afterwards so repeat runs stay isolated.
    await waitForPath('/auth');
    await selectLocale('.locale-select', VISUAL_LOCALES[0]);

    // 1. Seed the ordinary fixture plus a separate long-string vault through
    //    the real English UI. Each visual spec process owns a fresh data dir.
    await seedProfile();
    await seedLongStringsFixture();
    await logoutVisual();

    const failures: VisualFailure[] = [];

    const record = async (tag: string): Promise<void> => {
      try {
        const mismatch = await checkVisualSnapshot(tag);
        if (mismatch) {
          failures.push({
            tag,
            detail:
              `mismatch ${mismatch.mismatchPercent}% (threshold ${MISMATCH_THRESHOLD_PERCENT}%) ` +
              `baseline=${mismatch.baseline} actual=${mismatch.actual} diff=${mismatch.diff}`
          });
        }
      } catch (error) {
        failures.push({
          tag,
          detail: error instanceof Error ? error.message : String(error)
        });
      }
    };

    for (const locale of VISUAL_LOCALES) {
      // 2. Auth surfaces: picker, register (with policy), login and a rejected
      //    login that renders the docked auth error banner.
      await selectLocale('.locale-select', locale);
      await captureState(record, locale, 'auth-picker');

      const newUser = await $('button.new-user-button');
      await newUser.waitForClickable();
      await newUser.click();
      await waitForPath('/auth/new');

      await $('input[name="name"]').setValue(REGISTER_NAME);
      await $('input[name="master_password"]').setValue(MASTER_PASSWORD);
      const registerSubmit = await $('form.login-form button[type="submit"]');
      await browser.waitUntil(
        async () => {
          const met = await $$('.password-policy__rules li.met');
          return (await met.length) === 4 && (await registerSubmit.isEnabled());
        },
        { timeout: 15_000, timeoutMsg: 'The register policy never settled' }
      );
      await captureState(record, locale, 'register');

      const back = await $('button[name="navigate-back"]');
      await back.waitForClickable();
      await back.click();
      await waitForPath('/auth');

      const tile = await $(`button.user-button[aria-label="${PROFILE_NAME}"]`);
      await tile.waitForClickable();
      await tile.click();
      const loginForm = await $('form.login-form');
      await loginForm.waitForDisplayed();
      await captureState(record, locale, 'login');

      await $('input[name="master_password"]').setValue(WRONG_PASSWORD);
      await $('form.login-form button[type="submit"]').click();
      await $('.error-banner--auth[role="alert"] .error-banner__message').waitForDisplayed();
      await captureState(record, locale, 'login-error');

      await $('input[name="master_password"]').setValue(MASTER_PASSWORD);
      const unlock = await $('form.login-form button[type="submit"]');
      await unlock.waitForClickable();
      await unlock.click();
      await waitForPath('/all-items');
      await waitForAllItemCount(8);

      // 3. Shell surfaces: all-items, vault-scoped list, every detail kind,
      //    slide-over panel states, edit/create forms, settings, about, and
      //    the move/delete/alert modals.
      await captureState(record, locale, 'all-items');

      await openVisualVault(PERSONAL_VAULT);
      await captureState(record, locale, 'vault');

      await openVisualItem(ACCOUNT.displayName);
      await captureState(record, locale, 'account-details');

      const panelToggle = await $('button[name="toggle-panel"]');
      await panelToggle.waitForDisplayed();
      await panelToggle.click();
      await waitForPanelState(false);
      await captureState(record, locale, 'panel-closed', [NARROW_VIEWPORT]);

      await openVisualItem(CARD.cardholder);
      await captureState(record, locale, 'card-details');

      await openVisualItem(NOTE.title);
      await captureState(record, locale, 'note-details');

      await openVisualItem(IDENTITY.fullName);
      await captureState(record, locale, 'identity-details');

      await openAccountEdit();
      await captureState(record, locale, 'account-edit');
      await cancelAccountEdit();

      await startCreateForm();
      await captureState(record, locale, 'create-picker');
      await closeVisibleModal();

      await startNoteCreateForm();
      await captureState(record, locale, 'create-note');
      await closeVisibleModal();

      await openVisualSettings();
      await captureState(record, locale, 'settings');
      await leaveVisualSettings();

      await openAboutModal();
      await captureState(record, locale, 'about');
      await closeVisibleModal();

      await openVisualVault(PERSONAL_VAULT);
      await openVisualItem(ACCOUNT.displayName);
      const move = await openMenuItemAt(await $('aside .menu-button'), 0);
      await move.click();
      await (await $('div[role="dialog"][aria-modal="true"]')).waitForDisplayed();
      await captureState(record, locale, 'move-modal');
      await closeVisibleModal();

      const deleteItem = await openMenuItemAt(await $('aside .menu-button'), 1);
      await deleteItem.click();
      await (await $('div[role="dialog"][aria-modal="true"]')).waitForDisplayed();
      await captureState(record, locale, 'delete-item-alert');
      await closeVisibleModal();

      await openVaultMenuAction(TARGET_VAULT, 1);
      await (await $('div[role="dialog"][aria-modal="true"]')).waitForDisplayed();
      await captureState(record, locale, 'delete-vault-modal');
      await closeVisibleModal();

      // 4. Long-string layouts in a dedicated vault, detail panel and alert.
      await openVisualVault(LONG_VAULT);
      await captureState(record, locale, 'long-list');

      await openVisualItem(LONG_NOTE.title);
      await captureState(record, locale, 'long-detail');

      const deleteLong = await openMenuItemAt(await $('aside .menu-button'), 1);
      await deleteLong.click();
      await (await $('div[role="dialog"][aria-modal="true"]')).waitForDisplayed();
      await captureState(record, locale, 'long-delete-modal');
      await closeVisibleModal();

      // Leave the app on the auth picker for the next locale loop.
      await logoutVisual();
    }

    // Restore the default device locale after the ar pass.
    await selectLocale('.locale-select', VISUAL_LOCALES[0]);

    if (failures.length > 0) {
      throw new Error(
        `Visual regression failed for ${failures.length} snapshot(s):\n` +
          failures.map((failure) => `- ${failure.tag}: ${failure.detail}`).join('\n')
      );
    }
  });
});
