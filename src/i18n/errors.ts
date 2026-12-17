import type { MessageDescriptor, MessageValues } from './defineMessages';
import { defineMessages } from './defineMessages';
import type { ErrorCode } from '../types/errors';
import { parseAppError } from '../types/errors';
import { isolate, t } from './index';

/**
 * Every error code maps to exactly one descriptor. The record type is
 * exhaustive: adding an `ErrorCode` without a descriptor fails compilation.
 * Descriptor IDs are exactly `error.<code>`.
 */
export const ERROR_MESSAGES: Record<ErrorCode, MessageDescriptor> = defineMessages<
  Record<ErrorCode, MessageValues>
>({
  'session.none': {
    id: 'error.session.none',
    defaultMessage: 'You are not signed in. Please sign in again.',
    description: 'Error shown when an action needs an active signed-in user'
  },
  'session.expired': {
    id: 'error.session.expired',
    defaultMessage: 'Your session has ended. Please sign in again.',
    description: 'Error shown when the idle timeout or absolute session lifetime expires'
  },
  'auth.throttled': {
    id: 'error.auth.throttled',
    defaultMessage: 'Too many failed login attempts. Please try again later.',
    description: 'Critical authentication error shown when the installation-wide login lockout is active'
  },
  'user.not_registered': {
    id: 'error.user.not_registered',
    defaultMessage: 'This user is not registered on this device.',
    description: 'Error shown when a profile id does not match any registered user'
  },
  'user.not_found': {
    id: 'error.user.not_found',
    defaultMessage: 'User not found.',
    description: 'Error shown when a requested user profile does not exist'
  },
  'auth.wrong_password': {
    id: 'error.auth.wrong_password',
    defaultMessage: 'Wrong master password.',
    description: 'Critical authentication error shown when the master password is incorrect'
  },
  'vault.not_found': {
    id: 'error.vault.not_found',
    defaultMessage: 'Vault not found.',
    description: 'Error shown when a vault is missing or not owned by the active user'
  },
  'vault.locked': {
    id: 'error.vault.locked',
    defaultMessage: 'Vault is locked.',
    description: 'Error shown when an operation needs an unlocked vault'
  },
  'item.not_found': {
    id: 'error.item.not_found',
    defaultMessage: 'Item not found.',
    description: 'Error shown when a vault item cannot be found'
  },
  'validation.card_expiry_range': {
    id: 'error.validation.card_expiry_range',
    defaultMessage: 'Card expiry month must be between {min} and {max}, got {value}.',
    description: 'Critical validation error for a card expiry month outside the allowed range'
  },
  'validation.no_secret_fields': {
    id: 'error.validation.no_secret_fields',
    defaultMessage: 'This kind of item has no secret fields.',
    description: 'Critical validation error when secret fields are supplied for a secret-less item kind'
  },
  'validation.unknown_secret_field': {
    id: 'error.validation.unknown_secret_field',
    defaultMessage: 'Unknown secret field "{field}" for this kind of item.',
    description: 'Critical validation error for a secret field key not allowed for the item kind'
  },
  'validation.kind_immutable': {
    id: 'error.validation.kind_immutable',
    defaultMessage: "Changing an item's kind is not supported.",
    description: 'Critical validation error when an update tries to change an item kind'
  },
  'validation.already_in_vault': {
    id: 'error.validation.already_in_vault',
    defaultMessage: 'Item is already in this vault.',
    description: 'Critical validation error when moving an item to the vault it is already in'
  },
  'validation.no_password': {
    id: 'error.validation.no_password',
    defaultMessage: 'Item has no password.',
    description: 'Critical validation error when password strength is requested for an item without a password'
  },
  'validation.too_long': {
    id: 'error.validation.too_long',
    defaultMessage: 'This value is too long. The maximum is {max} characters.',
    description: 'Critical validation error for a text field that exceeds its length limit'
  },
  'validation.too_many_tags': {
    id: 'error.validation.too_many_tags',
    defaultMessage: 'An item may have at most {max} tags.',
    description: 'Critical validation error for an item or filter with too many tags'
  },
  'validation.invalid_icon': {
    id: 'error.validation.invalid_icon',
    defaultMessage: 'Invalid icon.',
    description: 'Critical validation error for an icon that is not an allowed image value'
  },
  'validation.password_too_short': {
    id: 'error.validation.password_too_short',
    defaultMessage: 'Master password must be at least {min} characters long.',
    description: 'Critical validation error for a master password below the minimum length'
  },
  'validation.password_too_long': {
    id: 'error.validation.password_too_long',
    defaultMessage: 'Master password must be at most {max} characters long.',
    description: 'Critical validation error for a master password above the maximum length'
  },
  'validation.password_context': {
    id: 'error.validation.password_context',
    defaultMessage:
      'Master password must not be based on your name, Lockr or the words "master password".',
    description: 'Critical validation error for a master password based on context words'
  },
  'validation.password_too_weak': {
    id: 'error.validation.password_too_weak',
    defaultMessage: 'Master password is too weak.',
    description: 'Critical validation error for a master password below the strength floor'
  },
  'validation.vault_tombstone_exists': {
    id: 'error.validation.vault_tombstone_exists',
    defaultMessage: 'A deleted copy of this vault already exists.',
    description: 'Critical validation error when deleting a vault whose tombstone already exists'
  },
  'request.invalid_id': {
    id: 'error.request.invalid_id',
    defaultMessage: 'Invalid {argument}.',
    description: 'Error shown when a command id argument is not a valid identifier'
  },
  'crypto.encrypt_failed': {
    id: 'error.crypto.encrypt_failed',
    defaultMessage: 'Could not encrypt data.',
    description: 'Error shown when encryption fails'
  },
  'crypto.decrypt_failed': {
    id: 'error.crypto.decrypt_failed',
    defaultMessage: 'Could not decrypt data.',
    description: 'Error shown when decryption fails'
  },
  'storage.io_failed': {
    id: 'error.storage.io_failed',
    defaultMessage: 'A filesystem error occurred.',
    description: 'Error shown when reading or writing stored data fails'
  },
  'storage.serialization_failed': {
    id: 'error.storage.serialization_failed',
    defaultMessage: 'Stored data could not be read.',
    description: 'Error shown when stored data cannot be parsed or serialized'
  },
  'internal.unexpected': {
    id: 'error.internal.unexpected',
    defaultMessage: 'Something went wrong.',
    description: 'Generic fallback error shown when an unexpected or unlocalisable failure occurs'
  },
  'validation.login_required': {
    id: 'error.validation.login_required',
    defaultMessage: 'Please select a user and enter a master password.',
    description: 'Critical validation error shown when login is submitted without a user or password'
  },
  'validation.registration_required': {
    id: 'error.validation.registration_required',
    defaultMessage: 'Please enter a name and a master password.',
    description: 'Critical validation error shown when registration is submitted without name or password'
  },
  'validation.required': {
    id: 'error.validation.required',
    defaultMessage: 'This field is required.',
    description: 'Critical generic validation error for a missing required field'
  },
  'validation.password_policy': {
    id: 'error.validation.password_policy',
    defaultMessage: 'Choose a master password that meets the rules below.',
    description: 'Critical validation error shown when the chosen master password fails the policy rules'
  },
  'auth.no_vaults': {
    id: 'error.auth.no_vaults',
    defaultMessage: 'Failed to unlock vaults. Is the password correct?',
    description: 'Critical authentication error shown when login fails or unlocks no vaults'
  },
  'auth.registration_failed': {
    id: 'error.auth.registration_failed',
    defaultMessage: 'Failed to create a new user.',
    description: 'Critical authentication error shown when registration fails without a specific cause'
  },
  'file.not_image': {
    id: 'error.file.not_image',
    defaultMessage: 'Unsupported image format. Use PNG, JPEG or WebP.',
    description: 'Error shown when an uploaded file is not an accepted image type'
  },
  'file.empty': {
    id: 'error.file.empty',
    defaultMessage: 'Image file is empty.',
    description: 'Error shown when an uploaded image file has no content'
  },
  'file.too_large': {
    id: 'error.file.too_large',
    defaultMessage: 'Image file is too large. The maximum is {max} bytes.',
    description: 'Error shown when an uploaded image file exceeds the size limit'
  },
  'file.read_failed': {
    id: 'error.file.read_failed',
    defaultMessage: 'Failed to read file.',
    description: 'Error shown when the renderer cannot read the selected file'
  },
  'image.decode_failed': {
    id: 'error.image.decode_failed',
    defaultMessage: 'Failed to load image.',
    description: 'Error shown when the selected image cannot be decoded'
  },
  'image.context_unavailable': {
    id: 'error.image.context_unavailable',
    defaultMessage: 'Failed to get canvas context.',
    description: 'Error shown when the renderer cannot access the canvas needed to resize an image'
  }
});

/** Error-surface descriptors that are not keyed by an `ErrorCode`. */
export const errorBannerMessages = defineMessages<{
  dismiss: Record<never, never>;
  throttleCountdown: { readonly duration: string };
}>({
  dismiss: {
    id: 'error.banner.dismiss',
    defaultMessage: 'Dismiss',
    description: 'Accessible label for the button that dismisses the error banner'
  },
  throttleCountdown: {
    id: 'error.auth.throttledCountdown',
    defaultMessage: 'Too many failed login attempts. Try again in {duration}.',
    description:
      'Critical authentication error with a live countdown shown on the login screen while the installation-wide lockout is active'
  }
});

/**
 * Resolve any error or rejection into a localized message. Unknown or
 * malformed rejections fall back to `error.internal.unexpected`.
 */
export function tError(error: unknown): string {
  const parsed = parseAppError(error);
  const descriptor =
    Object.prototype.hasOwnProperty.call(ERROR_MESSAGES, parsed.code)
      ? ERROR_MESSAGES[parsed.code]
      : ERROR_MESSAGES['internal.unexpected'];
  try {
    const values: MessageValues = {};
    for (const [key, value] of Object.entries(parsed.params)) {
      values[key] = typeof value === 'string' ? isolate(value) : value;
    }
    return t(descriptor as MessageDescriptor, values);
  } catch {
    return t(ERROR_MESSAGES['internal.unexpected'] as MessageDescriptor, {});
  }
}
