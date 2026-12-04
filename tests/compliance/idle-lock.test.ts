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
      throw 'session expired';
    });

    await expect(invoke('get_item_secret')).rejects.toBe('session expired');
    await flushPromises();

    expect(router.currentRoute.value.path).toBe('/auth');
    expect(useUser().user.value).toBeNull();
    expect(state.activeItem).toBeNull();

    wrapper.unmount();
  });
});
