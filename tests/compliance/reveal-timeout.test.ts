import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { defineComponent, h, nextTick } from 'vue';
import { mount, flushPromises } from '@vue/test-utils';
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { useSecretReveal } from '../../src/composables/useSecretReveal';
import useAppStore from '../../src/stores/appStore';
import Input from '../../src/components/ui/Input.vue';
import AccountDetails from '../../src/components/panel/AccountDetails.vue';
import CardDetails from '../../src/components/panel/CardDetails.vue';
import { accountItem, cardItem, entropy, mountAt } from './helpers/secret-lifetime';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const mockedInvoke = vi.mocked(tauriInvoke);

describe('renderer:reveal-timeout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    useAppStore().state.activeItem = null;
  });

  it('re-masks after ten seconds and refetches on the next reveal', async () => {
    const loader = vi.fn(async () => 'revealed-secret');
    let api: ReturnType<typeof useSecretReveal> | null = null;

    const Probe = defineComponent({
      setup() {
        api = useSecretReveal({ load: loader });
        return () => h('p', api!.visible.value ? api!.value.value : 'masked');
      }
    });

    const wrapper = mount(Probe);
    await api!.show();
    await nextTick();

    expect(wrapper.text()).toBe('revealed-secret');
    expect(loader).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(10_000);
    await nextTick();

    expect(api!.visible.value).toBe(false);
    expect(api!.value.value).toBeNull();
    expect(wrapper.text()).toBe('masked');

    await api!.show();
    await nextTick();
    expect(loader).toHaveBeenCalledTimes(2);

    wrapper.unmount();
  });

  it('re-masks immediately on window blur', async () => {
    const loader = vi.fn(async () => 'revealed-secret');
    let api: ReturnType<typeof useSecretReveal> | null = null;

    const Probe = defineComponent({
      setup() {
        api = useSecretReveal({ load: loader });
        return () => h('p', api!.visible.value ? api!.value.value : 'masked');
      }
    });

    const wrapper = mount(Probe);
    await api!.show();
    await nextTick();
    expect(wrapper.text()).toBe('revealed-secret');

    window.dispatchEvent(new Event('blur'));
    await nextTick();

    expect(api!.visible.value).toBe(false);
    expect(api!.value.value).toBeNull();
    expect(wrapper.text()).toBe('masked');

    wrapper.unmount();
  });

  it('re-masks when the window blurs while the reveal is still loading', async () => {
    let resolveLoad: ((value: string | null) => void) | null = null;
    let api: ReturnType<typeof useSecretReveal> | null = null;

    const Probe = defineComponent({
      setup() {
        api = useSecretReveal({
          load: () =>
            new Promise<string | null>((resolve) => {
              resolveLoad = resolve;
            })
        });
        return () => h('p', api!.visible.value ? api!.value.value : 'masked');
      }
    });

    const wrapper = mount(Probe);
    const pending = api!.show();
    window.dispatchEvent(new Event('blur'));

    resolveLoad?.('late-secret');
    await pending;
    await nextTick();

    expect(api!.visible.value).toBe(false);
    expect(api!.value.value).toBeNull();
    expect(wrapper.text()).toBe('masked');

    wrapper.unmount();
  });

  it('re-masks immediately when the document becomes hidden', async () => {
    let api: ReturnType<typeof useSecretReveal> | null = null;

    const Probe = defineComponent({
      setup() {
        api = useSecretReveal({ load: async () => 'revealed-secret' });
        return () => h('p', api!.visible.value ? api!.value.value : 'masked');
      }
    });

    const wrapper = mount(Probe);
    await api!.show();
    await nextTick();
    expect(wrapper.text()).toBe('revealed-secret');

    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await nextTick();

    expect(api!.visible.value).toBe(false);
    expect(api!.value.value).toBeNull();

    visibility.mockRestore();
    wrapper.unmount();
  });

  it('removes the app-shell listeners when the last reveal is gone', async () => {
    const removeBlur = vi.spyOn(window, 'removeEventListener');
    const removeVisibility = vi.spyOn(document, 'removeEventListener');

    const Probe = defineComponent({
      setup() {
        const reveal = useSecretReveal({ load: async () => 'revealed-secret' });
        void reveal.show();
        return () => h('p', reveal.visible.value ? reveal.value.value : 'masked');
      }
    });

    const wrapper = mount(Probe);
    await flushPromises();

    wrapper.unmount();

    expect(removeBlur).toHaveBeenCalledWith('blur', expect.any(Function));
    expect(removeVisibility).toHaveBeenCalledWith('visibilitychange', expect.any(Function));

    removeBlur.mockRestore();
    removeVisibility.mockRestore();
  });

  it('bounds the Input password toggle with the same primitive', async () => {
    const wrapper = mount(Input, {
      props: { type: 'password', modelValue: 'typed-secret' }
    });
    const input = wrapper.get('input');
    expect(input.attributes('type')).toBe('password');

    await wrapper.get('button').trigger('click');
    expect(input.attributes('type')).toBe('text');

    await vi.advanceTimersByTimeAsync(10_000);
    await nextTick();
    expect(input.attributes('type')).toBe('password');

    await wrapper.get('button').trigger('click');
    expect(input.attributes('type')).toBe('text');
    window.dispatchEvent(new Event('blur'));
    await nextTick();
    expect(input.attributes('type')).toBe('password');

    wrapper.unmount();
  });

  it('masks a revealed password in AccountDetails after ten seconds', async () => {
    mockedInvoke.mockImplementation(async (command: string) => {
      if (command === 'get_vault_by_id') {
        return { id: 'vault-1', name: 'Personal', color: '#6240BF' };
      }
      if (command === 'get_item_password_strength') return entropy;
      if (command === 'get_item_secret') return 'revealed-secret';
      if (command === 'copy_item_secret') return undefined;
      return undefined;
    });

    useAppStore().state.activeItem = accountItem() as never;
    const { wrapper, router } = await mountAt(AccountDetails, '/vault/vault-1/item-1');
    await flushPromises();

    await wrapper.get('[aria-label="View Password"]').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('revealed-secret');

    await vi.advanceTimersByTimeAsync(10_000);
    await flushPromises();
    expect(wrapper.text()).not.toContain('revealed-secret');

    await wrapper.get('[aria-label="View Password"]').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('revealed-secret');
    const secretFetches = mockedInvoke.mock.calls.filter(
      ([command]) => command === 'get_item_secret'
    );
    expect(secretFetches).toHaveLength(2);

    wrapper.unmount();
    expect(router.currentRoute.value.fullPath).not.toContain('revealed-secret');
  });

  it('masks a revealed card secret after ten seconds', async () => {
    mockedInvoke.mockImplementation(async (command: string) => {
      if (command === 'get_vault_by_id') {
        return { id: 'vault-1', name: 'Personal', color: '#6240BF' };
      }
      if (command === 'get_item_secret') return '4111111111111111';
      if (command === 'copy_item_secret') return undefined;
      return undefined;
    });

    useAppStore().state.activeItem = cardItem() as never;
    const { wrapper } = await mountAt(CardDetails, '/vault/vault-1/card-1');
    await flushPromises();

    await wrapper.get('[aria-label="Toggle \u2068card number\u2069 visibility"]').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('4111111111111111');

    await vi.advanceTimersByTimeAsync(10_000);
    await flushPromises();
    expect(wrapper.text()).not.toContain('4111111111111111');

    wrapper.unmount();
  });
});
