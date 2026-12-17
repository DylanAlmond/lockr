import { ref } from 'vue';
import {
  Entropy,
  ItemFilter,
  NewItemData,
  SafeItem,
  SecretInput,
  Vault
} from '../types';
import { parseAppError, type ApiError } from '../types/errors';
import { invoke } from '../util/ipc';
import { useErrorStore } from '../stores/errorStore';

const isLoading = ref(false);
const error = useErrorStore().current;

export interface CreateItemProps {
  vaultId: string;
  displayName?: string | null;
  icon?: string | null;
  /** Kind wire payload: internally tagged like the backend's NewItemData */
  data: NewItemData;
  /** Initial secret fields (accounts carry 'password', cards their keys); validated backend-side */
  secrets?: SecretInput[];
}

export interface UpdateItemProps {
  displayName?: string | null;
  icon?: string | null;
  favourite?: boolean | null;
  tags?: string[] | null;
  color?: string | null;
  data?: NewItemData;
}


export function useVault() {
  const store = useErrorStore();

  function beginOperation(): ApiError | null {
    store.clear();
    return store.current.value;
  }

  function finishOperation(startedWith: ApiError | null): void {
    // Do not clear an error set by a concurrent operation while this one ran.
    if (store.current.value === startedWith) {
      store.clear();
    }
  }

  async function listVaultIds(): Promise<string[]> {
    const started = beginOperation();
    try {
      const ids = await invoke<string[]>('list_vault_ids');
      finishOperation(started);
      return ids;
    } catch (e) {
      store.set(e);
      return [];
    }
  }

  async function getUnlockedVaults(): Promise<Vault[]> {
    const started = beginOperation();
    try {
      const vaults = await invoke<Vault[]>('get_unlocked_vaults');
      finishOperation(started);
      return vaults;
    } catch (e) {
      store.set(e);
      return [];
    }
  }

  async function getVaultById(vaultId: string): Promise<Vault | null> {
    const started = beginOperation();
    try {
      const vault = await invoke<Vault>('get_vault_by_id', { vaultId });
      finishOperation(started);
      return vault;
    } catch (e) {
      store.set(e);
      return null;
    }
  }

  async function createVault(data: Partial<Omit<Vault, 'id'>>): Promise<Vault | null> {
    isLoading.value = true;
    const started = beginOperation();

    try {
      const vault = await invoke<Vault>('create_vault', { name: data.name, color: data.color });
      finishOperation(started);
      return vault;
    } catch (e) {
      store.set(e);
      return null;
    } finally {
      isLoading.value = false;
    }
  }

  async function updateVault(vaultId: string, data: Partial<Omit<Vault, 'id'>>): Promise<boolean> {
    const started = beginOperation();
    try {
      await invoke('update_vault', {
        vaultId,
        name: data.name ?? undefined,
        color: data.color ?? undefined
      });
      finishOperation(started);
      return true;
    } catch (e) {
      store.set(e);
      return false;
    }
  }

  async function deleteVault(vaultId: string, masterPassword: string): Promise<boolean> {
    const started = beginOperation();
    try {
      await invoke('delete_vault', { vaultId, masterPassword });
      finishOperation(started);
      return true;
    } catch (e) {
      store.set(e);
      return false;
    }
  }

  /**
   * Lock one vault (`vaultId`) or every vault (`null`). Locking does not end
   * the session; logout and expiry lock every vault and run the full teardown
   * so the cached credentials do not survive.
   */
  async function lockVault(vaultId: string | null): Promise<boolean> {
    const started = beginOperation();
    try {
      await invoke('lock_vault', { vaultId });
      finishOperation(started);
      return true;
    } catch (e) {
      store.set(e);
      return false;
    }
  }

  // ============ Items (generic surface, all kinds) ============

  async function getItembyId(itemId: string): Promise<SafeItem | null> {
    const started = beginOperation();
    try {
      const item = await invoke<SafeItem>('get_item_by_id', { itemId });
      finishOperation(started);
      return item;
    } catch (e) {
      store.set(e);
      return null;
    }
  }

  async function getAllItems(filter?: ItemFilter): Promise<SafeItem[]> {
    const started = beginOperation();
    try {
      const items = await invoke<SafeItem[]>('get_all_items', { filter: filter || {} });
      finishOperation(started);
      return items;
    } catch (e) {
      store.set(e);
      return [];
    }
  }

  async function addItem(props: CreateItemProps): Promise<SafeItem | null> {
    const started = beginOperation();
    try {
      const item = await invoke<SafeItem>('add_item', {
        vaultId: props.vaultId,
        displayName: props.displayName || null,
        icon: props.icon || null,
        data: props.data,
        secrets: props.secrets ?? null
      });
      finishOperation(started);
      return item;
    } catch (e) {
      store.set(e);
      return null;
    }
  }

  // ============ Per-field secrets ============

  async function getItemSecret(
    vaultId: string,
    itemId: string,
    fieldKey: string
  ): Promise<string | null> {
    const started = beginOperation();
    try {
      const secret = await invoke<string>('get_item_secret', { vaultId, itemId, fieldKey });
      finishOperation(started);
      return secret;
    } catch (e) {
      const parsed = parseAppError(e);
      store.set(parsed);
      // Errors propagate: null must mean 'no value exists' only, so
      // callers can never mistake a failed fetch for an empty secret
      throw parsed;
    }
  }

  /**
   * Copy a secret through the core. The value never becomes a JavaScript
   * string: Rust reads it, writes the OS clipboard, and returns success only.
   */
  async function copyItemSecret(
    vaultId: string,
    itemId: string,
    fieldKey: string
  ): Promise<boolean> {
    const started = beginOperation();
    try {
      await invoke('copy_item_secret', { vaultId, itemId, fieldKey });
      finishOperation(started);
      return true;
    } catch (e) {
      store.set(e);
      return false;
    }
  }

  async function updateItemSecret(
    vaultId: string,
    itemId: string,
    fieldKey: string,
    value: string | null
  ): Promise<boolean> {
    const started = beginOperation();
    try {
      await invoke('update_item_secret', { vaultId, itemId, fieldKey, value });
      finishOperation(started);
      return true;
    } catch (e) {
      store.set(e);
      return false;
    }
  }

  async function updateItem(
    vaultId: string,
    itemId: string,
    data: UpdateItemProps
  ): Promise<SafeItem | null> {
    const started = beginOperation();
    try {
      const item = await invoke<SafeItem>('update_item', {
        vaultId,
        itemId,
        displayName: data.displayName ?? undefined,
        icon: data.icon ?? undefined,
        favourite: data.favourite ?? undefined,
        tags: data.tags ?? undefined,
        color: data.color ?? undefined,
        data: data.data ?? undefined
      });
      finishOperation(started);
      return item;
    } catch (e) {
      store.set(e);
      return null;
    }
  }

  async function deleteItem(vaultId: string, itemId: string): Promise<boolean> {
    const started = beginOperation();
    try {
      await invoke('delete_item', { vaultId, itemId });
      finishOperation(started);
      return true;
    } catch (e) {
      store.set(e);
      return false;
    }
  }

  async function moveItem(
    vaultId: string,
    itemId: string,
    targetVaultId: string
  ): Promise<SafeItem | null> {
    const started = beginOperation();
    try {
      const item = await invoke<SafeItem>('move_item', { vaultId, itemId, targetVaultId });
      finishOperation(started);
      return item;
    } catch (e) {
      store.set(e);
      return null;
    }
  }

  /**
   * Password strength for the item's `password` field. Both a passwordless
   * item and any lookup failure surface as null 'no strength' here — the
   * same soft handling the strength display had before the rename.
   */
  async function getItemPasswordStrength(vaultId: string, itemId: string): Promise<Entropy | null> {
    const started = beginOperation();
    try {
      const strength = await invoke<Entropy>('get_item_password_strength', { vaultId, itemId });
      finishOperation(started);
      return strength;
    } catch (e) {
      store.set(e);
      return null;
    }
  }

  async function getPasswordStrength(password: string): Promise<Entropy | null> {
    const started = beginOperation();
    try {
      const strength = await invoke<Entropy>('get_password_strength', { password });
      finishOperation(started);
      return strength;
    } catch (e) {
      store.set(e);
      return null;
    }
  }

  async function flushVault(vaultId: string): Promise<boolean> {
    const started = beginOperation();
    try {
      await invoke<boolean>('flush_vault', { vaultId });
      finishOperation(started);
      return true;
    } catch (e) {
      store.set(e);
      return false;
    }
  }

  async function flushAll(): Promise<boolean> {
    const started = beginOperation();
    try {
      await invoke<boolean>('flush_all');
      finishOperation(started);
      return true;
    } catch (e) {
      store.set(e);
      return false;
    }
  }

  async function setAutosave(enabled: boolean): Promise<boolean> {
    const started = beginOperation();
    try {
      await invoke<boolean>('set_autosave', { enabled });
      finishOperation(started);
      return true;
    } catch (e) {
      store.set(e);
      return false;
    }
  }

  async function isVaultDirty(vaultId: string): Promise<boolean> {
    const started = beginOperation();
    try {
      const dirty = await invoke<boolean>('is_vault_dirty', { vaultId });
      finishOperation(started);
      return dirty;
    } catch (e) {
      store.set(e);
      return false;
    }
  }

  return {
    isLoading,
    error,

    // Vault Meta
    listVaultIds,
    getUnlockedVaults,
    getVaultById,

    // Vault Mutations
    createVault,
    updateVault,
    deleteVault,
    lockVault,

    // Items (the generic surface, all kinds)
    getItembyId,
    getAllItems,
    addItem,
    updateItem,
    deleteItem,
    moveItem,

    // Per-field secrets
    getItemSecret,
    copyItemSecret,
    updateItemSecret,
    getItemPasswordStrength,

    // Util
    getPasswordStrength,
    flushVault,
    flushAll,
    setAutosave,
    isVaultDirty
  };
}
