/**
 * Inactivity timer shared by the session lock.
 *
 * This is an unattended-machine control, not a security boundary: a
 * compromised renderer controls these events and can keep them firing. The
 * core's absolute lifetime is the hard cap; see docs/security/auth-policy.md.
 */
export const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

export interface IdleTimerOptions {
  /** Idle deadline in milliseconds. */
  timeoutMs: number;
  /** Called once when no activity has occurred for `timeoutMs`. */
  onTimeout: () => void;
  /** Window/document to listen on; defaults to `window`. */
  target?: EventTarget;
}

/**
 * Start an inactivity timer and return a function that stops it.
 *
 * Every activity event restarts the deadline, so a user working continuously
 * is not locked out; stopping the timer removes the listeners and the pending
 * timeout (used when the session ends for another reason).
 */
export function createIdleTimer({
  timeoutMs,
  onTimeout,
  target = window
}: IdleTimerOptions): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;

  const reset = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(onTimeout, timeoutMs);
  };

  for (const event of ACTIVITY_EVENTS) {
    target.addEventListener(event, reset, { passive: true });
  }
  reset();

  return () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    for (const event of ACTIVITY_EVENTS) {
      target.removeEventListener(event, reset);
    }
  };
}
