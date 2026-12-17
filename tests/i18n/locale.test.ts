import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LOCALE_STORAGE_KEY,
  clearStoredLocale,
  detectLocale,
  locale,
  matchRegistryLocale,
  readStoredLocale,
  setLocale,
  writeStoredLocale
} from '../../src/i18n/locale';
import { loadLocaleCatalogue } from '../../src/i18n/catalogue';
import type { LocaleEntry } from '../../src/i18n/locales';

const launchLocales: readonly LocaleEntry[] = [
  { tag: 'en-GB', dir: 'ltr', status: 'source' },
  { tag: 'de', dir: 'ltr', status: 'beta' },
  { tag: 'ar', dir: 'rtl', status: 'beta' },
  { tag: 'zh-Hant', dir: 'ltr', status: 'beta' },
  { tag: 'sr-Latn', dir: 'ltr', status: 'beta' }
];

const draftLocales: readonly LocaleEntry[] = [
  ...launchLocales,
  { tag: 'fr', dir: 'ltr', status: 'draft' }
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

  it('ignores draft entries during matching and detection', () => {
    expect(matchRegistryLocale('fr', draftLocales)).toBeNull();
    expect(matchRegistryLocale('fr-FR', draftLocales)).toBeNull();
    expect(detectLocale(['fr', 'fr-FR'], draftLocales)).toBe('en-GB');
    // A selectable locale with the same base still matches; the draft is skipped.
    expect(matchRegistryLocale('de-AT', draftLocales)).toBe('de');
  });

  it('keeps source, reviewed and beta entries selectable', () => {
    const entries: readonly LocaleEntry[] = [
      { tag: 'en-GB', dir: 'ltr', status: 'source' },
      {
        tag: 'nl',
        dir: 'ltr',
        status: 'reviewed',
        reviewedBy: ['reviewer'],
        reviewedAt: '2026-12-17'
      },
      { tag: 'de', dir: 'ltr', status: 'beta' },
      { tag: 'fr', dir: 'ltr', status: 'draft' }
    ];
    expect(matchRegistryLocale('en-GB', entries)).toBe('en-GB');
    expect(matchRegistryLocale('nl-BE', entries)).toBe('nl');
    expect(matchRegistryLocale('de-AT', entries)).toBe('de');
    expect(matchRegistryLocale('fr', entries)).toBeNull();
    expect(detectLocale(['fr', 'nl-BE'], entries)).toBe('nl');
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

  it('removes a stored draft locale and refuses to persist one', () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, 'fr');
    expect(readStoredLocale(draftLocales)).toBeNull();
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBeNull();

    writeStoredLocale('fr', draftLocales);
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBeNull();
  });

  it('rejects setLocale for a draft entry and leaves the active locale intact', async () => {
    await expect(setLocale('fr', draftLocales)).rejects.toThrow(/Unsupported locale/i);
    expect(locale.value).toBe('en-GB');
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBeNull();
  });

  it('loads no draft catalogue even when its JSON file exists', async () => {
    const draftDe: readonly LocaleEntry[] = [
      { tag: 'en-GB', dir: 'ltr', status: 'source' },
      { tag: 'de', dir: 'ltr', status: 'draft' }
    ];
    const blocked = await loadLocaleCatalogue('de', draftDe);
    expect(blocked['common.action.save']).toBe('Save');

    const selectable = await loadLocaleCatalogue('de', launchLocales);
    expect(selectable['common.action.save']).toBe('Speichern');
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
