/**
 * The only path from a backend icon string to an <img :src> (F-09).
 *
 * Enforces the scheme/prefix, base64 decodability and safe app-relative path
 * shape. The Rust validator in `src-tauri/src/icon.rs` is authoritative and
 * additionally checks the decoded image signature; this guard is the renderer
 * half of the boundary, not a byte-for-byte mirror.
 */

const DATA_URL = /^data:image\/(png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;
const PATH_SEGMENT = /^[A-Za-z0-9._-]+$/;
const MAX_ICON_LENGTH = 512 * 1024;
const MAX_APP_RELATIVE_PATH_LENGTH = 1024;

function isDecodableBase64(payload: string): boolean {
  try {
    atob(payload);
    return true;
  } catch {
    return false;
  }
}

function isSafeAppRelativePath(value: string): boolean {
  if (value.length > MAX_APP_RELATIVE_PATH_LENGTH || !value.startsWith('/')) {
    return false;
  }

  const rest = value.slice(1);
  if (!rest) return false;

  return rest.split('/').every(
    (segment) =>
      segment.length > 0 &&
      segment !== '.' &&
      segment !== '..' &&
      PATH_SEGMENT.test(segment)
  );
}

/**
 * Return the value only when it is a safe icon URL; otherwise `null`.
 *
 * Call sites evaluate this in both `v-if` and `:src`. The 512 KiB cap bounds
 * the repeated decode; a wrapper component was not introduced to keep the
 * diff contained.
 */
export function safeIconUrl(value: string | null | undefined): string | null {
  if (!value || value.length > MAX_ICON_LENGTH) return null;

  const dataUrl = DATA_URL.exec(value);
  if (dataUrl) {
    return isDecodableBase64(dataUrl[2]) ? value : null;
  }

  return isSafeAppRelativePath(value) ? value : null;
}
