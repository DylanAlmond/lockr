import { describe, expect, it } from 'vitest';
import { getIntl } from '../../src/i18n';
import {
  compareText,
  formatDate,
  formatDateTime,
  formatMonth,
  toLocaleUpperCase
} from '../../src/util/format';

describe('formatting helpers', () => {
  const date = new Date(Date.UTC(2026, 11, 6, 15, 4, 5));

  it('formats full date and time through the active IntlShape', () => {
    const formatted = formatDateTime(getIntl(), date);
    expect(formatted).toContain('Sunday');
    expect(formatted).toContain('6 December 2026');
    expect(formatted).toContain('15:04:05');
    expect(formatDate(getIntl(), date)).toBe(formatted);
  });

  it('formats month headers without a hardcoded English month list', () => {
    expect(formatMonth(getIntl(), date)).toContain('December');
    expect(formatMonth(getIntl(), date)).toContain('2026');
  });

  it('delegates collation and casing to the active locale', () => {
    expect(compareText('a', 'b', 'en-GB')).toBeLessThan(0);
    expect(compareText('ä', 'z', 'de')).toBeLessThan(0);
    expect(toLocaleUpperCase('i', 'tr')).toBe('İ');
  });
});
