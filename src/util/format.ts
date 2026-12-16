import type { FormatDateOptions, IntlShape } from '@formatjs/intl';

export type DateInput = number | string | Date;

export type DateFormatProvider = Pick<IntlShape<unknown>, 'formatDate'>;

const FULL_DATE_TIME: FormatDateOptions = {
  dateStyle: 'full',
  timeStyle: 'medium'
};

const MONTH_HEADER: FormatDateOptions = {
  month: 'long',
  year: 'numeric'
};

/** General date formatting over the active IntlShape. */
export function formatDate(
  intl: DateFormatProvider,
  value: DateInput,
  options: FormatDateOptions = FULL_DATE_TIME
): string {
  return intl.formatDate(value, options);
}

/** Full date and time, e.g. Sunday, 6 December 2026 at 15:04:05. */
export function formatDateTime(
  intl: DateFormatProvider,
  value: DateInput
): string {
  return intl.formatDate(value, FULL_DATE_TIME);
}

/** Month header, e.g. December 2026 (locale month names from Intl). */
export function formatMonth(
  intl: DateFormatProvider,
  value: DateInput
): string {
  return intl.formatDate(value, MONTH_HEADER);
}

/** Locale-aware alphabetical sorting for item-lists and collation. */
export function compareText(a: string, b: string, locale: string): number {
  return a.localeCompare(b, locale);
}

/** Locale-aware casing helper (e.g. initials; Turkish i/İ). */
export function toLocaleUpperCase(text: string, locale: string): string {
  return text.toLocaleUpperCase(locale);
}
