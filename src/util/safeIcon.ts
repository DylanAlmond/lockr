/**
 * The only path from a backend icon string to an <img :src> (F-09).
 *
 * Mirrors the Rust validator in `src-tauri/src/icon.rs`: a decodable
 * PNG/WebP data URL, or an app-root-relative path. Everything else becomes
 * `null`, so a tampered vault or profile cannot turn an icon into a network
 * fetch.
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
 */
export function safeIconUrl(value: string | null | undefined): string | null {
  if (!value || value.length > MAX_ICON_LENGTH) return null;

  const dataUrl = DATA_URL.exec(value);
  if (dataUrl) {
    return isDecodableBase64(dataUrl[2]) ? value : null;
  }

  return isSafeAppRelativePath(value) ? value : null;
}
