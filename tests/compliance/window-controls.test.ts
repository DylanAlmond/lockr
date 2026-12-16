import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import Titlebar from '../../src/components/layout/Titlebar.vue';
import Sidebar from '../../src/components/layout/Sidebar.vue';
import { detectPlatform } from '../../src/util/platform';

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
  invoke: vi.fn()
}));

vi.mock('../../src/assets/logo-text.svg', () => ({
  default: { name: 'LogoStub', render: () => null }
}));

// renderer:window-controls - platform chrome is owned by the OS, never by
// page direction. Platform detection reads only the webview's own strings.
describe('renderer:window-controls platform detection', () => {
  it('detects macOS from WKWebView user agent and platform strings', () => {
    expect(
      detectPlatform(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)',
        'MacIntel'
      )
    ).toBe('macos');
    expect(detectPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)', '')).toBe('macos');
  });

  it('detects Windows from WebView2 user agent and platform strings', () => {
    expect(
      detectPlatform(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0',
        'Win32'
      )
    ).toBe('windows');
    expect(detectPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', '')).toBe('windows');
  });

  it('falls back to Linux for WebKitGTK and unknown webviews', () => {
    expect(
      detectPlatform(
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko)',
        'Linux x86_64'
      )
    ).toBe('linux');
    expect(detectPlatform('', '')).toBe('linux');
  });
});

const originalUserAgent = Object.getOwnPropertyDescriptor(window.navigator, 'userAgent');
const originalPlatform = Object.getOwnPropertyDescriptor(window.navigator, 'platform');

function setNavigator(userAgent: string, platform: string) {
  Object.defineProperty(window.navigator, 'userAgent', { configurable: true, value: userAgent });
  Object.defineProperty(window.navigator, 'platform', { configurable: true, value: platform });
}

function restoreNavigatorProperty(name: 'userAgent' | 'platform', descriptor?: PropertyDescriptor) {
  if (descriptor) {
    Object.defineProperty(window.navigator, name, descriptor);
  } else {
    Reflect.deleteProperty(window.navigator, name);
  }
}

const MAC_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15';
const WINDOWS_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0';
const LINUX_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko)';

describe('renderer:window-controls titlebar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    windowMock.isMaximized.mockResolvedValue(false);
    windowMock.onResized.mockResolvedValue(() => {});
  });

  afterEach(() => {
    restoreNavigatorProperty('userAgent', originalUserAgent);
    restoreNavigatorProperty('platform', originalPlatform);
    document.documentElement.removeAttribute('dir');
  });

  it.each([
    { name: 'macOS', userAgent: MAC_UA, platform: 'MacIntel', side: 'left', macClass: true },
    { name: 'Windows', userAgent: WINDOWS_UA, platform: 'Win32', side: 'right', macClass: false },
    { name: 'Linux', userAgent: LINUX_UA, platform: 'Linux x86_64', side: 'right', macClass: false }
  ])(
    'places $name controls on the physical $side with the platform strip reserved',
    async ({ userAgent, platform, side, macClass }) => {
      setNavigator(userAgent, platform);
      const wrapper = mount(Titlebar);
      await flushPromises();

      const nav = wrapper.get('nav');
      expect(nav.classes()).toContain(`title-bar--controls-${side}`);
      expect(nav.attributes('data-window-controls-side')).toBe(side);
      expect(nav.attributes('data-tauri-drag-region')).toBeDefined();

      const content = wrapper.get('.title-bar-content');
      expect(content.attributes('data-tauri-drag-region')).toBeDefined();

      const cluster = wrapper.get('.window-button-container');
      expect(cluster.classes().includes('window-button-container--macos')).toBe(macClass);
      expect(cluster.attributes('dir')).toBe('ltr');

      wrapper.unmount();
    }
  );

  it('keeps minimize/maximize/close order and actions in LTR and RTL', async () => {
    setNavigator(MAC_UA, 'MacIntel');

    for (const dir of ['ltr', 'rtl'] as const) {
      vi.clearAllMocks();
      document.documentElement.setAttribute('dir', dir);
      const wrapper = mount(Titlebar);
      await flushPromises();

      const buttons = wrapper.findAll('.window-button');
      expect(buttons.map((button) => button.attributes('data-window-action'))).toEqual([
        'minimize',
        'maximize',
        'close'
      ]);
      expect(buttons.map((button) => button.attributes('type'))).toEqual([
        'button',
        'button',
        'button'
      ]);
      expect(wrapper.get('.window-button-container').attributes('dir')).toBe('ltr');

      await buttons[0].trigger('click');
      await buttons[1].trigger('click');
      await buttons[2].trigger('click');

      expect(windowMock.minimize).toHaveBeenCalledTimes(1);
      expect(windowMock.toggleMaximize).toHaveBeenCalledTimes(1);
      expect(windowMock.close).toHaveBeenCalledTimes(1);

      wrapper.unmount();
    }
  });

  it('keeps the window buttons focusable', async () => {
    setNavigator(MAC_UA, 'MacIntel');
    const wrapper = mount(Titlebar, { attachTo: document.body });
    await flushPromises();

    for (const button of wrapper.findAll('.window-button')) {
      const element = button.element as HTMLButtonElement;
      element.focus();
      expect(document.activeElement).toBe(element);
      expect(element.disabled).toBe(false);
    }

    wrapper.unmount();
  });

  it('marks the shell titlebar so the sidebar owns the macOS left reservation', async () => {
    setNavigator(MAC_UA, 'MacIntel');
    const standalone = mount(Titlebar);
    const shell = mount(Titlebar, { props: { withSidebar: true } });
    await flushPromises();

    expect(standalone.get('nav').classes()).not.toContain('title-bar--with-sidebar');
    expect(shell.get('nav').classes()).toContain('title-bar--with-sidebar');
    expect(shell.get('nav').classes()).toContain('title-bar--controls-left');

    standalone.unmount();
    shell.unmount();
  });
});

describe('renderer:window-controls sidebar chrome', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(tauriInvoke).mockResolvedValue([]);
  });

  afterEach(() => {
    restoreNavigatorProperty('userAgent', originalUserAgent);
    restoreNavigatorProperty('platform', originalPlatform);
    document.documentElement.removeAttribute('dir');
  });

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
    const wrapper = mount(Sidebar, { global: { plugins: [router] } });
    await flushPromises();
    return wrapper;
  }

  it.each([
    { name: 'macOS', userAgent: MAC_UA, platform: 'MacIntel', reserveLeft: true },
    { name: 'Windows', userAgent: WINDOWS_UA, platform: 'Win32', reserveLeft: false },
    { name: 'Linux', userAgent: LINUX_UA, platform: 'Linux x86_64', reserveLeft: false }
  ])(
    'reserves the sidebar header strip only for macOS ($name)',
    async ({ userAgent, platform, reserveLeft }) => {
      setNavigator(userAgent, platform);
      const wrapper = await mountSidebar();

      const header = wrapper.get('header');
      expect(header.attributes('data-platform')).toBe(
        reserveLeft ? 'macos' : platform === 'Win32' ? 'windows' : 'linux'
      );

      const logo = wrapper.get('.logo-container');
      expect(logo.classes().includes('logo-container--controls-left')).toBe(reserveLeft);
      expect(logo.attributes('data-tauri-drag-region')).toBeDefined();

      wrapper.unmount();
    }
  );
});
