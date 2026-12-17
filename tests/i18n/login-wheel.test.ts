import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import LoginView from '../../src/components/views/LoginView.vue';
import { clearStoredLocale, setLocale } from '../../src/i18n';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ push: vi.fn() })
}));

const mockedInvoke = vi.mocked(tauriInvoke);

const ALICE = {
  id: 'user-1',
  name: 'Alice',
  color: '#6240BF',
  icon: null
};

async function mountLogin() {
  mockedInvoke.mockImplementation(async (command: string) => {
    if (command === 'get_users') return [ALICE];
    if (command === 'get_login_throttle') return { locked: false, retryAfterSecs: 0 };
    return undefined;
  });
  const wrapper = mount(LoginView);
  await flushPromises();
  await nextTick();
  return wrapper;
}

function dispatchWheel(element: Element, init: WheelEventInit) {
  const event = new WheelEvent('wheel', {
    bubbles: true,
    cancelable: true,
    ...init
  });
  element.dispatchEvent(event);
  return event;
}

beforeEach(async () => {
  vi.clearAllMocks();
  clearStoredLocale();
  await setLocale('en-GB');
});

afterEach(async () => {
  document.documentElement.dir = 'ltr';
  await setLocale('en-GB');
  await nextTick();
  clearStoredLocale();
});

describe('LoginView wheel scrolling', () => {
  it('cancels only translated vertical wheel and scrolls horizontally with sign awareness', async () => {
    const wrapper = await mountLogin();
    const container = wrapper.get('.user-list-wrapper').element as HTMLElement;

    Object.defineProperty(container, 'scrollWidth', { configurable: true, value: 500 });
    Object.defineProperty(container, 'clientWidth', { configurable: true, value: 200 });
    container.scrollLeft = 0;

    const horizontal = dispatchWheel(container, { deltaX: 50, deltaY: 0 });
    expect(horizontal.defaultPrevented).toBe(false);
    expect(container.scrollLeft).toBe(0);

    const down = dispatchWheel(container, { deltaY: 100 });
    expect(down.defaultPrevented).toBe(true);
    expect(container.scrollLeft).toBe(100);

    dispatchWheel(container, { deltaY: 1000 });
    expect(container.scrollLeft).toBe(300);
    dispatchWheel(container, { deltaY: 100 });
    expect(container.scrollLeft).toBe(300);
    dispatchWheel(container, { deltaY: -1000 });
    expect(container.scrollLeft).toBe(0);
    dispatchWheel(container, { deltaY: -100 });
    expect(container.scrollLeft).toBe(0);

    wrapper.unmount();
  });

  it('scrolls negatively in RTL and clamps at both ends', async () => {
    document.documentElement.dir = 'rtl';
    const wrapper = await mountLogin();
    const container = wrapper.get('.user-list-wrapper').element as HTMLElement;

    Object.defineProperty(container, 'scrollWidth', { configurable: true, value: 500 });
    Object.defineProperty(container, 'clientWidth', { configurable: true, value: 200 });
    container.scrollLeft = 0;

    const down = dispatchWheel(container, { deltaY: 100 });
    expect(down.defaultPrevented).toBe(true);
    expect(container.scrollLeft).toBe(-100);

    dispatchWheel(container, { deltaY: 1000 });
    expect(container.scrollLeft).toBe(-300);
    dispatchWheel(container, { deltaY: 100 });
    expect(container.scrollLeft).toBe(-300);
    dispatchWheel(container, { deltaY: -1000 });
    expect(container.scrollLeft).toBe(0);
    dispatchWheel(container, { deltaY: -100 });
    expect(container.scrollLeft).toBe(0);

    wrapper.unmount();
  });

  it('uses scrollBy when available with a signed delta', async () => {
    document.documentElement.dir = 'rtl';
    const wrapper = await mountLogin();
    const container = wrapper.get('.user-list-wrapper').element as HTMLElement;
    const scrollBy = vi.fn();
    Object.defineProperty(container, 'scrollBy', { configurable: true, value: scrollBy });
    Object.defineProperty(container, 'scrollWidth', { configurable: true, value: 500 });
    Object.defineProperty(container, 'clientWidth', { configurable: true, value: 200 });
    container.scrollLeft = 0;

    dispatchWheel(container, { deltaY: 80 });
    expect(scrollBy).toHaveBeenCalledWith({ left: -80, behavior: 'auto' });

    await setLocale('en-GB');
    document.documentElement.dir = 'ltr';
    dispatchWheel(container, { deltaY: 80 });
    expect(scrollBy).toHaveBeenLastCalledWith({ left: 80, behavior: 'auto' });

    wrapper.unmount();
  });
});
