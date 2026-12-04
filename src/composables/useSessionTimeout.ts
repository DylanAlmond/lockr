import { onMounted, onUnmounted, watch } from 'vue';
import { createIdleTimer } from '../util/idleTimer';
import { invoke, setSessionExpiredHandler } from '../util/ipc';
import { useUser } from './useUser';

export interface SessionPolicy {
  idleTimeoutSecs: number;
  absoluteLifetimeSecs: number;
}

/**
 * Fallback only. The core returns the authoritative policy via
 * `get_session_policy`; these values match `src-tauri/src/session.rs` so a
 * failed fetch still locks at the documented deadline.
 */
const FALLBACK_POLICY: SessionPolicy = {
  idleTimeoutSecs: 15 * 60,
  absoluteLifetimeSecs: 8 * 60 * 60
};

/**
 * Bound the renderer half of a session:
 *
 * - the idle timer ends the session after the core's idle timeout with no
 *   user interaction;
 * - the absolute timer is a best-effort mirror of the core's hard cap;
 * - any command rejected with `session expired` routes to login and drops
 *   secret state.
 *
 * Only the core is authoritative. A compromised renderer can keep the idle
 * timer alive, which is why the absolute lifetime exists; see
 * docs/security/auth-policy.md.
 */
export function useSessionTimeout(): void {
  const { user, logout, handleSessionExpired } = useUser();

  let stopIdle: (() => void) | null = null;
  let stopAbsolute: ReturnType<typeof setTimeout> | null = null;

  function clearTimers() {
    stopIdle?.();
    stopIdle = null;
    if (stopAbsolute) {
      clearTimeout(stopAbsolute);
      stopAbsolute = null;
    }
  }

  async function arm() {
    clearTimers();
    if (!user.value) return;

    let policy = FALLBACK_POLICY;
    try {
      policy = await invoke<SessionPolicy>('get_session_policy');
    } catch {
      // Fall back to the documented values; the core still enforces them.
    }

    // The User may have logged out or expired while the policy was fetched.
    if (!user.value) return;

    stopIdle = createIdleTimer({
      timeoutMs: policy.idleTimeoutSecs * 1000,
      onTimeout: () => {
        void logout();
      }
    });

    stopAbsolute = setTimeout(
      () => {
        void handleSessionExpired();
      },
      policy.absoluteLifetimeSecs * 1000
    );
  }

  onMounted(() => {
    setSessionExpiredHandler(() => {
      void handleSessionExpired();
    });
  });

  onUnmounted(() => {
    setSessionExpiredHandler(null);
    clearTimers();
  });

  watch(
    () => user.value?.id ?? null,
    (userId) => {
      if (userId) {
        void arm();
      } else {
        clearTimers();
      }
    },
    { immediate: true }
  );
}
