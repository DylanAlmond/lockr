import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LOCALE_STORAGE_KEY,
  clearStoredLocale,
  detectLocale,
  locale,
  matchRegistryLocale,
  readStoredLocale,
  writeStoredLocale
} from '../../src/i18n/locale';
import type { LocaleEntry } from '../../src/i18n/locales';

const launchLocales: readonly LocaleEntry[] = [
  { tag: 'en-GB', dir: 'ltr', status: 'source' },
  { tag: 'de', dir: 'ltr', status: 'beta' },
  { tag: 'ar', dir: 'rtl', status: 'beta' },
  { tag: 'zh-Hant', dir: 'ltr', status: 'beta' },
  { tag: 'sr-Latn', dir: 'ltr', status: 'beta' }
];

describe('locale detection', () => {
  it('falls back to en-GB when there are no usable preferences', () => {
    expect(detectLocale([])).toBe('en-GB');
    expect(detectLocale(['fr-FR', 'pt-BR', 'zh-Hant-TW', '%%%'])).toBe('en-GB');
  });

  it('canonicalises preferences and maps English variants to en-GB', () => {
    expect(detectLocale(['en-US'])).toBe('en-GB');
    expect(detectLocale(['EN_gb'])).toBe('en-GB');
    expect(detectLocale(['en'])).toBe('en-GB');
  });

  it('uses the first supported preference in order', () => {
    expect(detectLocale(['fr-FR', 'en-US', 'en-GB'])).toBe('en-GB');
    expect(detectLocale(['fr-FR', 'de-AT', 'en-GB'], launchLocales)).toBe('de');
  });

  it('matches exact tag, then language+script, then base language, then en-*', () => {
    expect(matchRegistryLocale('EN_gb', launchLocales)).toBe('en-GB');
    expect(matchRegistryLocale('de-AT', launchLocales)).toBe('de');
    expect(matchRegistryLocale('ar-EG', launchLocales)).toBe('ar');
    expect(matchRegistryLocale('zh-Hant-TW', launchLocales)).toBe('zh-Hant');
    expect(matchRegistryLocale('sr-Latn-RS', launchLocales)).toBe('sr-Latn');
    expect(matchRegistryLocale('en-AU', launchLocales)).toBe('en-GB');
    expect(matchRegistryLocale('pt-BR', launchLocales)).toBeNull();
    expect(matchRegistryLocale('%%%%', launchLocales)).toBeNull();
  });

  it('ignores invalid detector preferences and continues to the next entry', () => {
    expect(detectLocale(['%%%', 'de-DE'], launchLocales)).toBe('de');
  });

  it('detects the launch beta locales from the live registry', () => {
    expect(detectLocale(['de-AT'])).toBe('de');
    expect(detectLocale(['es-MX'])).toBe('es');
    expect(detectLocale(['ar-EG'])).toBe('ar');
    expect(detectLocale(['fr-FR'])).toBe('en-GB');
  });
});

describe('locale storage', () => {
  beforeEach(() => {
    localStorage.clear();
    locale.value = 'en-GB';
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('returns null when there is no explicit choice', () => {
    expect(readStoredLocale()).toBeNull();
  });

  it('reads a valid exact registry tag and canonicalises casing', () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, 'en-gb');
    expect(readStoredLocale()).toBe('en-GB');
  });

  it('removes an unsupported or malformed stored value and falls back to detection', () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, 'de-AT');
    expect(readStoredLocale()).toBeNull();
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBeNull();

    localStorage.setItem(LOCALE_STORAGE_KEY, '%%%');
    expect(readStoredLocale()).toBeNull();
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBeNull();
  });

  it('writes and clears the explicit choice without throwing', () => {
    writeStoredLocale('en-GB');
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('en-GB');
    clearStoredLocale();
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBeNull();
  });

  it('degrades to detection when storage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage disabled');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage disabled');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('storage disabled');
    });

    expect(readStoredLocale()).toBeNull();
    expect(() => writeStoredLocale('en-GB')).not.toThrow();
    expect(() => clearStoredLocale()).not.toThrow();
  });
});
