/** First Strong Isolate (U+2068). */
export const BIDI_ISOLATE_START = '\u2068';
/** Pop Directional Isolate (U+2069). */
export const BIDI_ISOLATE_END = '\u2069';

/**
 * Wrap a value interpolated into a translated sentence so its direction and
 * internal character order cannot leak into the surrounding text.
 */
export function isolate(value: string): string {
  return `${BIDI_ISOLATE_START}${value}${BIDI_ISOLATE_END}`;
}
