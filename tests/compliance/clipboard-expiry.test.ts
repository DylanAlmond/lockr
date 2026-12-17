import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import useAppStore from '../../src/stores/appStore';
import AccountDetails from '../../src/components/panel/AccountDetails.vue';
import { accountItem, entropy, mountAt } from './helpers/secret-lifetime';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const mockedInvoke = vi.mocked(tauriInvoke);
const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

describe('renderer:clipboard-expiry', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    useAppStore().state.activeItem = null;
    if (originalClipboard) {
      Object.defineProperty(navigator, 'clipboard', originalClipboard);
    } else {
      Reflect.deleteProperty(navigator, 'clipboard');
    }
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

    await wrapper.get('[aria-label="Copy \u2068password\u2069"]').trigger('click');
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
