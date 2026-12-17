import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { parseAppError } from '../types/errors';

let sessionExpiredHandler: (() => void) | null = null;

/**
 * Register the one renderer action for an expired session. The session
 * composable installs it for the app lifetime; it tears down renderer state
 * and routes to login.
 */
export function setSessionExpiredHandler(handler: (() => void) | null): void {
  sessionExpiredHandler = handler;
}

/** Session expiry is a stable structured code, never parsed prose. */
export function isSessionExpiredError(error: unknown): boolean {
  return parseAppError(error).code === 'session.expired';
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
