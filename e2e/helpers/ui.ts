/**
 * UI selectors shared by the native E2E specs (#153).
 *
 * Lockr has no `data-testid` hooks, so these helpers use only the surface a
 * person can see: accessible names, forward `name` attributes, component
 * classes and, where the app gives no other handle, XPath relative to a
 * labelled row. Nothing here calls `browser.tauri` or the IPC layer.
 *
 * The XPath row helpers matter most: `ItemField` inputs and display rows have
 * no `name`, `id` or `aria-label`, so the only stable handle is the row's
 * `<h2>` label (see `src/components/ui/ItemField.vue`).
 */

/**
 * Unicode isolate markers the renderer wraps around interpolated user content
 * (see `src/i18n/bidi.ts`). Invisible on screen but present in DOM text and
 * accessible names, so E2E expectations for interpolated values include them.
 */
export function isolate(value: string): string {
  return `\u2068${value}\u2069`;
}

/** An `ItemField` row, matched by the exact rendered label. */
export function fieldRow(label: string) {
  return $(
    `//div[contains(concat(" ", normalize-space(@class), " "), " item-field ")]` +
      `[.//h2[normalize-space()="${label}"]]`
  );
}

/** An `ItemField` row inside the open modal, matched by label. */
export function dialogFieldRow(label: string) {
  return $(
    `//div[@role="dialog"]` +
      `//div[contains(concat(" ", normalize-space(@class), " "), " item-field ")]` +
      `[.//h2[normalize-space()="${label}"]]`
  );
}

/** The editable input of a detail-panel `ItemField` row. */
export function fieldInput(label: string) {
  return fieldRow(label).$('input');
}

/** The editable input of a modal `ItemField` row. */
export function dialogFieldInput(label: string) {
  return dialogFieldRow(label).$('input');
}

/** The displayed value of a detail-panel `ItemField` row. */
export function fieldValue(label: string) {
  return fieldRow(label).$('.field-meta > span');
}

/** The note body textarea in the create modal (`NewNoteForm`). */
export function dialogNoteBody() {
  return $('//div[@role="dialog"]//textarea[contains(@class, "body-input")]');
}

/** The open modal shell (`BaseModal` teleports it to <body>). */
export function modal() {
  return $('div.modal[role="dialog"][aria-modal="true"]');
}

/** One item-kind option in the `NewItemModal` picker, matched by its label. */
export function modalTypeOption(label: string) {
  return $(
    `//div[@role="dialog"]//button` +
      `[contains(concat(" ", normalize-space(@class), " "), " type-option ")]` +
      `[.//span[contains(concat(" ", normalize-space(@class), " "), " type-label ")]` +
      `[normalize-space()="${label}"]]`
  );
}

/** The modal footer's submit control (`Create`, `Save`, `Move`, `Delete`). */
export function modalSubmit() {
  return $('//div[@role="dialog"]//footer//button[@type="submit"]');
}

/** An item in an open `Dropdown` menu (`ul[role="menu"]` is teleported). */
export function menuItem(label: string) {
  return $(
    `//ul[@role="menu"]//button[@role="menuitem"][normalize-space()="${label}"]`
  );
}

/**
 * Open a teleported `Dropdown` and return the requested menu item.
 *
 * `Dropdown` closes itself on any captured `scroll` event, and the item list
 * refreshes asynchronously after a route change or mutation. A click that
 * opens the menu can therefore be followed by a scroll that closes it before
 * the item is found. Retry like a person would: click the trigger again and
 * wait for the item.
 */
export async function openMenu(
  trigger: ReturnType<typeof $>,
  itemLabel: string,
  attempts = 3
): Promise<ReturnType<typeof $>> {
  const item = menuItem(itemLabel);

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    await trigger.waitForClickable();
    await trigger.click();

    try {
      await item.waitForClickable({ timeout: 3_000 });
      return item;
    } catch (error) {
      if (attempt === attempts) throw error;
    }
  }

  throw new Error(`The "${itemLabel}" menu item never became clickable`);
}

/** A sidebar vault row, addressed by the visible vault name. */
export function vaultRow(name: string) {
  return $(
    `//li[contains(concat(" ", normalize-space(@class), " "), " vault-item ")]` +
      `[.//a[contains(concat(" ", normalize-space(@class), " "), " nav-link ")]` +
      `[.//span[normalize-space()="${name}"]]]`
  );
}

/** The navigable link inside a sidebar vault row. */
export function vaultLink(name: string) {
  return vaultRow(name).$('a.nav-link');
}

/** A sidebar navigation link (`All Items`, `Favourites`, ...). */
export function navLink(title: string) {
  return $(
    `//a[contains(concat(" ", normalize-space(@class), " "), " nav-link ")]` +
      `[.//span[normalize-space()="${title}"]]`
  );
}

/** An item row in the list, addressed by its label (`h3`). */
export function itemRow(label: string) {
  return $(
    `//a[contains(concat(" ", normalize-space(@class), " "), " item ")]` +
      `[.//div[contains(concat(" ", normalize-space(@class), " "), " item-meta ")]` +
      `//h3[normalize-space()="${label}"]]`
  );
}

/** Every item row currently rendered. */
export async function itemRows(): Promise<WebdriverIO.ElementArray> {
  return $$('a.item').getElements();
}

/** Assert a list row is rendered with the label (`h3`) and subtitle a person reads. */
export async function expectItemRow(label: string, subtitle: string): Promise<void> {
  const row = await itemRow(label);
  await expect(row).toBeDisplayed();
  await expect(row.$('.item-meta > span')).toHaveText(subtitle);
}

/** A tag chip in a detail or edit panel. */
export function tagItem(tag: string) {
  return $(
    `//li[contains(concat(" ", normalize-space(@class), " "), " tag-item ")]` +
      `[.//span[normalize-space()="${tag}"]]`
  );
}

/** The open detail panel's title. */
export function panelHeading() {
  return $('aside h1.display-name');
}

/** The open detail panel's parent-vault label. */
export function panelVaultName() {
  return $('aside .vault-name');
}

/** A button inside the open detail panel's toolbar, matched by its label. */
export function panelToolbarButton(label: string) {
  return $(
    `//aside//nav[contains(concat(" ", normalize-space(@class), " "), " header-toolbar ")]` +
      `//button[.//span[normalize-space()="${label}"]]`
  );
}

/**
 * The `Vault Options` trigger inside a sidebar vault row. The top app menu
 * carries the same aria-label, and the per-row button is hover-revealed, so
 * always address it by the row's name (and hover the row first).
 */
export function vaultMenu(name: string) {
  return vaultRow(name).$('button[aria-label="Vault Options"]');
}

/** A detail panel's per-kind menu trigger (`Account Menu`, `Card Menu`, ...). */
export function kindMenu(kind: 'Account' | 'Card' | 'Identity' | 'Note') {
  return $(`button[aria-label="${isolate(kind)} Menu"]`);
}

/**
 * A button in the open modal's footer, matched by its visible label. Unlike
 * `modalSubmit`, this finds `type="button"` controls such as the alert
 * modal's `Cancel`/`Delete`, which never submit a form.
 */
export function modalButton(label: string) {
  return $(
    `//div[@role="dialog"]//footer` +
      `//button[.//span[normalize-space()="${label}"]]`
  );
}

/** The vault `Select` trigger inside the `Move to Vault` modal. */
export function moveVaultSelect() {
  return $('button[aria-labelledby="move-vault-label"]');
}

/** The note body textarea while the open detail panel is in edit mode. */
export function panelNoteBody() {
  return $('aside textarea.body-input');
}

/**
 * On narrow viewports (`max-width: 1140px`) the detail panel is a slide-over
 * that covers the item list. Close it before selecting another row, exactly as
 * a person would. On wide viewports the toggle does not exist and this is a
 * no-op.
 */
export async function closeDetailPanelIfOpen(): Promise<void> {
  const toggle = await $('button[name="toggle-panel"]');
  if (!(await toggle.isExisting()) || !(await toggle.isDisplayed())) return;
  if ((await toggle.getAttribute('aria-label')) !== 'Hide details') return;

  await toggle.click();
  await browser.waitUntil(
    async () => (await toggle.getAttribute('aria-label')) === 'Show details',
    { timeout: 5_000, timeoutMsg: 'The detail panel never closed' }
  );
}
