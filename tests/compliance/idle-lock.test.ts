import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { defineComponent, h } from 'vue';
import { mount, flushPromises } from '@vue/test-utils';
import { createRouter, createMemoryHistory, type Router } from 'vue-router';
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { useSessionTimeout } from '../../src/composables/useSessionTimeout';
import { useUser } from '../../src/composables/useUser';
import useAppStore from '../../src/stores/appStore';
import { invoke } from '../../src/util/ipc';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const Blank = defineComponent({
  setup() {
    return () => h('div');
  }
});

const mockedInvoke = vi.mocked(tauriInvoke);

function makeRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: Blank },
      { path: '/all-items', component: Blank },
      { path: '/auth', component: Blank }
    ]
  });
}

async function mountSession(options: {
  idleTimeoutSecs: number;
  absoluteLifetimeSecs: number;
  failPolicy?: boolean;
}): Promise<{ wrapper: ReturnType<typeof mount>; router: Router }> {
  const router = makeRouter();
  await router.push('/all-items');
  await router.isReady();

  const Probe = defineComponent({
    setup() {
      const { user } = useUser();
      user.value = {
        id: 'user-1',
        name: 'Alice',
        color: '#6240BF',
        icon: null
      };
      useSessionTimeout();
      return () => h('div');
    }
  });

  mockedInvoke.mockImplementation(async (command: string) => {
    if (command === 'get_session_policy') {
      if (options.failPolicy) throw 'policy unavailable';
      return {
        idleTimeoutSecs: options.idleTimeoutSecs,
        absoluteLifetimeSecs: options.absoluteLifetimeSecs
      };
    }
    if (command === 'logout') return undefined;
    return undefined;
  });

  const wrapper = mount(Probe, { global: { plugins: [router] } });
  await flushPromises();

  return { wrapper, router };
}

describe('renderer:idle-lock', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('ends the session when no interaction occurs before the idle timeout', async () => {
    vi.useFakeTimers();
    const { wrapper, router } = await mountSession({
      idleTimeoutSecs: 1,
      absoluteLifetimeSecs: 100
    });
    const { state } = useAppStore();
    state.activeItem = { id: 'item-1' } as never;

    expect(mockedInvoke).toHaveBeenCalledWith('get_session_policy', undefined);

    await vi.advanceTimersByTimeAsync(1000);
    await flushPromises();

    expect(mockedInvoke).toHaveBeenCalledWith('logout', undefined);
    expect(router.currentRoute.value.path).toBe('/auth');
    expect(state.activeItem).toBeNull();

    wrapper.unmount();
  });

  it('resets the idle timer on user interaction', async () => {
    vi.useFakeTimers();
    const { wrapper, router } = await mountSession({
      idleTimeoutSecs: 2,
      absoluteLifetimeSecs: 100
    });

    await vi.advanceTimersByTimeAsync(1500);
    window.dispatchEvent(new Event('pointerdown'));
    expect(mockedInvoke).toHaveBeenCalledWith('touch_session', undefined);
    await vi.advanceTimersByTimeAsync(1500);

    expect(mockedInvoke).not.toHaveBeenCalledWith('logout', undefined);
    expect(router.currentRoute.value.path).toBe('/all-items');

    await vi.advanceTimersByTimeAsync(500);
    await flushPromises();

    expect(mockedInvoke).toHaveBeenCalledWith('logout', undefined);
    expect(router.currentRoute.value.path).toBe('/auth');

    wrapper.unmount();
  });

  it('routes a session-expired command error to login and drops secret state', async () => {
    const { wrapper, router } = await mountSession({
      idleTimeoutSecs: 900,
      absoluteLifetimeSecs: 28800
    });
    const { state } = useAppStore();
    state.activeItem = { id: 'item-1' } as never;

    mockedInvoke.mockImplementation(async (command: string) => {
      if (command === 'logout') return undefined;
      throw { code: 'session.expired', params: {} };
    });

    await expect(invoke('get_item_secret')).rejects.toMatchObject({
      code: 'session.expired',
      params: {}
    });
    await flushPromises();

    expect(router.currentRoute.value.path).toBe('/auth');
    expect(useUser().user.value).toBeNull();
    expect(state.activeItem).toBeNull();

    wrapper.unmount();
  });

  it('ends the session at the absolute lifetime even with interaction', async () => {
    vi.useFakeTimers();
    const { wrapper, router } = await mountSession({
      idleTimeoutSecs: 900,
      absoluteLifetimeSecs: 2
    });

    // Keep the idle deadline far away; the absolute timer must still fire.
    window.dispatchEvent(new Event('pointerdown'));
    await vi.advanceTimersByTimeAsync(2000);
    await flushPromises();

    expect(mockedInvoke).toHaveBeenCalledWith('logout', undefined);
    expect(router.currentRoute.value.path).toBe('/auth');

    wrapper.unmount();
  });

  it('reports interaction to the core at most once every 30 seconds', async () => {
    vi.useFakeTimers();
    const { wrapper } = await mountSession({
      idleTimeoutSecs: 900,
      absoluteLifetimeSecs: 28800
    });
    mockedInvoke.mockClear();

    const touchCount = () =>
      mockedInvoke.mock.calls.filter(([command]) => command === 'touch_session').length;

    window.dispatchEvent(new Event('pointerdown'));
    expect(touchCount()).toBe(1);

    window.dispatchEvent(new Event('keydown'));
    window.dispatchEvent(new Event('wheel'));
    expect(touchCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(30_001);
    window.dispatchEvent(new Event('pointerdown'));
    expect(touchCount()).toBe(2);

    wrapper.unmount();
  });

  it('removes its listeners when unmounted', async () => {
    vi.useFakeTimers();
    const { wrapper } = await mountSession({
      idleTimeoutSecs: 1,
      absoluteLifetimeSecs: 100
    });

    wrapper.unmount();
    mockedInvoke.mockClear();

    window.dispatchEvent(new Event('pointerdown'));
    await vi.advanceTimersByTimeAsync(5000);
    await flushPromises();

    expect(mockedInvoke).not.toHaveBeenCalled();
  });

  it('does not arm a competing timer when the policy fetch fails', async () => {
    vi.useFakeTimers();
    const { wrapper, router } = await mountSession({
      idleTimeoutSecs: 1,
      absoluteLifetimeSecs: 2,
      failPolicy: true
    });
    mockedInvoke.mockClear();

    window.dispatchEvent(new Event('pointerdown'));
    await vi.advanceTimersByTimeAsync(5000);
    await flushPromises();

    expect(mockedInvoke).not.toHaveBeenCalled();
    expect(router.currentRoute.value.path).toBe('/all-items');

    wrapper.unmount();
  });

  it('clears renderer state and returns to login when a login is rejected', async () => {
    const router = makeRouter();
    await router.push('/all-items');
    await router.isReady();

    let loginFn: ((id: string, password: string) => Promise<unknown>) | null = null;
    const Probe = defineComponent({
      setup() {
        const { user, login } = useUser();
        user.value = {
          id: 'user-1',
          name: 'Alice',
          color: '#6240BF',
          icon: null
        };
        loginFn = login;
        useSessionTimeout();
        return () => h('div');
      }
    });

    mockedInvoke.mockImplementation(async (command: string) => {
      if (command === 'get_session_policy') {
        return { idleTimeoutSecs: 900, absoluteLifetimeSecs: 28800 };
      }
      if (command === 'login_user') throw { code: 'auth.wrong_password', params: {} };
      if (command === 'logout') return undefined;
      return undefined;
    });

    const wrapper = mount(Probe, { global: { plugins: [router] } });
    await flushPromises();

    const { state } = useAppStore();
    state.activeItem = { id: 'item-1' } as never;

    const result = await loginFn!('user-1', 'wrong-password');
    await flushPromises();

    expect(result).toBeNull();
    expect(useUser().user.value).toBeNull();
    expect(state.activeItem).toBeNull();
    expect(router.currentRoute.value.path).toBe('/auth');

    wrapper.unmount();
  });
});
