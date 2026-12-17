export type LocaleStatus = 'source' | 'reviewed' | 'beta' | 'draft';

export interface LocaleEntry {
  /** BCP-47 language tag. */
  tag: string;
  dir: 'ltr' | 'rtl';
  status: LocaleStatus;
  /** Present only for `reviewed` locales. */
  reviewedBy?: string[];
  /** ISO date string; present only for `reviewed` locales. */
  reviewedAt?: string;
}

export const DEFAULT_LOCALE = 'en-GB';
export const PSEUDO_LOCALE_TAG = 'en-XA';

const BASE_LOCALES: readonly LocaleEntry[] = [
  { tag: 'en-GB', dir: 'ltr', status: 'source' },
  { tag: 'de', dir: 'ltr', status: 'beta' },
  { tag: 'es', dir: 'ltr', status: 'beta' },
  { tag: 'ar', dir: 'rtl', status: 'beta' }
];

const PSEUDO_LOCALE: LocaleEntry = {
  tag: PSEUDO_LOCALE_TAG,
  dir: 'ltr',
  status: 'beta'
};

/**
 * The single source of locale metadata. `en-XA` is the dev-only pseudo-locale:
 * it is appended only under Vite's DEV flag so it is never selectable in a
 * production build.
 */
export const LOCALES: readonly LocaleEntry[] = import.meta.env.DEV
  ? [...BASE_LOCALES, PSEUDO_LOCALE]
  : BASE_LOCALES;

export function isSelectableStatus(status: LocaleStatus): boolean {
  return status === 'source' || status === 'reviewed' || status === 'beta';
}

export function isSelectableLocale(entry: LocaleEntry): boolean {
  return isSelectableStatus(entry.status);
}

export function getLocaleEntry(
  tag: string,
  entries: readonly LocaleEntry[] = LOCALES
): LocaleEntry | undefined {
  const needle = tag.toLowerCase();
  return entries.find((entry) => entry.tag.toLowerCase() === needle);
}

/**
 * Exact registry lookup restricted to selectable statuses. Runtime detection,
 * storage and catalogue loading all use this so a draft entry can never become
 * active or have its catalogue loaded.
 */
export function getSelectableLocaleEntry(
  tag: string,
  entries: readonly LocaleEntry[] = LOCALES
): LocaleEntry | undefined {
  const entry = getLocaleEntry(tag, entries);
  return entry && isSelectableLocale(entry) ? entry : undefined;
}

export function selectableLocales(
  entries: readonly LocaleEntry[] = LOCALES
): readonly LocaleEntry[] {
  return entries.filter(isSelectableLocale);
}
