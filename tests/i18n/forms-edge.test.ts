import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { parse } from '@vue/compiler-dom';
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import ColorPicker from '../../src/components/ui/ColorPicker.vue';
import ErrorBanner from '../../src/components/ui/ErrorBanner.vue';
import { useErrorStore } from '../../src/stores/errorStore.ts';
import { apiError } from '../../src/types/errors.ts';
import NewAccountForm from '../../src/components/ui/NewAccountForm.vue';
import NewCardForm from '../../src/components/ui/NewCardForm.vue';
import NewIdentityForm from '../../src/components/ui/NewIdentityForm.vue';
import NewNoteForm from '../../src/components/ui/NewNoteForm.vue';
import AccountEdit from '../../src/components/panel/AccountEdit.vue';
import CardEdit from '../../src/components/panel/CardEdit.vue';
import IdentityEdit from '../../src/components/panel/IdentityEdit.vue';
import NoteEdit from '../../src/components/panel/NoteEdit.vue';
import useAppStore from '../../src/stores/appStore.ts';
import { PASSWORDSTRENGTHS, VAULT_COLORS } from '../../src/util/constants.ts';
import { MAX_UPLOAD_BYTES, processImageToBase64 } from '../../src/util/imageUpload.ts';
import {
  actionMessages,
  clearStoredLocale,
  colorMessages,
  commonMessages,
  fieldMessages,
  formMessages,
  itemsMessages,
  passwordStrengthLabel,
  setLocale,
  strengthMessages,
  t
} from '../../src/i18n';
import { tError } from '../../src/i18n/errors';

vi.mock('vue-router', () => ({
  useRoute: () => ({ name: 'all-items', fullPath: '/all-items', params: {}, query: {} }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn() })
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async () => [])
}));

const mockedInvoke = vi.mocked(tauriInvoke);

const settle = async () => {
  await flushPromises();
  await nextTick();
};

const ENTROPY = {
  guesses: 1_000_000,
  guesses_log10: 6,
  crack_times: {},
  score: 3,
  feedback: null,
  sequence: [],
  calc_time: {}
};

const VAULTS = [{ id: 'v1', name: 'Personal', color: '#6240BF' }];

const TIMESTAMP = '2026-12-06T15:04:05Z';

function accountItem() {
  return {
    kind: 'account' as const,
    id: 'a1',
    vault_id: 'v1',
    display_name: 'Example',
    username: 'alice',
    email: 'alice@example.com',
    favourite: false,
    tags: [],
    icon: null,
    color: '#6240BF',
    created_at: TIMESTAMP,
    updated_at: TIMESTAMP
  };
}

function cardItem() {
  return {
    kind: 'card' as const,
    id: 'c1',
    vault_id: 'v1',
    display_name: '',
    favourite: false,
    tags: [],
    icon: null,
    color: '#6240BF',
    created_at: TIMESTAMP,
    updated_at: TIMESTAMP,
    cardholder_name: 'Alice',
    brand: 'Visa',
    expiry_month: 7,
    expiry_year: 2030,
    card_number_last4: null,
    secrets_present: []
  };
}

function identityItem() {
  return {
    kind: 'identity' as const,
    id: 'i1',
    vault_id: 'v1',
    display_name: '',
    favourite: false,
    tags: [],
    icon: null,
    color: '#6240BF',
    created_at: TIMESTAMP,
    updated_at: TIMESTAMP,
    full_name: 'Alice Example',
    email: 'alice@example.com',
    phone: '+1 555 0000',
    address_line1: '1 Main St',
    address_line2: null,
    city: 'London',
    postal_code: 'SW1A 1AA',
    country: 'UK'
  };
}

function noteItem() {
  return {
    kind: 'note' as const,
    id: 'n1',
    vault_id: 'v1',
    display_name: '',
    favourite: false,
    tags: [],
    icon: null,
    color: '#6240BF',
    created_at: TIMESTAMP,
    updated_at: TIMESTAMP,
    title: 'My note',
    body: 'Body text'
  };
}

function fieldByLabel(wrapper: ReturnType<typeof mount>, label: string) {
  const field = wrapper
    .findAll('.item-field')
    .find((node) => node.find('h2').text() === label);
  if (!field) throw new Error(`field ${label} not found`);
  return field;
}

beforeEach(async () => {
  clearStoredLocale();
  await setLocale('en-GB');
  mockedInvoke.mockImplementation(async (command: string) => {
    if (command === 'get_unlocked_vaults') return VAULTS;
    if (command === 'get_password_strength') return ENTROPY;
    if (command === 'get_item_secret') return 'stored-secret';
    return [];
  });
});

afterEach(async () => {
  useAppStore().state.activeItem = null;
  await setLocale('en-GB');
  await nextTick();
  clearStoredLocale();
});

describe('password-strength and colour descriptors', () => {
  it('maps password-strength constants to strength descriptors and switches live', async () => {
    expect(PASSWORDSTRENGTHS).toEqual([
      strengthMessages.veryWeak,
      strengthMessages.weak,
      strengthMessages.fair,
      strengthMessages.good,
      strengthMessages.excellent
    ]);
    expect(PASSWORDSTRENGTHS.map((descriptor) => t(descriptor))).toEqual([
      'Very Weak',
      'Weak',
      'Fair',
      'Good',
      'Excellent'
    ]);
    expect([0, 1, 2, 3, 4].map(passwordStrengthLabel)).toEqual([
      'Very Weak',
      'Weak',
      'Fair',
      'Good',
      'Excellent'
    ]);
    expect(passwordStrengthLabel(-1)).toBe('Very Weak');
    expect(passwordStrengthLabel(99)).toBe('Excellent');

    await setLocale('en-XA');
    const pseudo = PASSWORDSTRENGTHS.map((descriptor) => t(descriptor));
    expect(pseudo.every((label) => label.includes('[!!'))).toBe(true);
    expect(pseudo).not.toContain('Very Weak');
  });

  it('maps vault colours to color descriptors and switches live', async () => {
    expect(VAULT_COLORS.map((color) => color.hex)).toEqual([
      '#6240BF',
      '#2563EB',
      '#059669',
      '#D97706',
      '#DC2626',
      '#DB2777',
      '#0891B2',
      '#4B5563'
    ]);
    expect(VAULT_COLORS.map((color) => color.descriptor)).toEqual([
      colorMessages.violet,
      colorMessages.blue,
      colorMessages.green,
      colorMessages.amber,
      colorMessages.red,
      colorMessages.pink,
      colorMessages.cyan,
      colorMessages.slate
    ]);
    expect(VAULT_COLORS.map((color) => t(color.descriptor))).toEqual([
      'Violet',
      'Blue',
      'Green',
      'Amber',
      'Red',
      'Pink',
      'Cyan',
      'Slate'
    ]);

    const picker = mount(ColorPicker, { props: { modelValue: '#6240BF' } });
    expect(picker.findAll('.color-swatch')[0]?.attributes('aria-label')).toBe('Violet');

    const custom = mount(ColorPicker, {
      props: {
        modelValue: '#000000',
        colors: [{ hex: '#000000', descriptor: colorMessages.slate }],
        label: 'Custom'
      }
    });
    expect(custom.get('h3').text()).toBe('Custom');
    expect(custom.findAll('.color-swatch')).toHaveLength(1);
    expect(custom.get('.color-swatch').attributes('aria-label')).toBe('Slate');

    await setLocale('en-XA');
    await nextTick();
    const pseudo = VAULT_COLORS.map((color) => t(color.descriptor));
    expect(pseudo.every((label) => label.includes('[!!'))).toBe(true);
    expect(picker.findAll('.color-swatch')[0]?.attributes('aria-label')).toBe(
      t(colorMessages.violet)
    );
  });
});

describe('create forms render descriptors and switch live', () => {
  it('renders NewAccountForm labels, placeholders, upload copy and strength live', async () => {
    const wrapper = mount(NewAccountForm);
    await settle();

    expect(wrapper.get('header h2').text()).toBe('New Account');
    expect(wrapper.get('.icon-hint').text()).toBe('Click icon to upload image');
    expect(wrapper.get('[role="button"]').attributes('aria-label')).toBe(
      'Click to upload account icon'
    );
    expect(wrapper.findAll('footer button').map((button) => button.text())).toEqual([
      'Cancel',
      'Create'
    ]);
    expect(wrapper.get('.select-field h2').text()).toBe('vault');
    expect(fieldByLabel(wrapper, 'display name').get('input').attributes('placeholder')).toBe(
      'Display Name'
    );
    expect(fieldByLabel(wrapper, 'username').get('input').attributes('placeholder')).toBe(
      'Username'
    );
    expect(fieldByLabel(wrapper, 'email').get('input').attributes('placeholder')).toBe(
      'email@example.com'
    );
    expect(fieldByLabel(wrapper, 'password').get('input').attributes('placeholder')).toBe(
      'No Value'
    );

    await fieldByLabel(wrapper, 'password').get('input').setValue('secret');
    await settle();
    expect(wrapper.get('.password-strength').text()).toBe('Good');

    await setLocale('en-XA');
    await nextTick();

    expect(wrapper.get('header h2').text()).toBe(t(formMessages.newAccountTitle));
    expect(wrapper.get('.icon-hint').text()).toBe(t(actionMessages.uploadIconHint));
    expect(wrapper.get('[role="button"]').attributes('aria-label')).toBe(
      t(actionMessages.uploadAccountIcon)
    );
    expect(wrapper.findAll('footer button').map((button) => button.text())).toEqual([
      t(commonMessages.cancel),
      t(commonMessages.create)
    ]);
    expect(wrapper.get('.select-field h2').text()).toBe(t(fieldMessages.vault));
    expect(
      fieldByLabel(wrapper, t(fieldMessages.displayName)).get('input').attributes('placeholder')
    ).toBe(t(fieldMessages.displayNamePlaceholder));
    expect(
      fieldByLabel(wrapper, t(fieldMessages.username)).get('input').attributes('placeholder')
    ).toBe(t(fieldMessages.usernamePlaceholder));
    expect(
      fieldByLabel(wrapper, t(fieldMessages.email)).get('input').attributes('placeholder')
    ).toBe(t(fieldMessages.emailPlaceholder));
    expect(
      fieldByLabel(wrapper, t(fieldMessages.password)).get('input').attributes('placeholder')
    ).toBe(t(commonMessages.noValue));
    expect(wrapper.get('.password-strength').text()).toBe(t(strengthMessages.good));
    expect(wrapper.text()).toContain('[!!');
  });

  it('renders NewCardForm labels, placeholders and upload copy live', async () => {
    const wrapper = mount(NewCardForm);
    await settle();

    expect(wrapper.get('header h2').text()).toBe('New Card');
    expect(wrapper.get('.icon-hint').text()).toBe('Click icon to upload image');
    expect(wrapper.get('[role="button"]').attributes('aria-label')).toBe(
      'Click to upload card icon'
    );
    expect(wrapper.get('.select-field h2').text()).toBe('vault');
    expect(fieldByLabel(wrapper, 'cardholder name').get('input').attributes('placeholder')).toBe(
      'Name on card'
    );
    expect(fieldByLabel(wrapper, 'brand').get('input').attributes('placeholder')).toBe(
      'e.g. Visa'
    );
    expect(fieldByLabel(wrapper, 'expiry month').get('input').attributes('placeholder')).toBe(
      'e.g. 07'
    );
    expect(fieldByLabel(wrapper, 'expiry year').get('input').attributes('placeholder')).toBe(
      'e.g. 2030'
    );
    for (const label of ['card number', 'security code', 'pin']) {
      expect(fieldByLabel(wrapper, label).get('input').attributes('placeholder')).toBe(
        'No Value'
      );
    }
    expect(wrapper.findAll('footer button').map((button) => button.text())).toEqual([
      'Cancel',
      'Create'
    ]);

    await setLocale('en-XA');
    await nextTick();

    expect(wrapper.get('header h2').text()).toBe(t(formMessages.newCardTitle));
    expect(wrapper.get('.icon-hint').text()).toBe(t(actionMessages.uploadIconHint));
    expect(wrapper.get('[role="button"]').attributes('aria-label')).toBe(
      t(actionMessages.uploadCardIcon)
    );
    expect(
      fieldByLabel(wrapper, t(fieldMessages.cardholderName)).get('input').attributes('placeholder')
    ).toBe(t(fieldMessages.cardholderNamePlaceholder));
    expect(
      fieldByLabel(wrapper, t(fieldMessages.brand)).get('input').attributes('placeholder')
    ).toBe(t(fieldMessages.brandPlaceholder));
    expect(
      fieldByLabel(wrapper, t(fieldMessages.expiryMonth)).get('input').attributes('placeholder')
    ).toBe(t(fieldMessages.expiryMonthPlaceholder));
    expect(
      fieldByLabel(wrapper, t(fieldMessages.expiryYear)).get('input').attributes('placeholder')
    ).toBe(t(fieldMessages.expiryYearPlaceholder));
    expect(
      fieldByLabel(wrapper, t(fieldMessages.cardNumber)).get('input').attributes('placeholder')
    ).toBe(t(commonMessages.noValue));
    expect(wrapper.text()).toContain('[!!');
  });

  it('renders NewIdentityForm labels, placeholders and upload copy live', async () => {
    const wrapper = mount(NewIdentityForm);
    await settle();

    expect(wrapper.get('header h2').text()).toBe('New Identity');
    expect(wrapper.get('.icon-hint').text()).toBe('Click icon to upload image');
    expect(wrapper.get('[role="button"]').attributes('aria-label')).toBe(
      'Click to upload identity icon'
    );
    expect(wrapper.get('.select-field h2').text()).toBe('vault');
    expect(fieldByLabel(wrapper, 'full name').get('input').attributes('placeholder')).toBe(
      'Full Name'
    );
    expect(fieldByLabel(wrapper, 'email').get('input').attributes('placeholder')).toBe(
      'email@example.com'
    );
    expect(fieldByLabel(wrapper, 'phone').get('input').attributes('placeholder')).toBe(
      '+1 555 0000'
    );
    expect(
      fieldByLabel(wrapper, 'address line 1').get('input').attributes('placeholder')
    ).toBe('Street Address');
    expect(
      fieldByLabel(wrapper, 'address line 2').get('input').attributes('placeholder')
    ).toBe('Apartment, suite, unit\u2026');
    expect(fieldByLabel(wrapper, 'city').get('input').attributes('placeholder')).toBe('City');
    expect(fieldByLabel(wrapper, 'postal code').get('input').attributes('placeholder')).toBe(
      'Postal Code'
    );
    expect(fieldByLabel(wrapper, 'country').get('input').attributes('placeholder')).toBe(
      'Country'
    );
    expect(wrapper.findAll('footer button').map((button) => button.text())).toEqual([
      'Cancel',
      'Create'
    ]);

    await setLocale('en-XA');
    await nextTick();

    expect(wrapper.get('header h2').text()).toBe(t(formMessages.newIdentityTitle));
    expect(wrapper.get('.icon-hint').text()).toBe(t(actionMessages.uploadIconHint));
    expect(wrapper.get('[role="button"]').attributes('aria-label')).toBe(
      t(actionMessages.uploadIdentityIcon)
    );
    expect(
      fieldByLabel(wrapper, t(fieldMessages.fullName)).get('input').attributes('placeholder')
    ).toBe(t(fieldMessages.fullNamePlaceholder));
    expect(
      fieldByLabel(wrapper, t(fieldMessages.phone)).get('input').attributes('placeholder')
    ).toBe(t(fieldMessages.phonePlaceholder));
    expect(
      fieldByLabel(wrapper, t(fieldMessages.addressLine1)).get('input').attributes('placeholder')
    ).toBe(t(fieldMessages.addressLine1Placeholder));
    expect(
      fieldByLabel(wrapper, t(fieldMessages.addressLine2)).get('input').attributes('placeholder')
    ).toBe(t(fieldMessages.addressLine2Placeholder));
    expect(
      fieldByLabel(wrapper, t(fieldMessages.city)).get('input').attributes('placeholder')
    ).toBe(t(fieldMessages.cityPlaceholder));
    expect(
      fieldByLabel(wrapper, t(fieldMessages.postalCode)).get('input').attributes('placeholder')
    ).toBe(t(fieldMessages.postalCodePlaceholder));
    expect(
      fieldByLabel(wrapper, t(fieldMessages.country)).get('input').attributes('placeholder')
    ).toBe(t(fieldMessages.countryPlaceholder));
    expect(wrapper.text()).toContain('[!!');
  });

  it('renders NewNoteForm labels, placeholders and upload copy live', async () => {
    const wrapper = mount(NewNoteForm);
    await settle();

    expect(wrapper.get('header h2').text()).toBe('New Note');
    expect(wrapper.get('.icon-hint').text()).toBe('Click icon to upload image');
    expect(wrapper.get('[role="button"]').attributes('aria-label')).toBe(
      'Click to upload note icon'
    );
    expect(wrapper.get('.select-field h2').text()).toBe('vault');
    expect(fieldByLabel(wrapper, 'title').get('input').attributes('placeholder')).toBe('Title');
    expect(wrapper.get('textarea').attributes('placeholder')).toBe('Start typing\u2026');
    expect(wrapper.get('.body-field .field-meta h2').text()).toBe('body');
    expect(wrapper.findAll('footer button').map((button) => button.text())).toEqual([
      'Cancel',
      'Create'
    ]);

    await setLocale('en-XA');
    await nextTick();

    expect(wrapper.get('header h2').text()).toBe(t(formMessages.newNoteTitle));
    expect(wrapper.get('.icon-hint').text()).toBe(t(actionMessages.uploadIconHint));
    expect(wrapper.get('[role="button"]').attributes('aria-label')).toBe(
      t(actionMessages.uploadNoteIcon)
    );
    expect(
      fieldByLabel(wrapper, t(fieldMessages.title)).get('input').attributes('placeholder')
    ).toBe(t(fieldMessages.titlePlaceholder));
    expect(wrapper.get('textarea').attributes('placeholder')).toBe(
      t(fieldMessages.bodyPlaceholder)
    );
    expect(wrapper.get('.body-field .field-meta h2').text()).toBe(t(fieldMessages.body));
    expect(wrapper.text()).toContain('[!!');
  });
});

describe('edit forms render descriptors and switch live', () => {
  it('renders AccountEdit labels, strength, warning and actions live', async () => {
    useAppStore().state.activeItem = accountItem() as never;
    const wrapper = mount(AccountEdit);
    await settle();
    await settle();

    expect(wrapper.get('.editmode-label').text()).toBe('Editing');
    expect(wrapper.findAll('header button').map((button) => button.text())).toEqual([
      'Cancel',
      'Save'
    ]);
    expect(wrapper.get('[role="button"]').attributes('aria-label')).toBe(
      'Click to upload account icon'
    );
    expect(fieldByLabel(wrapper, 'display name').get('input').attributes('placeholder')).toBe(
      'No Value'
    );
    expect(fieldByLabel(wrapper, 'username').get('input').attributes('placeholder')).toBe(
      'No Value'
    );
    expect(fieldByLabel(wrapper, 'email').get('input').attributes('placeholder')).toBe(
      'No Value'
    );
    expect(wrapper.get('.password-strength').text()).toBe('Good');
    expect(wrapper.get('.tags-section h2').text()).toBe('tags');
    expect(wrapper.get('.timestamp-section').text()).toContain('Last edited');
    expect(wrapper.get('.timestamp-section').text()).toMatch(/\u2068.+\u2069/);

    await setLocale('en-XA');
    await nextTick();

    expect(wrapper.get('.editmode-label').text()).toBe(t(commonMessages.editing));
    expect(wrapper.findAll('header button').map((button) => button.text())).toEqual([
      t(commonMessages.cancel),
      t(commonMessages.save)
    ]);
    expect(wrapper.get('[role="button"]').attributes('aria-label')).toBe(
      t(actionMessages.uploadAccountIcon)
    );
    expect(
      fieldByLabel(wrapper, t(fieldMessages.displayName)).get('input').attributes('placeholder')
    ).toBe(t(commonMessages.noValue));
    expect(
      fieldByLabel(wrapper, t(fieldMessages.username)).get('input').attributes('placeholder')
    ).toBe(t(commonMessages.noValue));
    expect(
      fieldByLabel(wrapper, t(fieldMessages.email)).get('input').attributes('placeholder')
    ).toBe(t(commonMessages.noValue));
    expect(wrapper.get('.password-strength').text()).toBe(t(strengthMessages.good));
    expect(wrapper.get('.tags-section h2').text()).toBe(t(fieldMessages.tags));
    expect(wrapper.get('.timestamp-section').text()).toContain('[!!');
  });

  it('renders the AccountEdit password fetch warning from a descriptor', async () => {
    mockedInvoke.mockImplementation(async (command: string) => {
      if (command === 'get_item_secret') {
        throw { code: 'vault.not_found', params: {} };
      }
      return [];
    });
    useAppStore().state.activeItem = accountItem() as never;
    const wrapper = mount(AccountEdit);
    await settle();

    expect(wrapper.get('.password-fetch-error').text()).toBe(
      "Couldn't load the stored password \u2014 password changes were not saved."
    );

    await setLocale('en-XA');
    await nextTick();
    expect(wrapper.get('.password-fetch-error').text()).toBe(
      t(formMessages.passwordFetchFailed)
    );
  });

  it('renders CardEdit labels, placeholders, tags and timestamp live', async () => {
    useAppStore().state.activeItem = cardItem() as never;
    const wrapper = mount(CardEdit);
    await settle();

    expect(wrapper.get('.editmode-label').text()).toBe('Editing');
    expect(wrapper.findAll('header button').map((button) => button.text())).toEqual([
      'Cancel',
      'Save'
    ]);
    expect(wrapper.get('[role="button"]').attributes('aria-label')).toBe(
      'Click to upload card icon'
    );
    expect(fieldByLabel(wrapper, 'cardholder name').get('input').attributes('placeholder')).toBe(
      'Name on card'
    );
    expect(fieldByLabel(wrapper, 'brand').get('input').attributes('placeholder')).toBe(
      'e.g. Visa'
    );
    expect(fieldByLabel(wrapper, 'expiry month').get('input').attributes('placeholder')).toBe(
      'e.g. 07'
    );
    expect(fieldByLabel(wrapper, 'expiry year').get('input').attributes('placeholder')).toBe(
      'e.g. 2030'
    );
    for (const label of ['card number', 'security code', 'pin']) {
      expect(fieldByLabel(wrapper, label).get('input').attributes('placeholder')).toBe(
        'No Value'
      );
    }
    expect(wrapper.get('.tags-section h2').text()).toBe('tags');
    expect(wrapper.get('.timestamp-section').text()).toContain('Last edited');
    expect(wrapper.get('.timestamp-section').text()).toMatch(/\u2068.+\u2069/);

    await setLocale('en-XA');
    await nextTick();

    expect(wrapper.get('.editmode-label').text()).toBe(t(commonMessages.editing));
    expect(wrapper.findAll('header button').map((button) => button.text())).toEqual([
      t(commonMessages.cancel),
      t(commonMessages.save)
    ]);
    expect(wrapper.get('[role="button"]').attributes('aria-label')).toBe(
      t(actionMessages.uploadCardIcon)
    );
    expect(
      fieldByLabel(wrapper, t(fieldMessages.cardholderName)).get('input').attributes('placeholder')
    ).toBe(t(fieldMessages.cardholderNamePlaceholder));
    expect(
      fieldByLabel(wrapper, t(fieldMessages.cardNumber)).get('input').attributes('placeholder')
    ).toBe(t(commonMessages.noValue));
    expect(wrapper.get('.tags-section h2').text()).toBe(t(fieldMessages.tags));
    expect(wrapper.get('.timestamp-section').text()).toContain('[!!');
  });

  it('renders IdentityEdit labels, placeholders, tags and timestamp live', async () => {
    useAppStore().state.activeItem = identityItem() as never;
    const wrapper = mount(IdentityEdit);
    await settle();

    expect(wrapper.get('.editmode-label').text()).toBe('Editing');
    expect(wrapper.findAll('header button').map((button) => button.text())).toEqual([
      'Cancel',
      'Save'
    ]);
    expect(wrapper.get('[role="button"]').attributes('aria-label')).toBe(
      'Click to upload identity icon'
    );
    expect(fieldByLabel(wrapper, 'full name').get('input').attributes('placeholder')).toBe(
      'Full Name'
    );
    expect(fieldByLabel(wrapper, 'email').get('input').attributes('placeholder')).toBe(
      'email@example.com'
    );
    expect(fieldByLabel(wrapper, 'phone').get('input').attributes('placeholder')).toBe(
      '+1 555 0000'
    );
    expect(
      fieldByLabel(wrapper, 'address line 1').get('input').attributes('placeholder')
    ).toBe('Street Address');
    expect(
      fieldByLabel(wrapper, 'address line 2').get('input').attributes('placeholder')
    ).toBe('Apartment, suite, unit\u2026');
    expect(fieldByLabel(wrapper, 'city').get('input').attributes('placeholder')).toBe('City');
    expect(fieldByLabel(wrapper, 'postal code').get('input').attributes('placeholder')).toBe(
      'Postal Code'
    );
    expect(fieldByLabel(wrapper, 'country').get('input').attributes('placeholder')).toBe(
      'Country'
    );
    expect(wrapper.get('.tags-section h2').text()).toBe('tags');
    expect(wrapper.get('.timestamp-section').text()).toContain('Last edited');
    expect(wrapper.get('.timestamp-section').text()).toMatch(/\u2068.+\u2069/);

    await setLocale('en-XA');
    await nextTick();

    expect(wrapper.get('.editmode-label').text()).toBe(t(commonMessages.editing));
    expect(wrapper.get('[role="button"]').attributes('aria-label')).toBe(
      t(actionMessages.uploadIdentityIcon)
    );
    expect(
      fieldByLabel(wrapper, t(fieldMessages.fullName)).get('input').attributes('placeholder')
    ).toBe(t(fieldMessages.fullNamePlaceholder));
    expect(
      fieldByLabel(wrapper, t(fieldMessages.phone)).get('input').attributes('placeholder')
    ).toBe(t(fieldMessages.phonePlaceholder));
    expect(
      fieldByLabel(wrapper, t(fieldMessages.addressLine2)).get('input').attributes('placeholder')
    ).toBe(t(fieldMessages.addressLine2Placeholder));
    expect(wrapper.get('.tags-section h2').text()).toBe(t(fieldMessages.tags));
    expect(wrapper.get('.timestamp-section').text()).toContain('[!!');
  });

  it('renders NoteEdit labels, placeholders, tags and timestamp live', async () => {
    useAppStore().state.activeItem = noteItem() as never;
    const wrapper = mount(NoteEdit);
    await settle();

    expect(wrapper.get('.editmode-label').text()).toBe('Editing');
    expect(wrapper.findAll('header button').map((button) => button.text())).toEqual([
      'Cancel',
      'Save'
    ]);
    expect(wrapper.get('[role="button"]').attributes('aria-label')).toBe(
      'Click to upload note icon'
    );
    expect(fieldByLabel(wrapper, 'title').get('input').attributes('placeholder')).toBe(
      'No Value'
    );
    expect(wrapper.get('.body-field .field-meta h2').text()).toBe('body');
    expect(wrapper.get('textarea').attributes('placeholder')).toBe('No Value');
    expect(wrapper.get('.tags-section h2').text()).toBe('tags');
    expect(wrapper.get('.timestamp-section').text()).toContain('Last edited');
    expect(wrapper.get('.timestamp-section').text()).toMatch(/\u2068.+\u2069/);

    await setLocale('en-XA');
    await nextTick();

    expect(wrapper.get('.editmode-label').text()).toBe(t(commonMessages.editing));
    expect(wrapper.findAll('header button').map((button) => button.text())).toEqual([
      t(commonMessages.cancel),
      t(commonMessages.save)
    ]);
    expect(wrapper.get('[role="button"]').attributes('aria-label')).toBe(
      t(actionMessages.uploadNoteIcon)
    );
    expect(
      fieldByLabel(wrapper, t(fieldMessages.title)).get('input').attributes('placeholder')
    ).toBe(t(commonMessages.noValue));
    expect(wrapper.get('.body-field .field-meta h2').text()).toBe(t(fieldMessages.body));
    expect(wrapper.get('textarea').attributes('placeholder')).toBe(t(commonMessages.noValue));
    expect(wrapper.get('.tags-section h2').text()).toBe(t(fieldMessages.tags));
    expect(wrapper.get('.timestamp-section').text()).toContain('[!!');
  });

  it('renders localized empty-state copy for every edit form', async () => {
    useAppStore().state.activeItem = null;
    const cases = [
      [AccountEdit, itemsMessages.accountNotFound, 'No account found.'],
      [CardEdit, itemsMessages.cardNotFound, 'No card found.'],
      [IdentityEdit, itemsMessages.identityNotFound, 'No identity found.'],
      [NoteEdit, itemsMessages.noteNotFound, 'No note found.']
    ] as const;

    for (const [component, descriptor, english] of cases) {
      const wrapper = mount(component);
      await settle();
      expect(wrapper.get('.wrapper').text()).toBe(english);

      await setLocale('en-XA');
      await nextTick();
      expect(wrapper.get('.wrapper').text()).toBe(t(descriptor));
      await setLocale('en-GB');
      await nextTick();
    }
  });
});

describe('image upload failures use local error codes and localized messages', () => {
  const fileOf = (type: string, size: number) => ({ type, size }) as File;

  it('rejects uploads with local ApiError codes that render through tError', async () => {
    await expect(
      processImageToBase64(fileOf('image/svg+xml', 10))
    ).rejects.toEqual(apiError('file.not_image'));
    await expect(processImageToBase64(fileOf('image/png', 0))).rejects.toEqual(
      apiError('file.empty')
    );
    await expect(
      processImageToBase64(fileOf('image/png', MAX_UPLOAD_BYTES + 1))
    ).rejects.toEqual(apiError('file.too_large', { max: MAX_UPLOAD_BYTES }));

    const cases = [
      ['file.not_image', apiError('file.not_image'), 'Unsupported image format. Use PNG, JPEG or WebP.'],
      ['file.empty', apiError('file.empty'), 'Image file is empty.'],
      [
        'file.too_large',
        apiError('file.too_large', { max: MAX_UPLOAD_BYTES }),
        `Image file is too large. The maximum is ${MAX_UPLOAD_BYTES} bytes.`
      ],
      ['file.read_failed', apiError('file.read_failed'), 'Failed to read file.'],
      ['image.decode_failed', apiError('image.decode_failed'), 'Failed to load image.'],
      [
        'image.context_unavailable',
        apiError('image.context_unavailable'),
        'Failed to get canvas context.'
      ]
    ] as const;

    for (const [, error, english] of cases) {
      expect(tError(error)).toBe(english);
    }

    await setLocale('en-XA');
    await nextTick();
    for (const [, error, english] of cases) {
      expect(tError(error)).not.toBe(english);
      expect(tError(error)).toContain('[!!');
    }
  });

  it('throws local codes for read, decode and canvas failures', async () => {
    try {
      class FailingReader {
        onload: ((event: { target: FailingReader }) => void) | null = null;
        onerror: (() => void) | null = null;
        result: string | null = null;
        readAsDataURL() {
          queueMicrotask(() => this.onerror?.());
        }
      }
      vi.stubGlobal('FileReader', FailingReader);
      await expect(
        processImageToBase64(fileOf('image/png', 10))
      ).rejects.toEqual(apiError('file.read_failed'));

      class SourceReader {
        onload: ((event: { target: SourceReader }) => void) | null = null;
        onerror: (() => void) | null = null;
        result: string | null = 'data:image/png;base64,source';
        readAsDataURL() {
          queueMicrotask(() => this.onload?.({ target: this }));
        }
      }
      class DecodeFailImage {
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_value: string) {
          queueMicrotask(() => this.onerror?.());
        }
      }
      vi.stubGlobal('FileReader', SourceReader);
      vi.stubGlobal('Image', DecodeFailImage);
      await expect(
        processImageToBase64(fileOf('image/png', 10))
      ).rejects.toEqual(apiError('image.decode_failed'));

      class DecodeOkImage {
        width = 10;
        height = 10;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_value: string) {
          queueMicrotask(() => this.onload?.());
        }
      }
      vi.stubGlobal('Image', DecodeOkImage);
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
      await expect(
        processImageToBase64(fileOf('image/png', 10))
      ).rejects.toEqual(apiError('image.context_unavailable'));
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });

  it('renders an image-upload failure through the error banner and switches live', async () => {
    useErrorStore().clear();
    useErrorStore().set(apiError('file.not_image'));
    const wrapper = mount(ErrorBanner);

    expect(wrapper.get('.error-banner__message').text()).toBe(
      'Unsupported image format. Use PNG, JPEG or WebP.'
    );

    await setLocale('en-XA');
    await nextTick();
    expect(wrapper.get('.error-banner__message').text()).toBe(
      tError(apiError('file.not_image'))
    );
    expect(wrapper.get('.error-banner__message').text()).toContain('[!!');
    useErrorStore().clear();
  });
});

describe('slice static checks', () => {
  const sliceFiles = [
    'src/components/ui/NewAccountForm.vue',
    'src/components/ui/NewCardForm.vue',
    'src/components/ui/NewIdentityForm.vue',
    'src/components/ui/NewNoteForm.vue',
    'src/components/ui/NewItemModal.vue',
    'src/components/ui/AlertModal.vue',
    'src/components/ui/ItemField.vue',
    'src/components/ui/Input.vue',
    'src/components/ui/ColorPicker.vue',
    'src/components/ui/IconUpload.vue',
    'src/components/panel/AccountEdit.vue',
    'src/components/panel/CardEdit.vue',
    'src/components/panel/IdentityEdit.vue',
    'src/components/panel/NoteEdit.vue',
    'src/util/constants.ts',
    'src/util/imageUpload.ts'
  ];

  function walk(node: any, visit: (node: any) => void) {
    visit(node);
    if (Array.isArray(node.children)) {
      for (const child of node.children) walk(child, visit);
    }
  }

  it('has no static template text or text attributes outside descriptors', () => {
    for (const relative of sliceFiles.filter((file) => file.endsWith('.vue'))) {
      const source = readFileSync(join(process.cwd(), relative), 'utf8');
      const start = source.indexOf('<template>');
      const end = source.lastIndexOf('</template>');
      expect(start).toBeGreaterThanOrEqual(0);
      expect(end).toBeGreaterThan(start);
      const template = source.slice(start + '<template>'.length, end);
      const ast = parse(template);

      walk(ast, (node) => {
        if (node.type === 2) {
          const text = String(node.content ?? '').trim();
          if (/[A-Za-z]/.test(text) && !text.includes('{{')) {
            throw new Error(`${relative} has static template text: ${JSON.stringify(text)}`);
          }
        }
        if (node.type === 1 && Array.isArray(node.props)) {
          for (const prop of node.props) {
            if (prop.type !== 6) continue;
            const name = String(prop.name);
            const value = String(prop.value?.content ?? '').trim();
            if (!value) continue;
            if (
              ['aria-label', 'placeholder', 'title', 'alt', 'label', 'hint'].includes(name) &&
              /[A-Za-z]/.test(value)
            ) {
              throw new Error(`${relative} has hardcoded ${name}: ${JSON.stringify(value)}`);
            }
          }
        }
      });
    }
  });

  it('has no known hardcoded copy in the slice', () => {
    const forbidden = [
      'New Account',
      'New Card',
      'New Note',
      'New Identity',
      'Click to upload account icon',
      'Click to upload card icon',
      'Click to upload note icon',
      'Click to upload identity icon',
      'Click icon to upload image',
      'No account found.',
      'No card found.',
      'No note found.',
      'No identity found.',
      "Couldn't load the stored password",
      'Last edited',
      'No Value',
      'Display Name',
      'Username',
      'email@example.com',
      'Name on card',
      'e.g. Visa',
      'e.g. 07',
      'e.g. 2030',
      'Full Name',
      '+1 555 0000',
      'Street Address',
      'Apartment, suite, unit',
      'Postal Code',
      'Start typing',
      'Untitled',
      'Very Weak',
      'Excellent',
      'Violet',
      'Slate',
      'Cancel',
      'Create',
      'Editing'
    ];
    for (const relative of sliceFiles) {
      const source = readFileSync(join(process.cwd(), relative), 'utf8');
      for (const copy of forbidden) {
        if (
          source.includes(`'${copy}'`) ||
          source.includes(`"${copy}"`) ||
          source.includes(`>${copy}<`)
        ) {
          throw new Error(`${relative} still contains hardcoded copy: ${copy}`);
        }
      }
    }
  });

  it('keeps constants descriptor-backed and upload failures API errors only', () => {
    const constants = readFileSync(join(process.cwd(), 'src/util/constants.ts'), 'utf8');
    expect(constants).toContain('strengthMessages.');
    expect(constants).toContain('colorMessages.');
    for (const literal of [
      'Very Weak',
      'Weak',
      'Fair',
      'Good',
      'Excellent',
      'Violet',
      'Blue',
      'Green',
      'Amber',
      'Red',
      'Pink',
      'Cyan',
      'Slate'
    ]) {
      expect(constants).not.toContain(`'${literal}'`);
      expect(constants).not.toContain(`"${literal}"`);
    }

    const upload = readFileSync(join(process.cwd(), 'src/util/imageUpload.ts'), 'utf8');
    expect(upload).not.toMatch(/\bnew Error\s*\(/);
    expect(upload).not.toMatch(/\bString\s*\(\s*e\s*\)/);
    for (const code of [
      'file.not_image',
      'file.empty',
      'file.too_large',
      'file.read_failed',
      'image.decode_failed',
      'image.context_unavailable'
    ]) {
      expect(upload).toContain(`'${code}'`);
    }
    for (const relative of sliceFiles) {
      const source = readFileSync(join(process.cwd(), relative), 'utf8');
      expect(source).not.toMatch(/\bString\s*\(\s*e\s*\)/);
    }
  });
});
