import { onMounted, onUnmounted, watch } from 'vue';
import { createIdleTimer } from '../util/idleTimer';
import { invoke, setSessionExpiredHandler } from '../util/ipc';
import { useUser } from './useUser';

export interface SessionPolicy {
  idleTimeoutSecs: number;
  absoluteLifetimeSecs: number;
}

/**
 * Interaction is reported to the core at most this often. Commands refresh
 * the clock themselves; this only covers reading/scrolling between commands,
 * so one call per half minute is enough and avoids an IPC storm.
 */
const ACTIVITY_REPORT_INTERVAL_MS = 30 * 1000;

/**
 * Bound the renderer half of a session:
 *
 * - the idle timer ends the session after the core's idle timeout with no
 *   user interaction, and reports interaction to the core so its idle clock
 *   follows a user who is reading rather than issuing commands;
 * - the absolute timer is a best-effort mirror of the core's hard cap;
 * - any command rejected with `session expired` routes to login and drops
 *   secret state.
 *
 * Only the core is authoritative: its background monitor expires the session
 * even if the renderer does nothing. The renderer has no fallback copy of the
 * policy; if `get_session_policy` fails it does not arm a competing timer.
 * A compromised renderer can keep the idle timer alive or call
 * `touch_session`, which is why the absolute lifetime exists; see
 * docs/security/auth-policy.md.
 */
export function useSessionTimeout(): void {
  const { user, logout, handleSessionExpired } = useUser();

  let stopIdle: (() => void) | null = null;
  let stopAbsolute: ReturnType<typeof setTimeout> | null = null;
  let lastActivityReport = 0;

  function clearTimers() {
    stopIdle?.();
    stopIdle = null;
    if (stopAbsolute) {
      clearTimeout(stopAbsolute);
      stopAbsolute = null;
    }
  }

  function reportActivity() {
    const now = Date.now();
    if (now - lastActivityReport < ACTIVITY_REPORT_INTERVAL_MS) return;
    lastActivityReport = now;
    void invoke('touch_session').catch(() => {
      // A handled rejection already routes through the session-expired path.
    });
  }

  async function arm() {
    clearTimers();
    if (!user.value) return;

    let policy: SessionPolicy;
    try {
      policy = await invoke<SessionPolicy>('get_session_policy');
    } catch {
      // No fallback: the core monitor still enforces both deadlines, and a
      // second hard-coded copy would be a claim the renderer cannot keep.
      return;
    }

    // The User may have logged out or expired while the policy was fetched.
    if (!user.value) return;

    lastActivityReport = 0;
    stopIdle = createIdleTimer({
      timeoutMs: policy.idleTimeoutSecs * 1000,
      onTimeout: () => {
        void logout();
      },
      onActivity: reportActivity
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
