import { ref } from 'vue';
import type { LoginThrottleStatus, MasterPasswordEvaluation, User, Vault } from '../types';
import { useRouter } from 'vue-router';
import { invoke } from '../util/ipc';
import { clearSensitiveState } from '../stores/appStore';

const user = ref<User | null>(null);
const isLoading = ref(false);
const error = ref<string | null>(null);

export function useUser() {
  const router = useRouter();

  async function getUsers(): Promise<User[] | null> {
    try {
      const users = await invoke<User[]>('get_users');
      return users;
    } catch (e) {
      error.value = String(e);
      return null;
    }
  }

  async function register(name: string, masterPassword: string): Promise<Vault[] | null> {
    isLoading.value = true;
    error.value = null;

    try {
      const vaults = await invoke<Vault[]>('register_user', { name, masterPassword });
      // Backend handles the login, but we still need to grab the user profile data (name, color)
      await fetchUser();

      return vaults;
    } catch (e) {
      error.value = String(e);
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
    } catch {
      // The meter is advisory; a transient failure must not block the form.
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
    } catch {
      return null;
    }
  }

  async function login(id: string, masterPassword: string): Promise<Vault[] | null> {
    isLoading.value = true;
    error.value = null;

    try {
      const vaults = await invoke<Vault[]>('login_user', { id, masterPassword });

      await fetchUser();

      return vaults;
    } catch (e) {
      error.value = String(e);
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
    try {
      await invoke('logout');
    } catch (e) {
      error.value = String(e);
      ok = false;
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
    error.value = null;

    try {
      await invoke('logout');
    } catch {
      // The core already ended the session; nothing to recover.
    }

    await router.replace('/auth');
  }

  async function fetchUser(): Promise<User | null> {
    try {
      user.value = await invoke<User>('get_user');
      return user.value;
    } catch (e) {
      error.value = String(e);
      return null;
    }
  }

  async function updateProfile(data: {
    name?: string | null;
    color?: string | null;
    icon?: string | null;
  }): Promise<boolean> {
    isLoading.value = true;
    error.value = null;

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

      return true;
    } catch (e) {
      error.value = String(e);
      return false;
    } finally {
      isLoading.value = false;
    }
  }

  async function deleteUser(): Promise<Boolean> {
    try {
      await invoke<User>('delete_user');
      user.value = null;
      clearSensitiveState();
      router.replace('/auth');
      return true;
    } catch (e) {
      error.value = String(e);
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
