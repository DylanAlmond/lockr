import { invoke as tauriInvoke } from '@tauri-apps/api/core';

/**
 * The core serializes `VaultError::SessionExpired` as a coded error whose
 * generic message is this phrase; matching is by substring so the code prefix
 * does not matter. Keep it in sync with `src-tauri/src/error.rs`.
 */
export const SESSION_EXPIRED_MESSAGE = 'session expired';

let sessionExpiredHandler: (() => void) | null = null;

/**
 * Register the one renderer action for an expired session. The session
 * composable installs it for the app lifetime; it tears down renderer state
 * and routes to login.
 */
export function setSessionExpiredHandler(handler: (() => void) | null): void {
  sessionExpiredHandler = handler;
}

export function isSessionExpiredError(error: unknown): boolean {
  return String(error).toLowerCase().includes(SESSION_EXPIRED_MESSAGE);
}

/**
 * The app's IPC entry point. It behaves exactly like Tauri's `invoke` except
 * that a session-expired rejection also triggers the registered teardown, so
 * every command path (not just the ones that remember to check) drops secret
 * state and returns to login.
 */
export async function invoke<T>(
  command: string,
  args?: Record<string, unknown>
): Promise<T> {
  try {
    return await tauriInvoke<T>(command, args);
  } catch (error) {
    if (isSessionExpiredError(error)) {
      sessionExpiredHandler?.();
    }
    throw error;
  }
}
