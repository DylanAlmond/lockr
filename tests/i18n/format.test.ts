import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createIntl } from '@formatjs/intl';
import { getIntl } from '../../src/i18n';
import {
  compareText,
  formatDate,
  formatDateTime,
  formatMonth,
  toLocaleUpperCase
} from '../../src/util/format';

function intlFor(locale: string) {
  return createIntl({ locale, messages: {} });
}

describe('formatting helpers', () => {
  // Local time so the rendered clock fields are stable across time zones.
  const date = new Date(2026, 11, 6, 15, 4, 5);

  it('formats full date and time through the active IntlShape', () => {
    const formatted = formatDateTime(getIntl(), date);
    expect(formatted).toBe('Sunday, 6 December 2026 at 15:04:05');
    expect(formatted).not.toContain('6th');
    expect(formatted).not.toContain('p.m.');
    expect(formatDate(getIntl(), date)).toBe(formatted);
  });

  it('formats month headers without a hardcoded English month list', () => {
    expect(formatMonth(getIntl(), date)).toBe('December 2026');
  });

  it.each([
    ['en-GB', 'Sunday, 6 December 2026 at 15:04:05', 'December 2026'],
    ['de', 'Sonntag, 6. Dezember 2026 um 15:04:05', 'Dezember 2026'],
    ['ar', 'الأحد، 6 ديسمبر 2026 في 3:04:05 م', 'ديسمبر 2026'],
    ['ja', '2026年12月6日日曜日 15:04:05', '2026年12月']
  ])('formats dates and month headers for %s', (tag, expectedDate, expectedMonth) => {
    const intl = intlFor(tag);
    expect(formatDateTime(intl, date)).toBe(expectedDate);
    expect(formatMonth(intl, date)).toBe(expectedMonth);
  });

  it('delegates collation and casing to the active locale', () => {
    expect(compareText('a', 'b', 'en-GB')).toBeLessThan(0);

    const german = ['Zebra', 'Äpfel', 'Birne'].sort((a, b) =>
      compareText(a, b, 'de')
    );
    expect(german).toEqual(['Äpfel', 'Birne', 'Zebra']);
    expect(toLocaleUpperCase('i', 'de')).toBe('I');
    expect(toLocaleUpperCase('istanbul', 'de')).toBe('ISTANBUL');

    const turkish = ['istanbul', 'Istanbul', 'ılık', 'İzmir', 'Ankara'].sort(
      (a, b) => compareText(a, b, 'tr')
    );
    expect(turkish).toEqual(['Ankara', 'ılık', 'Istanbul', 'istanbul', 'İzmir']);
    expect(toLocaleUpperCase('i', 'tr')).toBe('İ');
    expect(toLocaleUpperCase('ı', 'tr')).toBe('I');
    expect(toLocaleUpperCase('istanbul', 'tr')).toBe('İSTANBUL');
  });

  it('removes the legacy English timestamp helpers and month array', () => {
    expect(existsSync(resolve('src/util/timestamp.ts'))).toBe(false);
    const itemList = readFileSync(
      resolve('src/components/panel/ItemList.vue'),
      'utf8'
    );
    expect(itemList).not.toContain('monthNames');
    expect(itemList).not.toContain("'January'");
    expect(itemList).not.toContain("'December'");
  });
});
