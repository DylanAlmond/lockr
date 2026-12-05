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

describe('renderer:login-throttle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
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
      'Too many failed login attempts. Try again in 2 seconds.'
    );
    expect(wrapper.text()).toContain('Try again in 2 seconds');
    expect(submitButton(wrapper).attributes('disabled')).toBeDefined();

    await vi.advanceTimersByTimeAsync(1000);
    await flushPromises();
    expect(wrapper.text()).toContain(
      'Too many failed login attempts. Try again in 1 second.'
    );
    expect(wrapper.text()).toContain('Try again in 1 second');

    await vi.advanceTimersByTimeAsync(1000);
    await flushPromises();
    expect(wrapper.text()).not.toContain('Too many failed login attempts');
    expect(submitButton(wrapper).attributes('disabled')).toBeUndefined();
  });

  it('displays the backend throttle message for a rejected login, not the core error', async () => {
    let loginAttempted = false;
    const backendMessage =
      'Too many failed login attempts. Try again in 5 minutes.';

    mockedInvoke.mockImplementation(async (command: string) => {
      if (command === 'get_users') return [ALICE];
      if (command === 'get_login_throttle') {
        return loginAttempted
          ? { locked: true, retryAfterSecs: 300, message: backendMessage }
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
    expect(wrapper.text()).toContain(backendMessage);
    expect(wrapper.text()).not.toContain('Wrong master password');
    expect(submitButton(wrapper).attributes('disabled')).toBeDefined();
  });

  it('ignores a stale throttle response after a rapid profile switch', async () => {
    const resolvers: Record<string, (value: unknown) => void> = {};

    mockedInvoke.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
      if (command === 'get_users') return [ALICE, BOB];
      if (command === 'get_login_throttle') {
        const id = String(args?.id);
        return new Promise((resolve) => {
          resolvers[id] = resolve;
        });
      }
      return undefined;
    });

    const { wrapper, router } = await mountLogin('/auth?user=user-1');
    await router.push('/auth?user=user-2');
    await flushPromises();

    resolvers['user-2']({ locked: false, retryAfterSecs: 0, message: '' });
    await flushPromises();
    resolvers['user-1']({ locked: true, retryAfterSecs: 60, message: 'Alice is locked' });
    await flushPromises();

    expect(wrapper.text()).not.toContain('Alice is locked');
    expect(wrapper.text()).not.toContain('Too many failed attempts');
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
