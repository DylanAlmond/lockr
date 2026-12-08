import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import useAppStore from '../../src/stores/appStore';
import AccountEdit from '../../src/components/panel/AccountEdit.vue';
import CardEdit from '../../src/components/panel/CardEdit.vue';
import { accountItem, cardItem, entropy, inputForLabel, mountAt } from './helpers/secret-lifetime';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const mockedInvoke = vi.mocked(tauriInvoke);

describe('renderer:editor-draft-teardown', () => {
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
