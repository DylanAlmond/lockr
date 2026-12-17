import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { defineComponent, h } from 'vue';
import { mount, flushPromises } from '@vue/test-utils';
import { createRouter, createMemoryHistory, type Router } from 'vue-router';
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import LoginView from '../../src/components/views/LoginView.vue';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const mockedInvoke = vi.mocked(tauriInvoke);

const ALICE = { id: 'user-1', name: 'Alice', color: '#6240BF', icon: null };
const BOB = { id: 'user-2', name: 'Bob', color: '#6240BF', icon: null };

const Blank = defineComponent({
  setup() {
    return () => h('div');
  }
});

function makeRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: Blank },
      { path: '/auth', component: LoginView },
      { path: '/all-items', component: Blank }
    ]
  });
}

async function mountLogin(route: string): Promise<{ wrapper: ReturnType<typeof mount>; router: Router }> {
  const router = makeRouter();
  await router.push(route);
  await router.isReady();

  const wrapper = mount(LoginView, { global: { plugins: [router] } });
  await flushPromises();
  return { wrapper, router };
}

function submitButton(wrapper: ReturnType<typeof mount>) {
  return wrapper.find('button[type="submit"]');
}

/** The countdown text as actually rendered by the label and the button. */
function countdownText(wrapper: ReturnType<typeof mount>) {
  const label = wrapper.find('.error-text').text();
  const button = submitButton(wrapper).text();
  return {
    label,
    button,
    labelValue: label.match(/Try again in (.+)\.$/)?.[1] ?? null,
    buttonValue: button.match(/^Try again in (.+)$/)?.[1] ?? null
  };
}

function isolate(value: string): string {
  return `\u2068${value}\u2069`;
}

function expectSyncedCountdown(
  wrapper: ReturnType<typeof mount>,
  expected: string
) {
  const { labelValue, buttonValue } = countdownText(wrapper);
  expect(labelValue).toBe(isolate(expected));
  expect(buttonValue).toBe(isolate(expected));
  expect(labelValue).toBe(buttonValue);
}

describe('renderer:login-throttle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the installation-wide countdown on the user list', async () => {
    vi.useFakeTimers();

    mockedInvoke.mockImplementation(async (command: string) => {
      if (command === 'get_users') return [ALICE, BOB];
      if (command === 'get_login_throttle') {
        return { locked: true, retryAfterSecs: 2, message: '' };
      }
      return undefined;
    });

    const { wrapper } = await mountLogin('/auth');
    await flushPromises();

    expect(wrapper.find('form').exists()).toBe(false);
    expect(wrapper.find('.error-text').text()).toContain(
      `Too many failed login attempts. Try again in ${isolate('2 seconds')}.`
    );

    await vi.advanceTimersByTimeAsync(1000);
    await flushPromises();
    expect(wrapper.find('.error-text').text()).toContain(
      `Try again in ${isolate('1 second')}.`
    );

    await vi.advanceTimersByTimeAsync(1000);
    await flushPromises();
    expect(wrapper.find('.error-text').exists()).toBe(false);
  });

  it('shows the pre-submit countdown and disables submit while the profile is locked', async () => {
    vi.useFakeTimers();

    mockedInvoke.mockImplementation(async (command: string) => {
      if (command === 'get_users') return [ALICE];
      if (command === 'get_login_throttle') {
        return {
          locked: true,
          retryAfterSecs: 2,
          message: 'Too many failed login attempts. Try again in 2 seconds.'
        };
      }
      return undefined;
    });

    const { wrapper } = await mountLogin('/auth?user=user-1');
    await wrapper.find('input[name="master_password"]').setValue('some-password');
    await flushPromises();

    expect(wrapper.text()).toContain(
      `Too many failed login attempts. Try again in ${isolate('2 seconds')}.`
    );
    expect(wrapper.text()).toContain(`Try again in ${isolate('2 seconds')}`);
    expect(submitButton(wrapper).attributes('disabled')).toBeDefined();

    await vi.advanceTimersByTimeAsync(1000);
    await flushPromises();
    expect(wrapper.text()).toContain(
      `Too many failed login attempts. Try again in ${isolate('1 second')}.`
    );
    expect(wrapper.text()).toContain(`Try again in ${isolate('1 second')}`);

    await vi.advanceTimersByTimeAsync(1000);
    await flushPromises();
    expect(wrapper.text()).not.toContain('Too many failed login attempts');
    expect(submitButton(wrapper).attributes('disabled')).toBeUndefined();
  });

  it('ignores the backend static message for a rejected login and derives the countdown', async () => {
    let loginAttempted = false;
    // Deliberately stale, as the backend message is computed at rejection time.
    // The display must use retryAfterSecs and must not show this value.
    const staleBackendMessage =
      'Too many failed login attempts. Try again in 34 seconds.';

    mockedInvoke.mockImplementation(async (command: string) => {
      if (command === 'get_users') return [ALICE];
      if (command === 'get_login_throttle') {
        return loginAttempted
          ? { locked: true, retryAfterSecs: 300, message: staleBackendMessage }
          : { locked: false, retryAfterSecs: 0, message: '' };
      }
      if (command === 'login_user') {
        loginAttempted = true;
        throw 'Wrong master password';
      }
      if (command === 'logout') return undefined;
      return undefined;
    });

    const { wrapper } = await mountLogin('/auth?user=user-1');
    await wrapper.find('input[name="master_password"]').setValue('wrong-password');
    await flushPromises();

    expect(submitButton(wrapper).attributes('disabled')).toBeUndefined();

    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(loginAttempted).toBe(true);
    expect(mockedInvoke).toHaveBeenCalledWith('login_user', {
      id: 'user-1',
      masterPassword: 'wrong-password'
    });
    expectSyncedCountdown(wrapper, '5 minutes');
    expect(wrapper.text()).not.toContain('34 seconds');
    expect(wrapper.text()).not.toContain('Wrong master password');
    expect(submitButton(wrapper).attributes('disabled')).toBeDefined();
  });

  it('renders one source of truth for the label and button on every tick', async () => {
    vi.useFakeTimers();

    mockedInvoke.mockImplementation(async (command: string) => {
      if (command === 'get_users') return [ALICE];
      if (command === 'get_login_throttle') {
        return {
          locked: true,
          retryAfterSecs: 300,
          message: 'Too many failed login attempts. Try again in 34 seconds.'
        };
      }
      return undefined;
    });

    const { wrapper } = await mountLogin('/auth?user=user-1');
    await flushPromises();

    // The label appears immediately for a selected locked profile.
    expectSyncedCountdown(wrapper, '5 minutes');
    expect(wrapper.text()).not.toContain('34 seconds');

    await vi.advanceTimersByTimeAsync(1000);
    await flushPromises();
    expectSyncedCountdown(wrapper, '4 minutes 59 seconds');

    await vi.advanceTimersByTimeAsync(1000);
    await flushPromises();
    expectSyncedCountdown(wrapper, '4 minutes 58 seconds');
  });

  const durationCases: Array<[number, string]> = [
    [3661, '1 hour 1 minute 1 second'],
    [61, '1 minute 1 second'],
    [2, '2 seconds'],
    [1, '1 second']
  ];

  it.each(durationCases)(
    'formats %i remaining seconds as "%s" in both places',
    async (retryAfterSecs, expected) => {
      vi.useFakeTimers();

      mockedInvoke.mockImplementation(async (command: string) => {
        if (command === 'get_users') return [ALICE];
        if (command === 'get_login_throttle') {
          return { locked: true, retryAfterSecs, message: '' };
        }
        return undefined;
      });

      const { wrapper } = await mountLogin('/auth?user=user-1');
      await flushPromises();

      expectSyncedCountdown(wrapper, expected);
    }
  );

  it('ignores a stale throttle response after a rapid profile switch', async () => {
    const resolvers: Array<(value: unknown) => void> = [];

    mockedInvoke.mockImplementation(async (command: string) => {
      if (command === 'get_users') return [ALICE, BOB];
      if (command === 'get_login_throttle') {
        return new Promise((resolve) => {
          resolvers.push(resolve);
        });
      }
      return undefined;
    });

    const { wrapper, router } = await mountLogin('/auth?user=user-1');
    await router.push('/auth?user=user-2');
    await flushPromises();

    expect(resolvers).toHaveLength(2);

    resolvers[1]({ locked: false, retryAfterSecs: 0, message: '' });
    await flushPromises();
    resolvers[0]({
      locked: true,
      retryAfterSecs: 60,
      message: 'The installation is locked'
    });
    await flushPromises();

    expect(wrapper.text()).not.toContain('The installation is locked');
    expect(wrapper.text()).not.toContain('Too many failed attempts');
  });

  it('clears the login error when returning to the user list', async () => {
    mockedInvoke.mockImplementation(async (command: string) => {
      if (command === 'get_users') return [ALICE];
      if (command === 'get_login_throttle') {
        return { locked: false, retryAfterSecs: 0, message: '' };
      }
      if (command === 'login_user') throw 'Wrong master password';
      return undefined;
    });

    const { wrapper, router } = await mountLogin('/auth?user=user-1');
    await wrapper.find('input[name="master_password"]').setValue('wrong-password');
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(wrapper.find('.error-banner__message').text()).toContain(
      'Failed to unlock vaults'
    );

    await router.replace('/auth');
    await flushPromises();

    expect(wrapper.find('.error-banner__message').exists()).toBe(false);
    expect(wrapper.find('form').exists()).toBe(false);
  });

  it('discards an in-flight failure after navigating back', async () => {
    let rejectLogin: ((reason?: unknown) => void) | null = null;

    mockedInvoke.mockImplementation(async (command: string) => {
      if (command === 'get_users') return [ALICE];
      if (command === 'get_login_throttle') {
        return { locked: false, retryAfterSecs: 0, message: '' };
      }
      if (command === 'login_user') {
        return new Promise((_resolve, reject) => {
          rejectLogin = reject;
        });
      }
      return undefined;
    });

    const { wrapper, router } = await mountLogin('/auth?user=user-1');
    await wrapper.find('input[name="master_password"]').setValue('wrong-password');
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    await router.replace('/auth');
    await flushPromises();

    rejectLogin?.('Wrong master password');
    await flushPromises();

    expect(wrapper.find('.error-banner__message').exists()).toBe(false);
    expect(wrapper.find('.error-text').exists()).toBe(false);
    expect(wrapper.find('form').exists()).toBe(false);
  });

  it('logs out when a login succeeds after navigating back', async () => {
    let resolveLogin: ((value: unknown) => void) | null = null;

    mockedInvoke.mockImplementation(async (command: string) => {
      if (command === 'get_users') return [ALICE];
      if (command === 'get_user') return ALICE;
      if (command === 'get_login_throttle') {
        return { locked: false, retryAfterSecs: 0, message: '' };
      }
      if (command === 'login_user') {
        return new Promise((resolve) => {
          resolveLogin = resolve;
        });
      }
      if (command === 'logout') return undefined;
      return undefined;
    });

    const { wrapper, router } = await mountLogin('/auth?user=user-1');
    await wrapper.find('input[name="master_password"]').setValue('correct-password');
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    await router.replace('/auth');
    await flushPromises();

    resolveLogin?.([{ id: 'vault-1', name: 'Vault' }]);
    await flushPromises();

    expect(mockedInvoke).toHaveBeenCalledWith('logout', undefined);
    expect(wrapper.find('form').exists()).toBe(false);
  });

  it('clears a previous failure when another profile is selected', async () => {
    mockedInvoke.mockImplementation(async (command: string) => {
      if (command === 'get_users') return [ALICE, BOB];
      if (command === 'get_login_throttle') {
        return { locked: false, retryAfterSecs: 0, message: '' };
      }
      if (command === 'login_user') throw 'Wrong master password';
      return undefined;
    });

    const { wrapper, router } = await mountLogin('/auth?user=user-1');
    await wrapper.find('input[name="master_password"]').setValue('wrong-password');
    await wrapper.find('form').trigger('submit');
    await flushPromises();
    expect(wrapper.find('.error-banner__message').text()).toContain('Failed to unlock');

    await router.push('/auth?user=user-2');
    await flushPromises();

    expect(wrapper.find('.error-banner__message').exists()).toBe(false);
    expect(wrapper.find('form').exists()).toBe(true);
  });

  it('clears its countdown timer on unmount', async () => {
    vi.useFakeTimers();

    mockedInvoke.mockImplementation(async (command: string) => {
      if (command === 'get_users') return [ALICE];
      if (command === 'get_login_throttle') {
        return { locked: true, retryAfterSecs: 5, message: 'locked' };
      }
      return undefined;
    });

    const { wrapper } = await mountLogin('/auth?user=user-1');
    expect(vi.getTimerCount()).toBeGreaterThan(0);

    wrapper.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
