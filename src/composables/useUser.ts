import { ref } from 'vue';
import type { LoginThrottleStatus, MasterPasswordEvaluation, User, Vault } from '../types';
import type { ApiError } from '../types/errors';
import { useRouter } from 'vue-router';
import { invoke } from '../util/ipc';
import { clearSensitiveState } from '../stores/appStore';
import { useErrorStore } from '../stores/errorStore';

const user = ref<User | null>(null);
const isLoading = ref(false);
const error = useErrorStore().current;

export function useUser() {
  const router = useRouter();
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

  async function getUsers(): Promise<User[] | null> {
    const started = beginOperation();
    try {
      const users = await invoke<User[]>('get_users');
      finishOperation(started);
      return users;
    } catch (e) {
      store.set(e);
      return null;
    }
  }

  async function register(name: string, masterPassword: string): Promise<Vault[] | null> {
    isLoading.value = true;
    const started = beginOperation();

    try {
      const vaults = await invoke<Vault[]>('register_user', { name, masterPassword });
      // Backend handles the login, but we still need to grab the user profile data (name, color)
      await fetchUser();

      finishOperation(started);
      return vaults;
    } catch (e) {
      store.set(e);
      return null;
    } finally {
      isLoading.value = false;
    }
  }

  /**
   * Advisory pre-submit meter for the registration screen. The core's
   * `register_user` re-evaluates the same policy and is authoritative.
   */
  async function checkMasterPassword(
    name: string,
    password: string
  ): Promise<MasterPasswordEvaluation | null> {
    try {
      return await invoke<MasterPasswordEvaluation>('check_master_password', { name, password });
    } catch (e) {
      // The meter is advisory; a transient failure must not block the form.
      store.set(e);
      return null;
    }
  }

  /**
   * The installation-wide login lockout state. Pre-auth and non-secret: it
   * lets the screen disable submit and show the retry window before an
   * attempt that the core would reject anyway.
   */
  async function getLoginThrottle(): Promise<LoginThrottleStatus | null> {
    try {
      return await invoke<LoginThrottleStatus>('get_login_throttle');
    } catch (e) {
      store.set(e);
      return null;
    }
  }

  async function login(id: string, masterPassword: string): Promise<Vault[] | null> {
    isLoading.value = true;
    const started = beginOperation();

    try {
      const vaults = await invoke<Vault[]>('login_user', { id, masterPassword });

      await fetchUser();

      finishOperation(started);
      return vaults;
    } catch (e) {
      store.set(e);
      // The core ended any prior session before checking these credentials.
      // Do not leave the renderer pointing at a session that no longer exists.
      user.value = null;
      clearSensitiveState();
      // A login rejected from a protected view returns to the picker. When the
      // login screen is already showing (including a back navigation during a
      // late failure), stay there so the user's navigation is not undone.
      if (router.currentRoute.value.path !== '/auth') {
        await router.replace({ path: '/auth', query: { user: id } });
      }
      return null;
    } finally {
      isLoading.value = false;
    }
  }

  async function logout(): Promise<boolean> {
    let ok = true;
    const started = beginOperation();
    try {
      await invoke('logout');
    } catch (e) {
      store.set(e);
      ok = false;
    }

    if (ok) {
      finishOperation(started);
    }

    // Clear renderer state even if the backend was already torn down.
    user.value = null;
    clearSensitiveState();
    await router.replace('/auth');
    return ok;
  }

  /**
   * Session-expiry teardown. The core has already locked the vaults and
   * zeroized the credentials, so the backend logout is best-effort; the
   * renderer must still drop secret state and return to login.
   */
  async function handleSessionExpired(): Promise<void> {
    user.value = null;
    clearSensitiveState();
    store.clear();

    try {
      await invoke('logout');
    } catch (e) {
      // The core already ended the session; surface only via the error store.
      store.set(e);
    }

    await router.replace('/auth');
  }

  async function fetchUser(): Promise<User | null> {
    const started = beginOperation();
    try {
      const currentUser = await invoke<User>('get_user');
      user.value = currentUser;
      finishOperation(started);
      return currentUser;
    } catch (e) {
      store.set(e);
      return null;
    }
  }

  async function updateProfile(data: {
    name?: string | null;
    color?: string | null;
    icon?: string | null;
  }): Promise<boolean> {
    isLoading.value = true;
    const started = beginOperation();

    try {
      await invoke('update_profile', {
        name: data.name ?? undefined,
        color: data.color ?? undefined,
        icon: data.icon ?? undefined
      });

      // Optimistic local update
      if (user.value) {
        if (data.name) user.value.name = data.name;
        if (data.color) user.value.color = data.color;
        if (data.icon) user.value.icon = data.icon;
      }

      finishOperation(started);
      return true;
    } catch (e) {
      store.set(e);
      return false;
    } finally {
      isLoading.value = false;
    }
  }

  async function deleteUser(): Promise<Boolean> {
    const started = beginOperation();
    try {
      await invoke<User>('delete_user');
      finishOperation(started);
      user.value = null;
      clearSensitiveState();
      router.replace('/auth');
      return true;
    } catch (e) {
      store.set(e);
      return false;
    }
  }

  return {
    user,
    isLoading,
    error,
    getUsers,
    register,
    checkMasterPassword,
    getLoginThrottle,
    login,
    logout,
    handleSessionExpired,
    fetchUser,
    updateProfile,
    deleteUser
  };
}
