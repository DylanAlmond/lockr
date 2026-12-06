import { onUnmounted, ref, type Ref } from 'vue';

/**
 * R-S2: a revealed secret re-masks after ten seconds or as soon as the window
 * loses focus / the document becomes hidden, whichever comes first.
 */
export const SECRET_REVEAL_TIMEOUT_MS = 10_000;

type HideAll = () => void;

/**
 * One listener set for the whole app, not one per component. The set only
 * holds hide callbacks (never secret values); the listeners exist only while
 * at least one secret is revealed, so an idle app holds none.
 */
const activeHides = new Set<HideAll>();
let listenersInstalled = false;

function hideEveryReveal() {
  // Copy first: a hide callback unregisters itself while we iterate.
  for (const hide of [...activeHides]) hide();
}

function handleWindowBlur() {
  hideEveryReveal();
}

function handleVisibilityChange() {
  if (document.visibilityState === 'hidden') hideEveryReveal();
}

function installGlobalListeners() {
  if (listenersInstalled) return;
  window.addEventListener('blur', handleWindowBlur);
  document.addEventListener('visibilitychange', handleVisibilityChange);
  listenersInstalled = true;
}

function removeGlobalListeners() {
  if (!listenersInstalled) return;
  window.removeEventListener('blur', handleWindowBlur);
  document.removeEventListener('visibilitychange', handleVisibilityChange);
  listenersInstalled = false;
}

function register(hide: HideAll) {
  activeHides.add(hide);
  installGlobalListeners();
}

function unregister(hide: HideAll) {
  activeHides.delete(hide);
  if (activeHides.size === 0) removeGlobalListeners();
}

export interface SecretRevealOptions {
  /**
   * Fetch a fresh value on every reveal. Returning null means "no value", so
   * the field stays masked / shows its empty state.
   */
  load?: () => string | null | Promise<string | null>;
}

export interface SecretReveal {
  /** The revealed value; dropped (null) whenever the reveal hides. */
  value: Ref<string | null>;
  /** Whether the value is currently displayed. */
  visible: Ref<boolean>;
  show: () => Promise<void>;
  hide: () => void;
  toggle: () => Promise<void>;
}

/**
 * The single reveal primitive used by both detail views and the password
 * toggle. Hiding drops the value reference (R-S2/R-S7: this bounds
 * reachability, it does not claim to zeroize a JavaScript string), so the
 * next reveal fetches afresh instead of reusing an old copy.
 */
export function useSecretReveal(options: SecretRevealOptions = {}): SecretReveal {
  const value = ref<string | null>(null);
  const visible = ref(false);

  let timer: ReturnType<typeof setTimeout> | null = null;
  let sequence = 0;

  function clearTimer() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function hide() {
    // Invalidate an in-flight load: a hide (or unmount) must win.
    sequence += 1;
    visible.value = false;
    value.value = null;
    clearTimer();
    unregister(hide);
  }

  async function show() {
    if (visible.value) return;

    const request = ++sequence;
    // Register before the fetch resolves so a blur/visibility event during the
    // load still hides (and invalidates) this reveal immediately. Without
    // this, a quick alt-tab could display the secret once the fetch returned.
    register(hide);

    let loaded: string | null = null;
    try {
      loaded = options.load ? await options.load() : null;
    } catch {
      // A failed fetch leaves the field masked rather than pretending it is
      // empty; the caller's display falls back to its structural mask.
      loaded = null;
    }

    // Hidden or unmounted while the fetch was in flight.
    if (request !== sequence) return;

    value.value = loaded;
    if (loaded === null) {
      visible.value = false;
      unregister(hide);
      return;
    }

    visible.value = true;
    clearTimer();
    timer = setTimeout(() => {
      if (request === sequence) hide();
    }, SECRET_REVEAL_TIMEOUT_MS);
  }

  async function toggle() {
    if (visible.value) {
      hide();
    } else {
      await show();
    }
  }

  onUnmounted(hide);

  return { value, visible, show, hide, toggle };
}
