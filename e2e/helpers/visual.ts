import { itemRow, vaultLink, vaultRow } from './ui';
import { waitForPath, waitForPathMatching } from './auth';
import { UUID_PATTERN } from '../fixtures/seed';

/**
 * Visual regression helpers for #136.
 *
 * The matrix drives the real webview at two exact window sizes and two
 * production locales, asserts the window actually reached the requested size
 * before every capture, and compares against per-OS committed baselines.
 */
export const VISUAL_LOCALES = [
  { tag: 'en-GB', slug: 'en-gb', dir: 'ltr' },
  { tag: 'ar', slug: 'ar', dir: 'rtl' }
] as const;

export type VisualLocale = (typeof VISUAL_LOCALES)[number];

export const VISUAL_VIEWPORTS = [
  { name: 'wide', width: 1440, height: 980 },
  { name: 'narrow', width: 940, height: 600 }
] as const;

export type VisualViewport = (typeof VISUAL_VIEWPORTS)[number];

/** Maximum mismatch tolerated by a visual check; larger diffs fail. */
export const MISMATCH_THRESHOLD_PERCENT = 0.01;

/**
 * Runtime-only content. Dates, month headings and the About copyright year
 * change between runs/days, so they are hidden/removed while the rest of each
 * surface stays pixel-compared. The timestamp section is removed from layout
 * (`display: none`) because the slide-over panel uses `width: fit-content` and
 * otherwise the changing clock text changes the panel's pixel width; the
 * other dynamic labels are hidden with `visibility: hidden` so their layout
 * space stays identical.
 */
const DYNAMIC_HIDE_SELECTORS = ['.item-group > h2', '.language-probe', '.copyright'];
const DYNAMIC_REMOVE_SELECTORS = ['.timestamp-section'];

/**
 * The production CSP blocks inline <style> tags, so the visual service's own
 * CSS injection (animations/caret) and internal scrollbar styling do not take
 * effect. Apply the deterministic styles directly with CSSOM on the elements
 * for the duration of the screenshot, then restore their original inline
 * styles:
 * - internal scrollports use `overflow: clip` (native WebKitGTK overlay
 *   scrollbars fade on a native timer and otherwise flake);
 * - transitions/animations and text carets are disabled everywhere.
 */
async function setVisualStyles(active: boolean): Promise<void> {
  await browser.execute((enabled: boolean) => {
    const state = window as unknown as {
      __lockrVisualRestore?: Array<{ el: HTMLElement; style: string | null }>;
    };

    if (!enabled) {
      const saved = state.__lockrVisualRestore;
      if (saved) {
        for (const { el, style } of saved) {
          if (style === null) el.removeAttribute('style');
          else el.setAttribute('style', style);
        }
        state.__lockrVisualRestore = undefined;
      }
      return;
    }

    if (state.__lockrVisualRestore) return;

    const saved: Array<{ el: HTMLElement; style: string | null }> = [];
    for (const element of Array.from(document.querySelectorAll('*'))) {
      if (!(element instanceof HTMLElement)) continue;
      saved.push({ el: element, style: element.getAttribute('style') });
      element.style.setProperty('caret-color', 'transparent', 'important');
      element.style.setProperty('transition-property', 'none', 'important');
      element.style.setProperty('animation-name', 'none', 'important');
      if (
        element.matches(
          '.modal, .thin-scrollbar, .login-container, .settings-page, .body-input'
        )
      ) {
        element.style.setProperty('overflow', 'clip', 'important');
        element.style.setProperty('scrollbar-width', 'none', 'important');
        element.style.setProperty(
          'scrollbar-color',
          'transparent transparent',
          'important'
        );
      }
    }
    state.__lockrVisualRestore = saved;
  }, active);
}

const UUID_SUFFIX = new RegExp(`/${UUID_PATTERN}$`, 'i');

export interface VisualMismatch {
  tag: string;
  mismatchPercent: number;
  baseline: string;
  actual: string;
  diff: string;
}

async function readInnerSize(): Promise<{ width: number; height: number }> {
  return (await browser.execute(() => ({
    width: window.innerWidth,
    height: window.innerHeight
  }))) as { width: number; height: number };
}

export async function setViewport(viewport: VisualViewport): Promise<void> {
  // WebDriver's window rect is the outer OS rect (including the invisible
  // borderless resize frame), while visual-service captures the webview
  // viewport. Calibrate the outer rect until the inner size is exact.
  let inner = await readInnerSize();

  for (let attempt = 0; attempt < 8; attempt += 1) {
    if (inner.width === viewport.width && inner.height === viewport.height) {
      return;
    }

    const outer = await browser.getWindowSize();
    const nextWidth = outer.width + (viewport.width - inner.width);
    const nextHeight = outer.height + (viewport.height - inner.height);
    await browser.setWindowSize(nextWidth, nextHeight);
    inner = await readInnerSize();
  }

  if (inner.width === viewport.width && inner.height === viewport.height) {
    return;
  }

  throw new Error(
    `Webview never reached ${viewport.width}x${viewport.height} ` +
      `(last inner ${inner.width}x${inner.height})`
  );
}

export async function waitForDocumentLocale(locale: VisualLocale): Promise<void> {
  await browser.waitUntil(
    async () => {
      const state = (await browser.execute(() => ({
        lang: document.documentElement.lang,
        dir: document.documentElement.dir
      }))) as { lang: string; dir: string };
      return state.lang === locale.tag && state.dir === locale.dir;
    },
    {
      timeout: 15_000,
      timeoutMsg: `Document never switched to ${locale.tag} (${locale.dir})`
    }
  );
}

export async function selectLocale(
  selector: string,
  locale: VisualLocale
): Promise<void> {
  const select = await $(selector);
  await select.waitForDisplayed();

  const current = await select.getValue();
  if (current === locale.tag) {
    await waitForDocumentLocale(locale);
    return;
  }

  // Capture the rendered copy before the switch so the wait below proves Vue
  // actually re-rendered the new catalogue, not only the root lang/dir.
  const before = (await browser.execute(() => document.body.innerText)) as string;
  // WebDriver's native select helper does not change the value in this
  // embedded webview; set the option and dispatch the same DOM events a
  // person's pick fires so the component's real change handler runs.
  const selected = await browser.execute(
    (targetSelector: string, tag: string) => {
      const select = document.querySelector(targetSelector) as HTMLSelectElement | null;
      if (!select) return false;
      select.value = tag;
      select.dispatchEvent(new Event('input', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return select.value === tag;
    },
    selector,
    locale.tag
  );
  if (selected !== true) {
    throw new Error(`Could not select locale ${locale.tag} from ${selector}`);
  }

  await browser.waitUntil(
    async () => {
      const state = (await browser.execute(() => ({
        lang: document.documentElement.lang,
        dir: document.documentElement.dir,
        text: document.body.innerText
      }))) as { lang: string; dir: string; text: string };

      return (
        state.lang === locale.tag &&
        state.dir === locale.dir &&
        state.text !== before
      );
    },
    {
      timeout: 15_000,
      timeoutMsg: `The UI never switched to ${locale.tag} (${locale.dir})`
    }
  );
}

async function panelIsOpen(): Promise<boolean> {
  const open = await browser.execute(() => {
    const aside = document.querySelector('.items-content > aside');
    return aside?.classList.contains('is-open') ?? false;
  });
  return open === true;
}

export async function waitForPanelTransition(): Promise<void> {
  await browser.waitUntil(
    async () => {
      const settled = await browser.execute(() => {
        const aside = document.querySelector('.items-content > aside') as HTMLElement | null;
        if (!aside) return true;

        const running = aside
          .getAnimations()
          .some((animation) => animation.playState === 'running');
        if (running) return false;

        const width = aside.getBoundingClientRect().width;
        const style = getComputedStyle(aside);
        const tx =
          style.transform === 'none'
            ? 0
            : new DOMMatrixReadOnly(style.transform).m41;

        return Math.abs(tx) < 0.01 || Math.abs(Math.abs(tx) - width) < 0.01;
      });
      return settled === true;
    },
    { timeout: 5_000, timeoutMsg: 'The detail panel transition never settled' }
  );
}

export async function waitForPanelState(open: boolean): Promise<void> {
  await browser.waitUntil(
    async () => {
      const current = await browser.execute((expected) => {
        const aside = document.querySelector('.items-content > aside');
        return (aside?.classList.contains('is-open') ?? false) === expected;
      }, open);
      return current === true;
    },
    {
      timeout: 5_000,
      timeoutMsg: `The detail panel never became ${open ? 'open' : 'closed'}`
    }
  );
  await waitForPanelTransition();
}

export async function settleVisualState(): Promise<void> {
  await waitForPanelTransition();
  await browser.waitUntil(
    async () => {
      const status = await browser.execute(() =>
        document.fonts ? document.fonts.status : 'loaded'
      );
      return status === 'loaded';
    },
    { timeout: 10_000, timeoutMsg: 'Fonts never finished loading' }
  );
}

export async function closeVisualPanelIfOpen(): Promise<void> {
  const toggle = await $('button[name="toggle-panel"]');
  if (!(await toggle.isExisting()) || !(await toggle.isDisplayed())) return;
  if (!(await panelIsOpen())) return;

  await toggle.click();
  await waitForPanelState(false);
}

export async function openVisualItem(label: string): Promise<void> {
  await closeVisualPanelIfOpen();

  const row = await itemRow(label);
  await row.waitForClickable();
  await row.click();

  await waitForPathMatching(UUID_SUFFIX);

  const heading = await $('aside h1.display-name');
  await browser.waitUntil(
    async () => (await heading.getText()).trim() === label,
    {
      timeout: 15_000,
      timeoutMsg: `The detail panel never showed "${label}"`
    }
  );
  await waitForPanelState(true);
}

export async function openVisualVault(name: string): Promise<void> {
  const link = await vaultLink(name);
  await link.waitForClickable();
  await link.click();
  await waitForPathMatching(
    new RegExp(`^/vault/${UUID_PATTERN}/?$`, 'i')
  );
  await waitForPanelState(false);
}

/**
 * Runtime direction assertions independent of the pixel baselines: the
 * sidebar must sit on the physical inline-start edge and the narrow slide-over
 * panel must anchor to the inline-end edge of the content area. A deliberately
 * broken `[dir="rtl"]` rule fails here even if someone regenerated baselines
 * from the broken UI.
 */
export async function assertShellDirection(locale: VisualLocale): Promise<void> {
  const geometry = (await browser.execute(() => {
    const sidebar = document.querySelector('header.sidebar')?.getBoundingClientRect();
    const main = document.querySelector('.main-wrapper')?.getBoundingClientRect();
    return {
      sidebarLeft: sidebar?.left ?? null,
      sidebarRight: sidebar?.right ?? null,
      mainLeft: main?.left ?? null,
      mainRight: main?.right ?? null,
      width: window.innerWidth
    };
  })) as {
    sidebarLeft: number | null;
    sidebarRight: number | null;
    mainLeft: number | null;
    mainRight: number | null;
    width: number;
  };

  if (
    geometry.sidebarLeft === null ||
    geometry.sidebarRight === null ||
    geometry.mainLeft === null ||
    geometry.mainRight === null
  ) {
    throw new Error('The shell geometry was not available');
  }

  if (locale.dir === 'rtl') {
    if (
      !(
        geometry.sidebarLeft >= geometry.mainRight - 1 &&
        Math.abs(geometry.sidebarRight - geometry.width) <= 1
      )
    ) {
      throw new Error(
        `RTL shell direction broken: sidebar is not on the physical right ` +
          `(sidebar ${geometry.sidebarLeft}..${geometry.sidebarRight}, main ` +
          `${geometry.mainLeft}..${geometry.mainRight}, viewport ${geometry.width})`
      );
    }
    return;
  }

  if (
    !(
      Math.abs(geometry.sidebarLeft) <= 1 &&
      geometry.mainLeft >= geometry.sidebarRight - 1
    )
  ) {
    throw new Error(
      `LTR shell direction broken: sidebar is not on the physical left ` +
        `(sidebar ${geometry.sidebarLeft}..${geometry.sidebarRight}, main ` +
        `${geometry.mainLeft}..${geometry.mainRight})`
    );
  }
}

export async function assertOpenPanelDirection(locale: VisualLocale): Promise<void> {
  const geometry = (await browser.execute(() => {
    const panel = document.querySelector('.items-content > aside')?.getBoundingClientRect();
    const content = document.querySelector('.items-content')?.getBoundingClientRect();
    return {
      panelLeft: panel?.left ?? null,
      panelRight: panel?.right ?? null,
      contentLeft: content?.left ?? null,
      contentRight: content?.right ?? null
    };
  })) as {
    panelLeft: number | null;
    panelRight: number | null;
    contentLeft: number | null;
    contentRight: number | null;
  };

  if (
    geometry.panelLeft === null ||
    geometry.panelRight === null ||
    geometry.contentLeft === null ||
    geometry.contentRight === null
  ) {
    throw new Error('The detail panel geometry was not available');
  }

  const anchoredInlineEnd =
    locale.dir === 'rtl'
      ? Math.abs(geometry.panelLeft - geometry.contentLeft) <= 1
      : Math.abs(geometry.panelRight - geometry.contentRight) <= 1;

  if (!anchoredInlineEnd) {
    throw new Error(
      `Detail panel direction broken for ${locale.tag}: panel ` +
        `${geometry.panelLeft}..${geometry.panelRight} is not anchored to the ` +
        `inline-end of content ${geometry.contentLeft}..${geometry.contentRight}`
    );
  }
}

export function menuItemAt(index: number) {
  return $(
    `ul[role="menu"] li:nth-child(${index + 1}) button[role="menuitem"]`
  );
}

export async function openMenuItemAt(
  trigger: ReturnType<typeof $>,
  index: number,
  attempts = 3,
  waitForTriggerClickable = true
): Promise<ReturnType<typeof $>> {
  const item = menuItemAt(index);

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    if (waitForTriggerClickable) {
      await trigger.waitForClickable();
    }
    await trigger.click();

    try {
      await item.waitForClickable({ timeout: 3_000 });
      return item;
    } catch (error) {
      if (attempt === attempts) throw error;
    }
  }

  throw new Error(`The menu item at index ${index} never became clickable`);
}

export async function closeVisibleModal(): Promise<void> {
  const dialog = await $('div[role="dialog"][aria-modal="true"]');
  await dialog.waitForDisplayed();

  const firstFooterButton = await $('div[role="dialog"] footer button');
  await firstFooterButton.waitForClickable();
  await firstFooterButton.click();
  await dialog.waitForExist({ reverse: true });
}

export async function openVaultMenuAction(
  vaultName: string,
  index: number
): Promise<void> {
  const row = await vaultRow(vaultName);
  const trigger = row.$('.vault-menu button');

  await row.moveTo();
  await trigger.moveTo();
  await browser.waitUntil(
    async () => {
      const opacity = await browser.execute((name) => {
        const row = Array.from(document.querySelectorAll('.vault-item')).find(
          (element) => element.textContent?.includes(name)
        );
        const button = row?.querySelector('.vault-menu button');
        return button ? getComputedStyle(button).opacity : null;
      }, vaultName);
      return opacity === '1';
    },
    { timeout: 5_000, timeoutMsg: `The vault menu for "${vaultName}" never appeared` }
  );

  const item = await openMenuItemAt(trigger, index, 3, false);
  await item.click();
}

export async function logoutVisual(): Promise<void> {
  const logout = await $('header.sidebar .user-profile > button');
  await logout.waitForClickable();
  await logout.click();
  await waitForPath('/auth');
}

export async function openVisualSettings(): Promise<void> {
  const settings = await $('a.settings-link');
  await settings.waitForClickable();
  await settings.click();
  await waitForPath('/settings');
}

export async function leaveVisualSettings(): Promise<void> {
  const back = await $('button.back-button');
  await back.waitForClickable();
  await back.click();
  await browser.waitUntil(
    async () => !(await browser.getUrl()).endsWith('/settings'),
    { timeout: 10_000, timeoutMsg: 'The settings page never closed' }
  );
}

/**
 * Compare the current viewport against the committed per-OS baseline.
 * Returns a mismatch record for aggregation or null when within tolerance.
 */
export async function checkVisualSnapshot(
  tag: string
): Promise<VisualMismatch | null> {
  await setVisualStyles(true);

  try {
    const collect = async (selectors: string[]): Promise<WebdriverIO.Element[]> => {
      const elements: WebdriverIO.Element[] = [];
      for (const selector of selectors) {
        const matches = await $$(selector);
        for (const element of matches) {
          elements.push(element);
        }
      }
      return elements;
    };

    const hideElements = await collect(DYNAMIC_HIDE_SELECTORS);
    const removeElements = await collect(DYNAMIC_REMOVE_SELECTORS);

    const result = (await browser.checkScreen(tag, {
      hideElements,
      removeElements,
      returnAllCompareData: true,
      saveAboveTolerance: MISMATCH_THRESHOLD_PERCENT
    })) as {
      misMatchPercentage?: number;
      folders?: { baseline: string; actual: string; diff?: string };
    };

    if (!result || typeof result.misMatchPercentage !== 'number' || !result.folders) {
      throw new Error(`Visual comparison for "${tag}" did not return compare data`);
    }

    if (result.misMatchPercentage <= MISMATCH_THRESHOLD_PERCENT) return null;

    return {
      tag,
      mismatchPercent: result.misMatchPercentage,
      baseline: result.folders.baseline,
      actual: result.folders.actual,
      diff: result.folders.diff ?? ''
    };
  } finally {
    await setVisualStyles(false);
  }
}
