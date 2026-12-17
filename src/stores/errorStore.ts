import { ref } from 'vue';
import type { ApiError } from '../types/errors';
import { parseAppError } from '../types/errors';

/** The single app-level error currently shown by the banner. */
const current = ref<ApiError | null>(null);

/**
 * Central error store. Every vault/user catch sets it; successful operations
 * and banner dismissal clear it.
 */
export function useErrorStore() {
  function set(error: unknown): ApiError {
    const parsed = parseAppError(error);
    current.value = parsed;
    return parsed;
  }

  function clear(): void {
    current.value = null;
  }

  return {
    current,
    set,
    clear
  };
}
