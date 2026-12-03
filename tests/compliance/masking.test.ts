import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_PASSWORD_MASK,
  cardNumberLast4,
  cardSecretMask
} from '../../src/util/secrets';

// renderer:masking — a mask exposes nothing of the value except the card's
// deliberate last four digits.
describe('renderer:masking', () => {
  it('masks the account password with no part of the value', () => {
    expect(ACCOUNT_PASSWORD_MASK).toMatch(/^•+$/);
    expect(ACCOUNT_PASSWORD_MASK).toHaveLength(16);
  });

  it('exposes only the last four digits of a card number', () => {
    const mask = cardSecretMask('card_number', true, '1234');
    expect(mask).not.toBeNull();
    expect(mask!.endsWith('1234')).toBe(true);
    expect(mask!.replace(/[•\s]/g, '')).toBe('1234');
  });

  it('masks a card number with no known last four completely', () => {
    const mask = cardSecretMask('card_number', true, null);
    expect(mask).not.toBeNull();
    expect(mask!.replace(/[•\s]/g, '')).toBe('');
  });

  it('masks the security code and PIN completely', () => {
    expect(cardSecretMask('security_code', true, null)).toBe('•••');
    expect(cardSecretMask('pin', true, null)).toBe('••••');
  });

  it('derives the last four only from digits, spaces and dashes', () => {
    expect(cardNumberLast4('4111 1111-1111 1234')).toBe('1234');
    expect(cardNumberLast4('123')).toBeNull();
    expect(cardNumberLast4('4111x1111x1111x1234')).toBeNull();
  });
});
