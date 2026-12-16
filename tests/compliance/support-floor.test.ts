import { afterEach, describe, expect, it, vi } from 'vitest';
import { boot } from '../../src/boot';
import {
  UNSUPPORTED_DETAIL,
  UNSUPPORTED_TITLE,
  isLinuxPlatform,
  renderUnsupportedScreen,
  shouldBlockBoot,
  type BootEnvironment
} from '../../src/support-gate';

const linuxUnsupported: BootEnvironment = {
  platform: 'Linux x86_64',
  userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko)',
  supportsHasSelector: false
};

const linuxSupported: BootEnvironment = {
  ...linuxUnsupported,
  supportsHasSelector: true
};

const windowsUnsupported: BootEnvironment = {
  platform: 'Win32',
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
  supportsHasSelector: false
};

const macUnsupported: BootEnvironment = {
  platform: 'MacIntel',
  userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)',
  supportsHasSelector: false
};

afterEach(() => {
  document.body.replaceChildren();
  document.title = '';
});

describe('Linux :has() capability gate', () => {
  it('blocks boot on Linux when :has() is unsupported, shows static English copy, and never mounts', () => {
    document.body.innerHTML = '<div id="app"></div>';
    const mount = vi.fn();

    const started = boot({ environment: linuxUnsupported, mount });

    expect(started).toBe(false);
    expect(mount).not.toHaveBeenCalled();
    const root = document.querySelector('#app main');
    expect(root).not.toBeNull();
    expect(root?.querySelector('h1')?.textContent).toBe(UNSUPPORTED_TITLE);
    expect(root?.querySelector('p')?.textContent).toBe(UNSUPPORTED_DETAIL);
    expect(root?.textContent).toContain('WebKitGTK 2.36');
    expect(document.querySelector('#app')?.children).toHaveLength(1);
  });

  it('mounts on Linux when :has() is supported', () => {
    document.body.innerHTML = '<div id="app"></div>';
    const mount = vi.fn();

    const started = boot({ environment: linuxSupported, mount });

    expect(started).toBe(true);
    expect(mount).toHaveBeenCalledTimes(1);
    expect(document.querySelector('#app main')).toBeNull();
  });

  it.each([windowsUnsupported, macUnsupported])(
    'does not gate non-Linux platforms even when CSS.supports reports false',
    (environment) => {
      const mount = vi.fn();

      const started = boot({ environment, mount });

      expect(started).toBe(true);
      expect(mount).toHaveBeenCalledTimes(1);
    }
  );

  it('recognises Linux desktop platforms but not Android', () => {
    expect(isLinuxPlatform('Linux x86_64', linuxUnsupported.userAgent)).toBe(true);
    expect(isLinuxPlatform('', 'Mozilla/5.0 (X11; Ubuntu; Linux aarch64)')).toBe(true);
    expect(isLinuxPlatform('Linux armv8l', 'Mozilla/5.0 (Linux; Android 14; Pixel 8)')).toBe(false);
    expect(isLinuxPlatform('Win32', windowsUnsupported.userAgent)).toBe(false);
    expect(isLinuxPlatform('MacIntel', macUnsupported.userAgent)).toBe(false);
  });

  it('blocks only Linux runtimes without :has() support', () => {
    expect(shouldBlockBoot(linuxUnsupported)).toBe(true);
    expect(shouldBlockBoot(linuxSupported)).toBe(false);
    expect(shouldBlockBoot(windowsUnsupported)).toBe(false);
    expect(shouldBlockBoot(macUnsupported)).toBe(false);
  });

  it('renders the unsupported screen without requiring a Vue mount point', () => {
    document.body.innerHTML = '<div id="app"></div>';

    renderUnsupportedScreen(document);

    expect(document.querySelector('#app h1')?.textContent).toBe(UNSUPPORTED_TITLE);
    expect(document.querySelector('#app p')?.textContent).toBe(UNSUPPORTED_DETAIL);
  });
});
