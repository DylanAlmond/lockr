import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import useAppStore from '../../src/stores/appStore';
import AccountDetails from '../../src/components/panel/AccountDetails.vue';
import { accountItem, entropy, mountAt } from './helpers/secret-lifetime';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const mockedInvoke = vi.mocked(tauriInvoke);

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
