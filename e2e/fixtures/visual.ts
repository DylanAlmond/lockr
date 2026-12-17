/**
 * Deterministic long-string fixture for the native visual regression matrix
 * (#136).
 *
 * Everything is created through the ordinary UI helpers in `seed.ts` and the
 * ordinary forms. Values stay inside `src/util/limits.ts`, include long words
 * without spaces, mixed bidi/Arabic copy and several long tags, so the
 * sidebar, list rows, detail panels and modals are exercised with realistic
 * expansion rather than a synthetic CSS override.
 */
import type {
  AccountValues,
  CardValues,
  IdentityValues,
  NoteValues
} from './seed';

export const LONG_VAULT =
  'Long Strings Vault With A Deliberately Extended Name For Layout Checks';

const LONG_WORD = 'ExtraordinarilyLongUnbrokenIdentifierTokenForWrappingChecks';

export const LONG_ACCOUNT: AccountValues = {
  displayName: `Primary Operations Account ${LONG_WORD} Regional Billing And Reconciliation Team With Extended Identifier`,
  username: `operations.reconciliation.primary-contact-identifier.${LONG_WORD.toLowerCase()}`,
  email: `very.long.contact.address.${'segment.'.repeat(5)}${LONG_WORD.toLowerCase()}@example.test`,
  password: 'Long-Account-Pass-91!'
};

export const LONG_CARD: CardValues = {
  cardholder: `Cardholder ${LONG_WORD} Extended Corporate Purchasing Name`,
  brand: 'International Corporate Payment Network Brand',
  expiryMonth: '07',
  expiryYear: '2030',
  number: '4111 1111 1111 1234',
  securityCode: '123',
  pin: '4321'
};

export const LONG_NOTE: NoteValues = {
  title: `Quarterly Security Review Notes With Extended Operational Details ${LONG_WORD}`,
  body: [
    'Long mixed-content note: هذا نص عربي ممتد لاختبار التفاف الأسطر واتجاه النص في لوحة التفاصيل والواجهة.',
    `${LONG_WORD} ${LONG_WORD.toLowerCase()} repeated context to force wrapping across narrow panels and item lists.`,
    'Mixed bidi line: كلمة Arabic وسط English text and numbers 1234567890 within a single paragraph.',
    'Final line for the long detail panel overflow check.'
  ].join('\n')
};

export const LONG_IDENTITY: IdentityValues = {
  fullName: `Identity Holder ${LONG_WORD} Extended Full Legal Name`,
  email: `identity.${LONG_WORD.toLowerCase()}@example.test`,
  phone: '+1 555 0100 extension 12345678901234567890',
  addressLine1: `Apartment ${LONG_WORD} Building ${LONG_WORD.toLowerCase()} Street`,
  addressLine2: `Floor 12, Suite ${LONG_WORD} North Wing`,
  city: 'Testville Upon Extended River',
  postalCode: '12345-67890',
  country: 'Testland With Extended Name'
};

export const LONG_TAGS = [
  `long-tag-${'segment-'.repeat(5)}end`,
  `وسم-طويل-${'جزء-'.repeat(5)}نهاية`,
  `mixed-وسم-${LONG_WORD.slice(0, 40).toLowerCase()}`
];
