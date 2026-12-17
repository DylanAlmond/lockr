import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import Titlebar from '../../src/components/layout/Titlebar.vue';
import Sidebar from '../../src/components/layout/Sidebar.vue';
import {
  clearStoredLocale,
  locale,
  setLocale
} from '../../src/i18n/locale';
import { settingsMessages, t } from '../../src/i18n';
import { walk } from '../../scripts/compliance/lib.mjs';

const windowMock = vi.hoisted(() => ({
  minimize: vi.fn(),
  toggleMaximize: vi.fn(),
  close: vi.fn(),
  isMaximized: vi.fn().mockResolvedValue(false),
  onResized: vi.fn().mockResolvedValue(() => {})
}));

vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => windowMock
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async () => [])
}));

vi.mock('../../src/assets/logo-text.svg', () => ({
  default: { name: 'LogoStub', render: () => null }
}));

const originalUserAgent = Object.getOwnPropertyDescriptor(window.navigator, 'userAgent');
const originalPlatform = Object.getOwnPropertyDescriptor(window.navigator, 'platform');

function setNavigator(userAgent: string, platform: string) {
  Object.defineProperty(window.navigator, 'userAgent', { configurable: true, value: userAgent });
  Object.defineProperty(window.navigator, 'platform', { configurable: true, value: platform });
}

function restoreNavigator() {
  if (originalUserAgent) {
    Object.defineProperty(window.navigator, 'userAgent', originalUserAgent);
  } else {
    Reflect.deleteProperty(window.navigator, 'userAgent');
  }
  if (originalPlatform) {
    Object.defineProperty(window.navigator, 'platform', originalPlatform);
  } else {
    Reflect.deleteProperty(window.navigator, 'platform');
  }
}

const MAC_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15';
const WINDOWS_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0';
const LINUX_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko)';

async function settle() {
  await flushPromises();
}

async function mountSidebar() {
  const Blank = defineComponent({
    setup() {
      return () => h('div');
    }
  });
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'all-items', component: Blank },
      { path: '/vault/:vaultId', name: 'vault', component: Blank },
      { path: '/settings', name: 'settings', component: Blank }
    ]
  });
  await router.push('/');
  await router.isReady();
  return mount(Sidebar, { global: { plugins: [router] } });
}

beforeEach(() => {
  vi.clearAllMocks();
  windowMock.isMaximized.mockResolvedValue(false);
  windowMock.onResized.mockResolvedValue(() => {});
  clearStoredLocale();
});

afterEach(async () => {
  restoreNavigator();
  clearStoredLocale();
  await setLocale('en-GB');
});

describe('RTL root direction invariants', () => {
  it('updates root lang and dir through the real Arabic RTL registry entry', async () => {
    await setLocale('en-GB');
    expect(document.documentElement.lang).toBe('en-GB');
    expect(document.documentElement.dir).toBe('ltr');

    await setLocale('en-XA');
    expect(document.documentElement.lang).toBe('en-XA');
    expect(document.documentElement.dir).toBe('ltr');

    await setLocale('ar');
    expect(locale.value).toBe('ar');
    expect(document.documentElement.lang).toBe('ar');
    expect(document.documentElement.dir).toBe('rtl');
    expect(localStorage.getItem('lockr.locale')).toBe('ar');
    expect(t(settingsMessages.languageLabel)).toBe('اللغة');

    await setLocale('en-GB');
    expect(document.documentElement.lang).toBe('en-GB');
    expect(document.documentElement.dir).toBe('ltr');
    expect(locale.value).toBe('en-GB');
    expect(t(settingsMessages.languageLabel)).toBe('Language');
  });

  it('keeps the platform chrome on its physical side and only overrides dir on the LTR cluster', async () => {
    setNavigator(WINDOWS_UA, 'Win32');
    await setLocale('ar');

    const windows = mount(Titlebar, { props: { withSidebar: true } });
    await settle();
    const nav = windows.get('nav');
    expect(nav.attributes('data-window-controls-side')).toBe('right');
    expect(nav.classes()).toContain('title-bar--controls-right');
    expect(windows.findAll('[dir]')).toHaveLength(1);
    expect(windows.get('.window-button-container').attributes('dir')).toBe('ltr');
    expect(windows.findAll('.window-button').map((b) => b.attributes('data-window-action'))).toEqual([
      'minimize',
      'maximize',
      'close'
    ]);
    expect(document.documentElement.dir).toBe('rtl');
    windows.unmount();

    setNavigator(MAC_UA, 'MacIntel');
    await setLocale('ar');
    const mac = mount(Titlebar, { props: { withSidebar: true } });
    await settle();
    expect(mac.get('nav').attributes('data-window-controls-side')).toBe('left');
    expect(mac.get('nav').classes()).toContain('title-bar--controls-left');
    expect(mac.findAll('[dir]')).toHaveLength(1);
    expect(mac.get('.window-button-container').attributes('dir')).toBe('ltr');
    expect(document.documentElement.dir).toBe('rtl');
    mac.unmount();
  });

  it('leaves the sidebar direction to the root and preserves platform header classes in RTL', async () => {
    await setLocale('ar');

    for (const fixture of [
      { ua: MAC_UA, platform: 'MacIntel', controlsLeft: true },
      { ua: WINDOWS_UA, platform: 'Win32', controlsLeft: false },
      { ua: LINUX_UA, platform: 'Linux x86_64', controlsLeft: false }
    ]) {
      setNavigator(fixture.ua, fixture.platform);
      const wrapper = await mountSidebar();
      expect(wrapper.get('.user-name').attributes('dir')).toBe('auto');
      expect(
        wrapper.findAll('[dir]').every((node) => node.attributes('dir') === 'auto')
      ).toBe(true);
      expect(
        wrapper.get('.logo-container').classes().includes('logo-container--controls-left')
      ).toBe(fixture.controlsLeft);
      expect(document.documentElement.dir).toBe('rtl');
      wrapper.unmount();
    }
  });
});

describe('RTL CSS layer invariants', () => {
  const styleCss = readFileSync('src/style.css', 'utf8');
  const appLayout = readFileSync('src/components/layout/AppLayout.vue', 'utf8');
  const loginView = readFileSync('src/components/views/LoginView.vue', 'utf8');
  const titlebar = readFileSync('src/components/layout/Titlebar.vue', 'utf8');
  const sidebar = readFileSync('src/components/layout/Sidebar.vue', 'utf8');

  it('uses per-script system font fallbacks after Cal Sans with no bundled font faces', () => {
    const fallback = styleCss.match(/--font-script-fallback:\s*([^;]+);/)?.[1] ?? '';
    expect(fallback.replace(/\s+/g, ' ').trim()).toBe(
      "'SF Arabic', 'Geeza Pro', 'Segoe UI', 'Noto Sans Arabic', 'Noto Naskh Arabic', 'Hiragino Sans', 'Yu Gothic UI', 'Microsoft YaHei', 'Noto Sans CJK SC', system-ui, sans-serif"
    );
    expect(styleCss).toMatch(/--font-ui:\s*'Cal Sans UI',\s*var\(--font-script-fallback\);/);
    expect(styleCss).toMatch(/--font-geo:\s*'Cal Sans UI Geo',\s*var\(--font-script-fallback\);/);
    expect(styleCss).toMatch(/--font-text:\s*'Cal Sans UI Text',\s*var\(--font-script-fallback\);/);

    const fontFaces = walk('src', ['.css', '.vue', '.ts']).filter((file) =>
      /@font-face\b/i.test(file.text)
    );
    expect(fontFaces).toEqual([]);
  });

  it('mirrors directional icons with the composable scale property only', () => {
    expect(styleCss).toMatch(
      /\[dir=['"]rtl['"]\]\s+\.dir-icon\s*\{[^}]*scale:\s*-1 1;/
    );
    expect(styleCss).not.toMatch(/scaleX\(\s*-1\s*\)/);
  });

  it('flips the detail panel, slide-over anchor, shadow and transform in RTL', () => {
    expect(appLayout).toMatch(/border-inline-start:\s*1px solid var\(--color-border\);/);
    expect(appLayout).toContain('inset-inline-start: 0;');
    expect(appLayout).toContain('border-start-end-radius: 0;');
    expect(appLayout).toContain('border-end-end-radius: 0;');
    expect(appLayout).toContain('inset-inline-start: auto;');
    expect(appLayout).toContain('inset-inline-end: 0;');
    expect(appLayout).toMatch(
      /\[dir=['"]rtl['"]\]\s+\.panel-toggle\s*\{\s*transform:\s*translate\(100%,\s*-100%\);/
    );
    const rtlAside = appLayout.match(
      /\[dir=['"]rtl['"]\]\s+\.items-content > aside\s*\{([\s\S]*?)\}/
    )?.[1];
    expect(rtlAside).toMatch(/box-shadow:\s*8px 0 24px/);
    expect(rtlAside).toMatch(/transform:\s*translateX\(-100%\);/);
    expect(appLayout).toMatch(
      /\[dir=['"]rtl['"]\]\s+\.items-content > aside\.is-open\s*\{\s*transform:\s*translateX\(0\);/
    );
  });

  it('reverses the login mask gradient in RTL and keeps physical platform chrome reserved', () => {
    const rtlMask = loginView.match(
      /\[dir=['"]rtl['"]\]\s+\.user-list-wrapper\s*\{([\s\S]*?)\}/
    )?.[1];
    expect(rtlMask).toMatch(/mask-image:\s*linear-gradient\(\s*to left/);
    expect(rtlMask).toMatch(/-webkit-mask-image:\s*linear-gradient\(\s*to left/);
    expect(rtlMask).not.toMatch(/to right/);

    expect(titlebar).toContain('padding-left: 4.75rem;');
    expect(titlebar).toContain('padding-right: 9.75rem;');
    expect(sidebar).toContain('padding-left: 4.75rem;');
    expect(sidebar).toContain('padding-right: 9.75rem;');
  });

  it('never uses :dir() anywhere in the renderer sources', () => {
    const hits = walk('src', ['.css', '.vue', '.ts'])
      .filter((file) => /:dir\s*\(/i.test(file.text))
      .map((file) => file.path);
    expect(hits).toEqual([]);
  });
});
