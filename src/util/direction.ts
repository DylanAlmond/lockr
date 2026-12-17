export type Direction = 'ltr' | 'rtl';

/**
 * Resolve the text direction of a specific element, falling back to the
 * document root's `dir`. jsdom does not inherit computed `direction` from an
 * ancestor `[dir]`, so the nearest configured ancestor is checked before the
 * root fallback.
 */
export function resolveDirection(element?: Element | null): Direction {
  if (element) {
    try {
      const computed = window.getComputedStyle(element).direction;
      if (computed === 'rtl' || computed === 'ltr') return computed;
    } catch {
      // Fall through to attribute and root inspection.
    }
    const configured = element.closest?.('[dir]')?.getAttribute('dir');
    if (configured === 'rtl' || configured === 'ltr') return configured;
  }
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    if (root?.dir === 'rtl') return 'rtl';
    if (root?.dir === 'ltr') return 'ltr';
  }
  return 'ltr';
}
