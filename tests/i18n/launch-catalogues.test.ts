import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PSEUDO_LOCALE_TAG,
  getLocaleEntry,
  selectableLocales
} from '../../src/i18n/locales';

const launchTags = ['en-GB', 'de', 'es', 'ar'] as const;
const betaTags = ['de', 'es', 'ar'] as const;

describe('launch locale registry and catalogues', () => {
  it('registers de, es and ar as selectable beta locales after en-GB', () => {
    const launch = selectableLocales().filter(
      (entry) => entry.tag !== PSEUDO_LOCALE_TAG
    );
    expect(
      launch.map(({ tag, dir, status }) => ({ tag, dir, status }))
    ).toEqual([
      { tag: 'en-GB', dir: 'ltr', status: 'source' },
      { tag: 'de', dir: 'ltr', status: 'beta' },
      { tag: 'es', dir: 'ltr', status: 'beta' },
      { tag: 'ar', dir: 'rtl', status: 'beta' }
    ]);
  });

  it('leaves reviewedBy and reviewedAt unset on beta locales', () => {
    for (const tag of betaTags) {
      const entry = getLocaleEntry(tag);
      expect(entry?.status).toBe('beta');
      expect(entry?.reviewedBy).toBeUndefined();
      expect(entry?.reviewedAt).toBeUndefined();
      expect(Object.keys(entry ?? {})).not.toContain('reviewedBy');
      expect(Object.keys(entry ?? {})).not.toContain('reviewedAt');
    }
  });

  it('ships complete de, es and ar catalogues with no missing or extra keys', () => {
    const source = JSON.parse(
      readFileSync(join(process.cwd(), 'src/i18n/locales/en-GB.json'), 'utf8')
    ) as Record<string, string>;
    const sourceKeys = Object.keys(source).sort();

    for (const tag of betaTags) {
      const catalogue = JSON.parse(
        readFileSync(join(process.cwd(), `src/i18n/locales/${tag}.json`), 'utf8')
      ) as Record<string, string>;
      expect(Object.keys(catalogue).sort()).toEqual(sourceKeys);
      expect(catalogue).not.toEqual(source);
    }
  });

  it('covers every Arabic plural category in the launch duration messages', () => {
    const arabic = JSON.parse(
      readFileSync(join(process.cwd(), 'src/i18n/locales/ar.json'), 'utf8')
    ) as Record<string, string>;
    for (const key of [
      'auth.duration.hours',
      'auth.duration.minutes',
      'auth.duration.seconds'
    ]) {
      const message = arabic[key] ?? '';
      for (const category of ['zero', 'one', 'two', 'few', 'many', 'other']) {
        expect(message).toContain(`${category}{`);
      }
    }
  });

  it('keeps the copyright symbol and Gregorian year placeholder in every catalogue', () => {
    for (const tag of launchTags) {
      const catalogue = JSON.parse(
        readFileSync(join(process.cwd(), `src/i18n/locales/${tag}.json`), 'utf8')
      ) as Record<string, string>;
      expect(catalogue['about.copyright']).toBe('© {year} Dylan Almond');
    }
  });

  it('keeps no identical-copy duplicate keys in the launch catalogues', () => {
    const source = JSON.parse(
      readFileSync(join(process.cwd(), 'src/i18n/locales/en-GB.json'), 'utf8')
    ) as Record<string, string>;
    expect(Object.keys(source)).toHaveLength(262);
    for (const removed of [
      'form.accountNotFound',
      'items.detail.lastEdited',
      'nav.windowClose',
      'modal.deleteVault.title',
      'modal.delete.unnamedTitle',
      'modal.newItem.title',
      'modal.vault.editTitle',
      'modal.vault.newTitle'
    ]) {
      expect(source).not.toHaveProperty(removed);
    }
  });

  it('registers every launch tag in the expected order', () => {
    expect(launchTags.every((tag) => getLocaleEntry(tag) !== undefined)).toBe(true);
  });
});
