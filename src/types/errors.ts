/**
 * The stable error codes crossing the IPC boundary and the renderer-local
 * codes that share the same `{ code, params }` shape.
 *
 * The literal union is the compile-time source of truth for `ERROR_MESSAGES`
 * and is parsed by `scripts/i18n-check.mjs`; keep it as a direct union of
 * string literals rather than deriving it from an array.
 */
export type ErrorCode =
  | 'session.none'
  | 'session.expired'
  | 'auth.throttled'
  | 'user.not_registered'
  | 'user.not_found'
  | 'auth.wrong_password'
  | 'vault.not_found'
  | 'vault.locked'
  | 'item.not_found'
  | 'validation.card_expiry_range'
  | 'validation.no_secret_fields'
  | 'validation.unknown_secret_field'
  | 'validation.kind_immutable'
  | 'validation.already_in_vault'
  | 'validation.no_password'
  | 'validation.too_long'
  | 'validation.too_many_tags'
  | 'validation.invalid_icon'
  | 'validation.password_too_short'
  | 'validation.password_too_long'
  | 'validation.password_context'
  | 'validation.password_too_weak'
  | 'validation.vault_tombstone_exists'
  | 'request.invalid_id'
  | 'crypto.encrypt_failed'
  | 'crypto.decrypt_failed'
  | 'storage.io_failed'
  | 'storage.serialization_failed'
  | 'internal.unexpected'
  | 'validation.login_required'
  | 'validation.registration_required'
  | 'validation.required'
  | 'validation.password_policy'
  | 'auth.no_vaults'
  | 'auth.registration_failed'
  | 'file.not_image'
  | 'file.empty'
  | 'file.too_large'
  | 'file.read_failed'
  | 'image.decode_failed'
  | 'image.context_unavailable';

/** Runtime mirror of the `ErrorCode` union, used to reject unknown codes. */
export const ERROR_CODES: readonly ErrorCode[] = [
  'session.none',
  'session.expired',
  'auth.throttled',
  'user.not_registered',
  'user.not_found',
  'auth.wrong_password',
  'vault.not_found',
  'vault.locked',
  'item.not_found',
  'validation.card_expiry_range',
  'validation.no_secret_fields',
  'validation.unknown_secret_field',
  'validation.kind_immutable',
  'validation.already_in_vault',
  'validation.no_password',
  'validation.too_long',
  'validation.too_many_tags',
  'validation.invalid_icon',
  'validation.password_too_short',
  'validation.password_too_long',
  'validation.password_context',
  'validation.password_too_weak',
  'validation.vault_tombstone_exists',
  'request.invalid_id',
  'crypto.encrypt_failed',
  'crypto.decrypt_failed',
  'storage.io_failed',
  'storage.serialization_failed',
  'internal.unexpected',
  'validation.login_required',
  'validation.registration_required',
  'validation.required',
  'validation.password_policy',
  'auth.no_vaults',
  'auth.registration_failed',
  'file.not_image',
  'file.empty',
  'file.too_large',
  'file.read_failed',
  'image.decode_failed',
  'image.context_unavailable'
];

const KNOWN_ERROR_CODES: ReadonlySet<string> = new Set(ERROR_CODES);

/** Allowlisted parameter keys that may travel on the error wire shape. */
export const ALLOWED_ERROR_PARAM_KEYS = [
  'field',
  'kind',
  'min',
  'max',
  'value',
  'argument'
] as const;

export type ErrorParamKey = (typeof ALLOWED_ERROR_PARAM_KEYS)[number];
export type ErrorParamValue = string | number;
export type ErrorParams = Partial<Record<ErrorParamKey, ErrorParamValue>>;

/** The wire error shape: a stable code and an always-present params object. */
export interface ApiError {
  code: ErrorCode;
  params: ErrorParams;
}

const INTERNAL_UNEXPECTED: ApiError = { code: 'internal.unexpected', params: {} };

function internalUnexpected(): ApiError {
  return { code: INTERNAL_UNEXPECTED.code, params: {} };
}

function isScalarParam(value: unknown): value is ErrorParamValue {
  return typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value));
}

function sanitizeParams(raw: unknown): ErrorParams {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const source = raw as Record<string, unknown>;
  const params: ErrorParams = {};
  for (const key of ALLOWED_ERROR_PARAM_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(source, key)) continue;
    const value = source[key];
    if (isScalarParam(value)) params[key] = value;
  }
  return params;
}

/** Build a renderer-local error in the same shape as a backend rejection. */
export function apiError(code: ErrorCode, params: ErrorParams = {}): ApiError {
  return { code, params: sanitizeParams(params) };
}

/**
 * Normalise any rejection into the structured `{ code, params }` shape.
 *
 * Strings, non-objects, malformed objects and unknown codes from a newer
 * backend collapse to `internal.unexpected` with empty params. Unknown codes
 * are logged in development only.
 */
export function parseAppError(rejection: unknown): ApiError {
  if (rejection && typeof rejection === 'object' && !Array.isArray(rejection)) {
    const candidate = rejection as Record<string, unknown>;
    const code = candidate.code;
    if (typeof code === 'string') {
      if (KNOWN_ERROR_CODES.has(code)) {
        return {
          code: code as ErrorCode,
          params: sanitizeParams(candidate.params)
        };
      }
      if (import.meta.env.DEV) {
        console.warn(`[error] unknown error code received from backend: ${code}`);
      }
      return internalUnexpected();
    }
  }

  if (typeof rejection === 'string') {
    if (import.meta.env.DEV) {
      console.warn('[error] non-structured string rejection');
    }
    return internalUnexpected();
  }

  return internalUnexpected();
}

/** Whether a value already has the known `ApiError` shape. */
export function isApiError(value: unknown): value is ApiError {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.code === 'string' &&
    KNOWN_ERROR_CODES.has(candidate.code) &&
    !!candidate.params &&
    typeof candidate.params === 'object' &&
    !Array.isArray(candidate.params)
  );
}
