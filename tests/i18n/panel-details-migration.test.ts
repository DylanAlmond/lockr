import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, nextTick, type Component } from 'vue';
import { parse } from '@vue/compiler-dom';
import ItemPanel from '../../src/components/panel/ItemPanel.vue';
import AccountDetails from '../../src/components/panel/AccountDetails.vue';
import CardDetails from '../../src/components/panel/CardDetails.vue';
import IdentityDetails from '../../src/components/panel/IdentityDetails.vue';
import NoteDetails from '../../src/components/panel/NoteDetails.vue';
import {
  actionMessages,
  clearStoredLocale,
  commonMessages,
  fieldMessages,
  isolate,
  itemsMessages,
  kindMessages,
  modalMessages,
  setLocale,
  strengthMessages,
  t
} from '../../src/i18n';
import type { SafeItem } from '../../src/types';

const fixtures = vi.hoisted(() => ({
  state: {
    activeItem: null as SafeItem | null,
    mutationCount: 0,
    vaultMutationCount: 0
  },
  route: {
    name: 'vault',
    path: '/vault/v1',
    params: {} as Record<string, string | undefined>,
    query: {}
  },
  vault: { id: 'v1', name: 'Personal', color: '#6240BF' },
  entropy: {
    guesses: 1_000_000,
    guesses_log10: 6,
    crack_times: { guesses: {} },
    score: 3,
    feedback: null,
    sequence: [],
    calc_time: { secs: 0, nanos: 0 }
  },
  openModal: vi.fn()
}));

vi.mock('vue-router', () => ({
  useRoute: () => fixtures.route,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() })
}));

vi.mock('../../src/composables/useVault.ts', () => ({
  useVault: () => ({
    getAllItems: vi.fn(async () => []),
    getItemSecret: vi.fn(async () => null),
    getItemPasswordStrength: vi.fn(async () => fixtures.entropy),
    getVaultById: vi.fn(async () => fixtures.vault),
    copyItemSecret: vi.fn(async () => true)
  })
}));

vi.mock('../../src/stores/appStore.ts', () => ({
  default: () => ({
    state: fixtures.state,
    setActiveItem: vi.fn(),
    updateActiveItem: vi.fn(async () => true),
    deleteActiveItem: vi.fn(async () => true)
  })
}));

vi.mock('../../src/composables/useModal.ts', () => ({
  useModal: () => ({ openModal: fixtures.openModal })
}));

const updatedAt = new Date(2026, 11, 6, 15, 4, 5).toISOString();

const accountItem = (overrides: Partial<SafeItem> = {}): SafeItem =>
  ({
    kind: 'account',
    id: 'a1',
    vault_id: 'v1',
    display_name: 'Ada Lovelace',
    username: 'ada',
    email: 'ada@example.com',
    favourite: false,
    tags: ['work', 'Persönlich'],
    icon: null,
    color: '#6240BF',
    created_at: updatedAt,
    updated_at: updatedAt,
    ...overrides
  }) as SafeItem;

const cardItem = (overrides: Partial<SafeItem> = {}): SafeItem =>
  ({
    kind: 'card',
    id: 'c1',
    vault_id: 'v1',
    display_name: 'Travel Card',
    favourite: false,
    tags: ['travel', 'Privat'],
    icon: null,
    color: '#6240BF',
    created_at: updatedAt,
    updated_at: updatedAt,
    cardholder_name: 'Ada Lovelace',
    brand: 'Visa',
    expiry_month: 7,
    expiry_year: 2030,
    card_number_last4: '1234',
    secrets_present: ['card_number', 'security_code', 'pin'],
    ...overrides
  }) as SafeItem;

const identityItem = (overrides: Partial<SafeItem> = {}): SafeItem =>
  ({
    kind: 'identity',
    id: 'i1',
    vault_id: 'v1',
    display_name: 'Ada Identity',
    favourite: false,
    tags: ['home', 'Zuhause'],
    icon: null,
    color: '#6240BF',
    created_at: updatedAt,
    updated_at: updatedAt,
    full_name: 'Ada Lovelace',
    email: 'ada@example.com',
    phone: '+44 20 7946 0958',
    address_line1: '12 St James Square',
    address_line2: 'Flat 4',
    city: 'London',
    postal_code: 'SW1Y 4LB',
    country: 'United Kingdom',
    ...overrides
  }) as SafeItem;

const noteItem = (overrides: Partial<SafeItem> = {}): SafeItem =>
  ({
    kind: 'note',
    id: 'n1',
    vault_id: 'v1',
    display_name: 'Recovery Notes',
    favourite: false,
    tags: ['recovery', 'Notizen'],
    icon: null,
    color: '#6240BF',
    created_at: updatedAt,
    updated_at: updatedAt,
    title: 'Recovery Notes',
    body: 'Line one\nLine two with café details',
    ...overrides
  }) as SafeItem;

const DropdownStub = defineComponent({
  name: 'DropdownStub',
  props: { list: { type: Array, default: () => [] } },
  setup(props, { slots }) {
    return () =>
      h('div', { class: 'dropdown-stub' }, [
        slots.trigger
          ? slots.trigger({ triggerProps: {} })
          : null,
        h(
          'ul',
          (props.list as Array<{ label: string; onSelect?: () => void }>).map((item, index) =>
            h(
              'li',
              { key: index },
              [
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'dropdown-stub-item',
                    onClick: () => item.onSelect?.()
                  },
                  item.label
                )
              ]
            )
          )
        )
      ]);
  }
});

const detailsStubs = {
  Dropdown: DropdownStub
};

async function settle() {
  await flushPromises();
  await nextTick();
}

async function mountDetails(component: Component) {
  const wrapper = mount(component, {
    global: { stubs: detailsStubs }
  });
  await settle();
  return wrapper;
}

beforeEach(async () => {
  clearStoredLocale();
  await setLocale('en-GB');
  vi.clearAllMocks();
  fixtures.state.activeItem = null;
  fixtures.route.params = {};
  fixtures.openModal.mockReset();
});

afterEach(async () => {
  await setLocale('en-GB');
  await nextTick();
  clearStoredLocale();
  fixtures.state.activeItem = null;
});

describe('item panel empty state', () => {
  it('renders the panel prompt from descriptors and switches live', async () => {
    const wrapper = await mountDetails(ItemPanel);
    expect(wrapper.get('.empty-panel').text()).toBe('Select an item to view details');

    await setLocale('en-XA');
    await nextTick();
    expect(wrapper.get('.empty-panel').text()).toBe(
      t(itemsMessages.selectItemPrompt)
    );
    expect(wrapper.get('.empty-panel').text()).toContain('[!!');
  });
});

describe('account details surface', () => {
  it('renders localized labels and preserves user content live', async () => {
    fixtures.state.activeItem = accountItem();
    const wrapper = await mountDetails(AccountDetails);

    expect(wrapper.get('.vault-name').text()).toBe('Personal');
    expect(wrapper.get('.display-name').text()).toBe('Ada Lovelace');
    expect(wrapper.findAll('.field-meta h2').map((node) => node.text())).toEqual([
      'username',
      'email',
      'password'
    ]);
    expect(wrapper.get('.tags-section h2').text()).toBe('tags');
    expect(wrapper.findAll('.tag-item span').map((node) => node.text())).toEqual([
      'work',
      'Persönlich'
    ]);
    expect(wrapper.get('.password-strength').text()).toBe('Good');
    expect(wrapper.get('.timestamp-section').text()).toBe(
      t(commonMessages.lastEdited, {
        date: isolate('Sunday, 6 December 2026 at 15:04:05')
      })
    );
    expect(wrapper.get('[aria-label="Favourite"]').exists()).toBe(true);
    expect(wrapper.get(`[aria-label="${isolate('Account')} Menu"]`).exists()).toBe(true);
    expect(wrapper.get('[aria-label="View Password"]').exists()).toBe(true);
    expect(wrapper.get(`[aria-label="Copy ${isolate('username')}"]`).exists()).toBe(true);
    expect(wrapper.findAll('button').map((node) => node.text())).toContain('Edit');
    expect(wrapper.findAll('.dropdown-stub-item').map((node) => node.text())).toEqual([
      'Move to Vault',
      `Delete ${isolate('Account')}`
    ]);

    await setLocale('en-XA');
    await nextTick();

    expect(wrapper.findAll('.field-meta h2').map((node) => node.text())).toEqual([
      t(fieldMessages.username),
      t(fieldMessages.email),
      t(fieldMessages.password)
    ]);
    expect(wrapper.get('.tags-section h2').text()).toBe(t(fieldMessages.tags));
    expect(wrapper.get('.password-strength').text()).toBe(t(strengthMessages.good));
    expect(wrapper.get('[aria-label="' + t(actionMessages.favourite) + '"]').exists()).toBe(true);
    expect(
      wrapper
        .get(
          '[aria-label="' +
            t(itemsMessages.kindMenuLabel, { kind: isolate(t(kindMessages.accountName)) }) +
            '"]'
        )
        .exists()
    ).toBe(true);
    expect(
      wrapper
        .get('[aria-label="' + t(actionMessages.viewPassword) + '"]')
        .exists()
    ).toBe(true);
    expect(wrapper.find('.timestamp-section').text()).toBe(
      t(commonMessages.lastEdited, {
        date: isolate('Sunday, December 6, 2026 at 3:04:05 PM')
      })
    );
    expect(wrapper.findAll('.dropdown-stub-item').map((node) => node.text())).toEqual([
      t(actionMessages.moveToVault),
      t(actionMessages.deleteKind, { kind: isolate(t(kindMessages.accountName)) })
    ]);
    for (const text of [
      'Personal',
      'Ada Lovelace',
      'ada',
      'ada@example.com',
      'work',
      'Persönlich'
    ]) {
      expect(wrapper.text()).toContain(text);
    }
  });

  it('localizes the delete confirmation title and body with the user name verbatim', async () => {
    fixtures.state.activeItem = accountItem();
    const wrapper = await mountDetails(AccountDetails);

    await wrapper.findAll('.dropdown-stub-item')[1]?.trigger('click');
    expect(fixtures.openModal).toHaveBeenCalledTimes(1);
    const props = fixtures.openModal.mock.calls[0]?.[1] as Record<string, string>;
    expect(props.title).toBe(`Delete "${isolate('Ada Lovelace')}"`);
    expect(props.message).toBe("Are you sure you want to continue? This can't be undone.");
    expect(props.actionLabel).toBe('Delete');

    await setLocale('en-XA');
    await nextTick();
    await wrapper.findAll('.dropdown-stub-item')[1]?.trigger('click');
    const localized = fixtures.openModal.mock.calls[1]?.[1] as Record<string, string>;
    expect(localized.title).toBe(
      t(modalMessages.deleteTitle, { name: isolate('Ada Lovelace') })
    );
    expect(localized.message).toBe(t(modalMessages.deleteMessage));
    expect(localized.actionLabel).toBe(t(commonMessages.delete));
    expect(localized.title).toContain('Ada Lovelace');
  });
});

describe('card details surface', () => {
  it('renders localized field labels and keeps card values and expiry verbatim', async () => {
    fixtures.state.activeItem = cardItem();
    const wrapper = await mountDetails(CardDetails);

    expect(wrapper.findAll('.field-meta h2').map((node) => node.text())).toEqual([
      'cardholder name',
      'brand',
      'expiry',
      'card number',
      'security code',
      'pin'
    ]);
    expect(wrapper.text()).toContain('07/2030');
    expect(wrapper.text()).toContain('Ada Lovelace');
    expect(wrapper.text()).toContain('Visa');
    expect(wrapper.findAll('.tag-item span').map((node) => node.text())).toEqual([
      'travel',
      'Privat'
    ]);
    expect(wrapper.get('.timestamp-section').text()).toBe(
      t(commonMessages.lastEdited, {
        date: isolate('Sunday, 6 December 2026 at 15:04:05')
      })
    );
    expect(
      wrapper.get(`[aria-label="Toggle ${isolate('card number')} visibility"]`).exists()
    ).toBe(true);
    expect(
      wrapper.get(`[aria-label="Toggle ${isolate('security code')} visibility"]`).exists()
    ).toBe(true);
    expect(wrapper.get(`[aria-label="Toggle ${isolate('pin')} visibility"]`).exists()).toBe(
      true
    );
    expect(wrapper.get(`[aria-label="${isolate('Card')} Menu"]`).exists()).toBe(true);
    expect(wrapper.findAll('.dropdown-stub-item').map((node) => node.text())).toEqual([
      'Move to Vault',
      `Delete ${isolate('Card')}`
    ]);

    await setLocale('en-XA');
    await nextTick();

    expect(wrapper.findAll('.field-meta h2').map((node) => node.text())).toEqual([
      t(fieldMessages.cardholderName),
      t(fieldMessages.brand),
      t(fieldMessages.expiry),
      t(fieldMessages.cardNumber),
      t(fieldMessages.securityCode),
      t(fieldMessages.pin)
    ]);
    expect(
      wrapper
        .get(
          '[aria-label="' +
            t(actionMessages.toggleFieldVisibility, {
              field: isolate(t(fieldMessages.cardNumber))
            }) +
            '"]'
        )
        .exists()
    ).toBe(true);
    expect(wrapper.get('.tags-section h2').text()).toBe(t(fieldMessages.tags));
    expect(wrapper.find('.timestamp-section').text()).toBe(
      t(commonMessages.lastEdited, {
        date: isolate('Sunday, December 6, 2026 at 3:04:05 PM')
      })
    );
    expect(wrapper.findAll('.dropdown-stub-item').map((node) => node.text())).toEqual([
      t(actionMessages.moveToVault),
      t(actionMessages.deleteKind, { kind: isolate(t(kindMessages.cardName)) })
    ]);
    for (const text of [
      'Travel Card',
      'Ada Lovelace',
      'Visa',
      '07/2030',
      'travel',
      'Privat'
    ]) {
      expect(wrapper.text()).toContain(text);
    }
  });

  it('localizes the delete confirmation for a card', async () => {
    fixtures.state.activeItem = cardItem();
    const wrapper = await mountDetails(CardDetails);

    await wrapper.findAll('.dropdown-stub-item')[1]?.trigger('click');
    const props = fixtures.openModal.mock.calls[0]?.[1] as Record<string, string>;
    expect(props.title).toBe(`Delete "${isolate('Travel Card')}"`);
    expect(props.message).toBe("Are you sure you want to continue? This can't be undone.");
    expect(props.actionLabel).toBe('Delete');
  });
});

describe('identity details surface', () => {
  it('renders localized labels with identity fields verbatim and switches live', async () => {
    fixtures.state.activeItem = identityItem();
    const wrapper = await mountDetails(IdentityDetails);

    expect(wrapper.findAll('.field-meta h2').map((node) => node.text())).toEqual([
      'full name',
      'email',
      'phone',
      'address line 1',
      'address line 2',
      'city',
      'postal code',
      'country'
    ]);
    expect(wrapper.get('.display-name').text()).toBe('Ada Identity');
    expect(wrapper.get('.tags-section h2').text()).toBe('tags');
    expect(wrapper.findAll('.tag-item span').map((node) => node.text())).toEqual([
      'home',
      'Zuhause'
    ]);
    expect(wrapper.get('.timestamp-section').text()).toBe(
      t(commonMessages.lastEdited, {
        date: isolate('Sunday, 6 December 2026 at 15:04:05')
      })
    );
    expect(wrapper.get(`[aria-label="${isolate('Identity')} Menu"]`).exists()).toBe(true);
    expect(wrapper.findAll('.dropdown-stub-item').map((node) => node.text())).toEqual([
      'Move to Vault',
      `Delete ${isolate('Identity')}`
    ]);

    await setLocale('en-XA');
    await nextTick();

    expect(wrapper.findAll('.field-meta h2').map((node) => node.text())).toEqual([
      t(fieldMessages.fullName),
      t(fieldMessages.email),
      t(fieldMessages.phone),
      t(fieldMessages.addressLine1),
      t(fieldMessages.addressLine2),
      t(fieldMessages.city),
      t(fieldMessages.postalCode),
      t(fieldMessages.country)
    ]);
    expect(wrapper.get('.tags-section h2').text()).toBe(t(fieldMessages.tags));
    expect(wrapper.find('.timestamp-section').text()).toBe(
      t(commonMessages.lastEdited, {
        date: isolate('Sunday, December 6, 2026 at 3:04:05 PM')
      })
    );
    expect(
      wrapper
        .get(
          '[aria-label="' +
            t(itemsMessages.kindMenuLabel, {
              kind: isolate(t(kindMessages.identityName))
            }) +
            '"]'
        )
        .exists()
    ).toBe(true);
    expect(wrapper.findAll('.dropdown-stub-item').map((node) => node.text())).toEqual([
      t(actionMessages.moveToVault),
      t(actionMessages.deleteKind, { kind: isolate(t(kindMessages.identityName)) })
    ]);
    for (const text of [
      'Ada Identity',
      'Ada Lovelace',
      'ada@example.com',
      '+44 20 7946 0958',
      '12 St James Square',
      'Flat 4',
      'London',
      'SW1Y 4LB',
      'United Kingdom',
      'home',
      'Zuhause'
    ]) {
      expect(wrapper.text()).toContain(text);
    }
  });

  it('localizes the delete confirmation for an identity', async () => {
    fixtures.state.activeItem = identityItem();
    const wrapper = await mountDetails(IdentityDetails);

    await wrapper.findAll('.dropdown-stub-item')[1]?.trigger('click');
    const props = fixtures.openModal.mock.calls[0]?.[1] as Record<string, string>;
    expect(props.title).toBe(`Delete "${isolate('Ada Identity')}"`);
    expect(props.message).toBe("Are you sure you want to continue? This can't be undone.");
    expect(props.actionLabel).toBe('Delete');

    await setLocale('en-XA');
    await nextTick();
    await wrapper.findAll('.dropdown-stub-item')[1]?.trigger('click');
    const localized = fixtures.openModal.mock.calls[1]?.[1] as Record<string, string>;
    expect(localized.title).toBe(
      t(modalMessages.deleteTitle, { name: isolate('Ada Identity') })
    );
    expect(localized.message).toBe(t(modalMessages.deleteMessage));
  });
});

describe('note details surface', () => {
  it('renders localized headings with note content verbatim and switches live', async () => {
    fixtures.state.activeItem = noteItem();
    const wrapper = await mountDetails(NoteDetails);

    expect(wrapper.get('.note-body-section h2').text()).toBe('body');
    expect(wrapper.get('.note-body').element.textContent).toBe(
      'Line one\nLine two with café details'
    );
    expect(wrapper.get('.tags-section h2').text()).toBe('tags');
    expect(wrapper.findAll('.tag-item span').map((node) => node.text())).toEqual([
      'recovery',
      'Notizen'
    ]);
    expect(wrapper.get('.display-name').text()).toBe('Recovery Notes');
    expect(wrapper.get('.timestamp-section').text()).toBe(
      t(commonMessages.lastEdited, {
        date: isolate('Sunday, 6 December 2026 at 15:04:05')
      })
    );
    expect(wrapper.get(`[aria-label="${isolate('Note')} Menu"]`).exists()).toBe(true);
    expect(wrapper.findAll('.dropdown-stub-item').map((node) => node.text())).toEqual([
      'Move to Vault',
      `Delete ${isolate('Note')}`
    ]);

    await setLocale('en-XA');
    await nextTick();

    expect(wrapper.get('.note-body-section h2').text()).toBe(t(fieldMessages.body));
    expect(wrapper.get('.tags-section h2').text()).toBe(t(fieldMessages.tags));
    expect(wrapper.get('.note-body').element.textContent).toBe(
      'Line one\nLine two with café details'
    );
    expect(wrapper.get('.display-name').text()).toBe('Recovery Notes');
    expect(wrapper.find('.timestamp-section').text()).toBe(
      t(commonMessages.lastEdited, {
        date: isolate('Sunday, December 6, 2026 at 3:04:05 PM')
      })
    );
    expect(
      wrapper
        .get(
          '[aria-label="' +
            t(itemsMessages.kindMenuLabel, { kind: isolate(t(kindMessages.noteName)) }) +
            '"]'
        )
        .exists()
    ).toBe(true);
    expect(wrapper.findAll('.dropdown-stub-item').map((node) => node.text())).toEqual([
      t(actionMessages.moveToVault),
      t(actionMessages.deleteKind, { kind: isolate(t(kindMessages.noteName)) })
    ]);
    for (const text of ['Recovery Notes', 'recovery', 'Notizen', 'café details']) {
      expect(wrapper.text()).toContain(text);
    }
  });

  it('localizes the delete confirmation and Untitled fallback for a note', async () => {
    fixtures.state.activeItem = noteItem();
    const wrapper = await mountDetails(NoteDetails);

    await wrapper.findAll('.dropdown-stub-item')[1]?.trigger('click');
    const props = fixtures.openModal.mock.calls[0]?.[1] as Record<string, string>;
    expect(props.title).toBe(`Delete "${isolate('Recovery Notes')}"`);

    fixtures.state.activeItem = noteItem({ display_name: null, title: null });
    const untitled = await mountDetails(NoteDetails);
    expect(untitled.get('.display-name').text()).toBe('Untitled');
    await untitled.findAll('.dropdown-stub-item')[1]?.trigger('click');
    const unnamedProps = fixtures.openModal.mock.calls[1]?.[1] as Record<string, string>;
    expect(unnamedProps.title).toBe(`Delete ${isolate('Note')}`);

    await setLocale('en-XA');
    await nextTick();
    expect(untitled.get('.display-name').text()).toBe(t(commonMessages.untitled));
    await untitled.findAll('.dropdown-stub-item')[1]?.trigger('click');
    const localized = fixtures.openModal.mock.calls[2]?.[1] as Record<string, string>;
    expect(localized.title).toBe(
      t(actionMessages.deleteKind, { kind: isolate(t(kindMessages.noteName)) })
    );
  });
});

describe('list and detail slice static copy guard', () => {
  const sliceFiles = [
    'src/components/panel/ItemList.vue',
    'src/components/panel/ItemPanel.vue',
    'src/components/panel/AccountDetails.vue',
    'src/components/panel/CardDetails.vue',
    'src/components/panel/IdentityDetails.vue',
    'src/components/panel/NoteDetails.vue',
    'src/components/ui/TagList.vue'
  ];

  function walk(node: any, visit: (node: any) => void) {
    visit(node);
    if (Array.isArray(node.children)) {
      for (const child of node.children) walk(child, visit);
    }
  }

  it('has no static template text or hardcoded text attributes outside descriptors', () => {
    for (const relative of sliceFiles) {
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
              ['aria-label', 'placeholder', 'title', 'alt', 'label'].includes(name) &&
              /[A-Za-z]/.test(value)
            ) {
              throw new Error(
                `${relative} has hardcoded ${name}: ${JSON.stringify(value)}`
              );
            }
          }
        }
      });
    }
  });

  it('has no known hardcoded script-side copy or English month names in the slice', () => {
    const forbidden = [
      'Select an item to view details',
      'No account found.',
      'No card found.',
      'No identity found.',
      'No note found.',
      'Unknown Vault',
      'Favourite',
      'Edit',
      'Account Menu',
      'Card Menu',
      'Identity Menu',
      'Note Menu',
      'Account icon',
      'Card icon',
      'Identity icon',
      'Note icon',
      'Last edited',
      'No Email',
      'No Value',
      'Move to Vault',
      'Delete Account',
      'Delete Card',
      'Delete Identity',
      'Delete Note',
      "Are you sure you want to continue? This can't be undone.",
      'Untitled',
      'View Password',
      'Toggle',
      'cardholder',
      'cardholder name',
      'brand',
      'expiry',
      'card number',
      'security code',
      'pin',
      'username',
      'password',
      'full name',
      'address line 1',
      'address line 2',
      'city',
      'postal code',
      'country',
      'tags',
      'body',
      'Date Updated',
      'Alphabetical',
      'Oldest First',
      'Newest First',
      'No items found',
      'Add your first item to get started.',
      'Item icon',
      'ending in',
      'No tags.',
      'Remove tag',
      'Add tag',
      'Tag name...'
    ];
    const monthNames =
      /\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/;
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
      if (monthNames.test(source)) {
        throw new Error(`${relative} contains a hardcoded English month name`);
      }
    }
  });
});
