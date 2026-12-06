import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { defineComponent, h, nextTick } from 'vue';
import { mount, flushPromises } from '@vue/test-utils';
import { createRouter, createMemoryHistory, type Router } from 'vue-router';
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { useSecretReveal } from '../../src/composables/useSecretReveal';
import useAppStore from '../../src/stores/appStore';
import Input from '../../src/components/ui/Input.vue';
import AccountDetails from '../../src/components/panel/AccountDetails.vue';
import CardDetails from '../../src/components/panel/CardDetails.vue';
import AccountEdit from '../../src/components/panel/AccountEdit.vue';
import CardEdit from '../../src/components/panel/CardEdit.vue';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const mockedInvoke = vi.mocked(tauriInvoke);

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
      { path: '/vault/:vaultId/:itemId?/:mode?', name: 'vault', component: Blank }
    ]
  });
}

async function mountAt(component: ReturnType<typeof defineComponent>, path: string) {
  const router = makeRouter();
  await router.push(path);
  await router.isReady();
  const wrapper = mount(component, { global: { plugins: [router] } });
  return { wrapper, router };
}

function accountItem() {
  return {
    kind: 'account' as const,
    id: 'item-1',
    vault_id: 'vault-1',
    display_name: 'Example',
    username: 'alice',
    email: 'alice@example.com',
    favourite: false,
    tags: [],
    icon: null,
    color: '#6240BF',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z'
  };
}

function cardItem() {
  return {
    kind: 'card' as const,
    id: 'card-1',
    vault_id: 'vault-1',
    display_name: 'Example Card',
    favourite: false,
    tags: [],
    icon: null,
    color: '#6240BF',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    cardholder_name: 'Alice',
    brand: 'Visa',
    expiry_month: 7,
    expiry_year: 2030,
    card_number_last4: '1111',
    secrets_present: ['card_number', 'security_code', 'pin']
  };
}

const entropy = {
  guesses: 1_000_000,
  guesses_log10: 6,
  crack_times: {},
  score: 3,
  feedback: null,
  sequence: [],
  calc_time: {}
};

function inputForLabel(wrapper: ReturnType<typeof mount>, label: string) {
  const field = wrapper.findAll('.item-field').find((node) => node.find('h2').text() === label);
  if (!field) throw new Error(`field ${label} not found`);
  return field.find('input');
}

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
    const secretFetches = mockedInvoke.mock.calls.filter(([command]) => command === 'get_item_secret');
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

    await wrapper.get('[aria-label="Toggle card number visibility"]').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('4111111111111111');

    await vi.advanceTimersByTimeAsync(10_000);
    await flushPromises();
    expect(wrapper.text()).not.toContain('4111111111111111');

    wrapper.unmount();
  });
});

describe('renderer:never-hold', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    useAppStore().state.activeItem = null;
  });

  it('keeps a revealed secret out of storage, the URL and the active-item record', async () => {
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

    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(router.currentRoute.value.fullPath).not.toContain('revealed-secret');
    expect(JSON.stringify(useAppStore().state.activeItem)).not.toContain('revealed-secret');

    wrapper.unmount();
  });
});

describe('renderer:clipboard-expiry', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    useAppStore().state.activeItem = null;
  });

  it('copies through the core and never fetches a secret into the renderer', async () => {
    mockedInvoke.mockImplementation(async (command: string) => {
      if (command === 'get_vault_by_id') {
        return { id: 'vault-1', name: 'Personal', color: '#6240BF' };
      }
      if (command === 'get_item_password_strength') return entropy;
      if (command === 'get_item_secret') return 'must-not-be-fetched-for-copy';
      if (command === 'copy_item_secret') return undefined;
      return undefined;
    });

    const writeText = vi.fn();
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText }
    });

    useAppStore().state.activeItem = accountItem() as never;
    const { wrapper } = await mountAt(AccountDetails, '/vault/vault-1/item-1');
    await flushPromises();

    await wrapper.get('[aria-label="Copy password"]').trigger('click');
    await flushPromises();

    expect(mockedInvoke).toHaveBeenCalledWith('copy_item_secret', {
      vaultId: 'vault-1',
      itemId: 'item-1',
      fieldKey: 'password'
    });
    expect(
      mockedInvoke.mock.calls.filter(([command]) => command === 'get_item_secret')
    ).toHaveLength(0);
    expect(writeText).not.toHaveBeenCalled();

    wrapper.unmount();
  });
});

describe('editor draft teardown', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    useAppStore().state.activeItem = null;
  });

  it('drops the account password drafts on a route change and unmount', async () => {
    mockedInvoke.mockImplementation(async (command: string) => {
      if (command === 'get_item_secret') return 'editor-secret';
      if (command === 'get_password_strength') return entropy;
      return undefined;
    });

    useAppStore().state.activeItem = accountItem() as never;
    const { wrapper, router } = await mountAt(AccountEdit, '/vault/vault-1/item-1/edit');
    await flushPromises();

    let passwordInput = wrapper
      .findAll('input')
      .find((input) => input.attributes('type') === 'password');
    if (!passwordInput) throw new Error('password input not found');
    expect((passwordInput.element as HTMLInputElement).value).toBe('editor-secret');

    // A query-only route change keeps the component mounted but must drop
    // both drafts (the original and the input).
    await router.push('/vault/vault-1/item-1/edit?refresh=1');
    await flushPromises();

    passwordInput = wrapper
      .findAll('input')
      .find((input) => input.attributes('type') === 'password');
    if (!passwordInput) throw new Error('password input not found after route change');
    expect((passwordInput.element as HTMLInputElement).value).toBe('');
    expect((wrapper.vm as unknown as { passwordOriginal: string | null }).passwordOriginal).toBeNull();

    wrapper.unmount();
  });

  it('drops the account password drafts on unmount', async () => {
    mockedInvoke.mockImplementation(async (command: string) => {
      if (command === 'get_item_secret') return 'editor-secret';
      if (command === 'get_password_strength') return entropy;
      return undefined;
    });

    useAppStore().state.activeItem = accountItem() as never;
    const { wrapper } = await mountAt(AccountEdit, '/vault/vault-1/item-1/edit');
    await flushPromises();

    const vm = wrapper.vm as unknown as {
      passwordInput: string | null;
      passwordOriginal: string | null;
    };
    expect(vm.passwordInput).toBe('editor-secret');
    expect(vm.passwordOriginal).toBe('editor-secret');

    wrapper.unmount();
    expect(vm.passwordInput).toBeNull();
    expect(vm.passwordOriginal).toBeNull();
  });

  it('drops card secret drafts on a route change', async () => {
    mockedInvoke.mockImplementation(async (command: string) => {
      if (command === 'get_item_secret') return '4111111111111111';
      if (command === 'update_item_secret') return undefined;
      return undefined;
    });

    useAppStore().state.activeItem = cardItem() as never;
    const { wrapper, router } = await mountAt(CardEdit, '/vault/vault-1/card-1/edit');
    await flushPromises();

    const cardNumber = inputForLabel(wrapper, 'card number');
    await cardNumber.trigger('focus');
    await flushPromises();
    expect((cardNumber.element as HTMLInputElement).value).toBe('4111111111111111');

    await router.push('/vault/vault-1/card-1/edit?refresh=1');
    await flushPromises();

    expect((cardNumber.element as HTMLInputElement).value).not.toContain('4111111111111111');

    wrapper.unmount();
  });
});
