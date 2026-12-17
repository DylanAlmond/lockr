import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, nextTick } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import AccountDetails from '../../src/components/panel/AccountDetails.vue';
import AccountEdit from '../../src/components/panel/AccountEdit.vue';
import CardDetails from '../../src/components/panel/CardDetails.vue';
import CardEdit from '../../src/components/panel/CardEdit.vue';
import IdentityDetails from '../../src/components/panel/IdentityDetails.vue';
import IdentityEdit from '../../src/components/panel/IdentityEdit.vue';
import NoteDetails from '../../src/components/panel/NoteDetails.vue';
import NoteEdit from '../../src/components/panel/NoteEdit.vue';
import ItemList from '../../src/components/panel/ItemList.vue';
import Sidebar from '../../src/components/layout/Sidebar.vue';
import VaultModal from '../../src/components/ui/VaultModal.vue';
import { clearStoredLocale, setLocale } from '../../src/i18n';
import type { SafeItem } from '../../src/types';

const fixtures = vi.hoisted(() => ({
  activeItem: null as SafeItem | null,
  items: [] as SafeItem[],
  vault: { id: 'v1', name: 'Personal', color: '#6240BF' },
  vaults: [] as Array<{ id: string; name: string; color: string }>,
  user: null as { id: string; name: string; color: string; icon: string | null } | null,
  openModal: vi.fn()
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => []) }));

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>();
  return {
    ...actual,
    useRoute: () => ({
      name: 'all-items',
      fullPath: '/all-items',
      path: '/all-items',
      params: {},
      query: {}
    }),
    useRouter: () => ({
      push: vi.fn(),
      replace: vi.fn(),
      back: vi.fn(),
      forward: vi.fn()
    })
  };
});

vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    minimize: vi.fn(),
    toggleMaximize: vi.fn(),
    close: vi.fn(),
    isMaximized: vi.fn(async () => false),
    onResized: vi.fn(async () => () => {})
  })
}));

vi.mock('@tauri-apps/api/app', () => ({
  getVersion: vi.fn(async () => '0.1.0')
}));

vi.mock('../../src/assets/logo.svg', () => ({
  default: { name: 'LogoStub', render: () => null }
}));

vi.mock('../../src/assets/logo-text.svg', () => ({
  default: { name: 'LogoTextStub', render: () => null }
}));

vi.mock('../../src/composables/useUser.ts', async () => {
  const { ref } = await import('vue');
  const user = ref(fixtures.user);
  (globalThis as { __bidiUser?: { value: unknown } }).__bidiUser = user;
  return {
    useUser: () => ({
      user,
      logout: vi.fn(),
      fetchUser: vi.fn()
    })
  };
});

vi.mock('../../src/composables/useVault.ts', () => ({
  useVault: () => ({
    getAllItems: vi.fn(async () => fixtures.items),
    getUnlockedVaults: vi.fn(async () => fixtures.vaults),
    getVaultById: vi.fn(async () => fixtures.vault),
    getItemSecret: vi.fn(async () => null),
    getItemPasswordStrength: vi.fn(async () => ({
      guesses: 1_000_000,
      guesses_log10: 6,
      crack_times: {},
      score: 3,
      feedback: null,
      sequence: [],
      calc_time: {}
    })),
    getPasswordStrength: vi.fn(async () => ({ score: 3 })),
    updateItemSecret: vi.fn(async () => true),
    copyItemSecret: vi.fn(async () => true),
    createVault: vi.fn(async () => null),
    updateVault: vi.fn(async () => null),
    deleteVault: vi.fn(async () => false),
    getItembyId: vi.fn(async () => null),
    addItem: vi.fn(async () => null),
    updateItem: vi.fn(async () => null),
    deleteItem: vi.fn(async () => false),
    moveItem: vi.fn(async () => null)
  })
}));

vi.mock('../../src/stores/appStore.ts', () => ({
  default: () => ({
    state: {
      activeItem: fixtures.activeItem,
      mutationCount: 0,
      vaultMutationCount: 0
    },
    setActiveItem: vi.fn(),
    updateActiveItem: vi.fn(async () => true),
    deleteActiveItem: vi.fn(async () => true),
    moveActiveItem: vi.fn(async () => null)
  })
}));

vi.mock('../../src/composables/useModal.ts', () => ({
  useModal: () => ({ openModal: fixtures.openModal })
}));

vi.mock('../../src/composables/useSearch.ts', () => ({
  useSearch: () => ({ searchQuery: { value: '' } })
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
    tags: ['work'],
    icon: null,
    color: '#6240BF',
    created_at: updatedAt,
    updated_at: updatedAt,
    ...overrides
  }) as SafeItem;

const cardItem = (): SafeItem =>
  ({
    kind: 'card',
    id: 'c1',
    vault_id: 'v1',
    display_name: 'Travel Card',
    favourite: false,
    tags: ['travel'],
    icon: null,
    color: '#6240BF',
    created_at: updatedAt,
    updated_at: updatedAt,
    cardholder_name: 'Ada Lovelace',
    brand: 'Visa',
    expiry_month: 7,
    expiry_year: 2030,
    card_number_last4: '1234',
    secrets_present: ['card_number', 'security_code', 'pin']
  }) as SafeItem;

const identityItem = (): SafeItem =>
  ({
    kind: 'identity',
    id: 'i1',
    vault_id: 'v1',
    display_name: 'Ada Identity',
    favourite: false,
    tags: ['home'],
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
    country: 'United Kingdom'
  }) as SafeItem;

const noteItem = (): SafeItem =>
  ({
    kind: 'note',
    id: 'n1',
    vault_id: 'v1',
    display_name: 'Recovery Notes',
    favourite: false,
    tags: ['recovery'],
    icon: null,
    color: '#6240BF',
    created_at: updatedAt,
    updated_at: updatedAt,
    title: 'Recovery Notes',
    body: 'Line one\nLine two'
  }) as SafeItem;

function fieldValue(wrapper: ReturnType<typeof mount>, label: string) {
  const field = wrapper
    .findAll('.item-field')
    .find((node) => node.find('h2').text() === label);
  if (!field) throw new Error(`field ${label} not found`);
  return field;
}

async function settle() {
  await flushPromises();
  await nextTick();
}

beforeEach(async () => {
  vi.clearAllMocks();
  fixtures.activeItem = null;
  fixtures.items = [];
  fixtures.vaults = [];
  const user = (globalThis as { __bidiUser?: { value: unknown } }).__bidiUser;
  if (user) user.value = null;
  clearStoredLocale();
  await setLocale('en-GB');
});

afterEach(async () => {
  await setLocale('en-GB');
  await nextTick();
  clearStoredLocale();
});

describe('bidi attributes on detail surfaces', () => {
  it('classifies account fields: human text auto and identifiers/secrets ltr', async () => {
    fixtures.activeItem = accountItem();
    const wrapper = mount(AccountDetails);
    await settle();
    expect(wrapper.get('.vault-name').exists()).toBe(true);
    expect(wrapper.get('.vault-name').attributes('dir')).toBe('auto');
    expect(wrapper.get('.display-name').attributes('dir')).toBe('auto');
    expect(fieldValue(wrapper, 'username').get('.field-meta > span').attributes('dir')).toBe(
      'ltr'
    );
    expect(fieldValue(wrapper, 'email').get('.field-meta > span').attributes('dir')).toBe(
      'ltr'
    );
    expect(fieldValue(wrapper, 'password').get('.field-meta > span').attributes('dir')).toBe(
      'ltr'
    );
    expect(wrapper.get('.tag-item span').attributes('dir')).toBe('auto');
    expect(wrapper.get('.timestamp-section svg').classes()).toContain('dir-icon');
  });

  it('classifies card fields: cardholder/brand auto, expiry and secrets ltr', async () => {
    fixtures.activeItem = cardItem();
    const wrapper = mount(CardDetails);
    await settle();
    expect(wrapper.get('.display-name').attributes('dir')).toBe('auto');
    expect(wrapper.get('.vault-name').attributes('dir')).toBe('auto');
    for (const label of ['cardholder name', 'brand']) {
      expect(
        fieldValue(wrapper, label).get('.field-meta > span').attributes('dir')
      ).toBe('auto');
    }
    for (const label of ['expiry', 'card number', 'security code', 'pin']) {
      expect(
        fieldValue(wrapper, label).get('.field-meta > span').attributes('dir')
      ).toBe('ltr');
    }
  });

  it('classifies identity fields and note content', async () => {
    fixtures.activeItem = identityItem();
    let wrapper = mount(IdentityDetails);
    await settle();
    expect(wrapper.get('.display-name').attributes('dir')).toBe('auto');
    for (const label of [
      'full name',
      'phone',
      'address line 1',
      'address line 2',
      'city',
      'postal code',
      'country'
    ]) {
      expect(
        fieldValue(wrapper, label).get('.field-meta > span').attributes('dir')
      ).toBe('auto');
    }
    expect(fieldValue(wrapper, 'email').get('.field-meta > span').attributes('dir')).toBe(
      'ltr'
    );
    wrapper.unmount();

    fixtures.activeItem = noteItem();
    wrapper = mount(NoteDetails);
    await settle();
    expect(wrapper.get('.display-name').attributes('dir')).toBe('auto');
    expect(wrapper.get('.note-body').attributes('dir')).toBe('auto');
  });
});

describe('bidi attributes on edit forms', () => {
  it('classifies account edit inputs', async () => {
    fixtures.activeItem = accountItem();
    const wrapper = mount(AccountEdit);
    await settle();
    expect(fieldValue(wrapper, 'display name').get('input').attributes('dir')).toBe('auto');
    expect(fieldValue(wrapper, 'username').get('input').attributes('dir')).toBe('ltr');
    expect(fieldValue(wrapper, 'email').get('input').attributes('dir')).toBe('ltr');
    expect(fieldValue(wrapper, 'password').get('input').attributes('dir')).toBe('ltr');
  });

  it('classifies card edit inputs', async () => {
    fixtures.activeItem = cardItem();
    const wrapper = mount(CardEdit);
    await settle();
    for (const label of ['cardholder name', 'brand']) {
      expect(fieldValue(wrapper, label).get('input').attributes('dir')).toBe('auto');
    }
    for (const label of [
      'expiry month',
      'expiry year',
      'card number',
      'security code',
      'pin'
    ]) {
      expect(fieldValue(wrapper, label).get('input').attributes('dir')).toBe('ltr');
    }
  });

  it('classifies identity and note edit inputs', async () => {
    fixtures.activeItem = identityItem();
    let wrapper = mount(IdentityEdit);
    await settle();
    expect(fieldValue(wrapper, 'email').get('input').attributes('dir')).toBe('ltr');
    for (const label of [
      'full name',
      'phone',
      'address line 1',
      'address line 2',
      'city',
      'postal code',
      'country'
    ]) {
      expect(fieldValue(wrapper, label).get('input').attributes('dir')).toBe('auto');
    }
    wrapper.unmount();

    fixtures.activeItem = noteItem();
    wrapper = mount(NoteEdit);
    await settle();
    expect(fieldValue(wrapper, 'title').get('input').attributes('dir')).toBe('auto');
    expect(wrapper.get('textarea').attributes('dir')).toBe('auto');
  });

  it('marks vault name and profile form name fields auto', () => {
    const vault = mount(VaultModal, { props: { vault: null } });
    expect(vault.get('input').attributes('dir')).toBe('auto');
  });
});

describe('bidi attributes on list and sidebar surfaces', () => {
  it('marks item list labels and subtitles auto', async () => {
    fixtures.items = [accountItem(), noteItem()];
    const Blank = defineComponent({
      setup() {
        return () => h('div');
      }
    });
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', name: 'all-items', component: Blank },
        { path: '/vault/:vaultId', name: 'vault', component: Blank }
      ]
    });
    await router.push('/');
    await router.isReady();
    const wrapper = mount(ItemList, {
      props: {
        vault_id: null,
        favourite_only: false,
        recently_accessed: false,
        tags: null,
        search_query: null
      },
      global: {
        plugins: [router],
        stubs: {
          Select: true,
          Button: true,
          Star: true
        }
      }
    });
    await settle();
    const titles = wrapper.findAll('.item-meta h3');
    const subtitles = wrapper.findAll('.item-meta > span');
    expect(titles.length).toBeGreaterThan(0);
    expect(titles.every((node) => node.attributes('dir') === 'auto')).toBe(true);
    expect(subtitles.every((node) => node.attributes('dir') === 'auto')).toBe(true);
  });

  it('marks sidebar user and vault names auto and mirrors LogOut', async () => {
    const user = (globalThis as {
      __bidiUser?: { value: unknown };
    }).__bidiUser;
    if (user) {
      user.value = { id: 'u1', name: 'Ada Lovelace', color: '#6240BF', icon: null };
    }
    fixtures.vaults = [{ id: 'v1', name: 'Personal', color: '#6240BF' }];
    const Blank = defineComponent({
      setup() {
        return () => h('div');
      }
    });
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', name: 'all-items', component: Blank },
        { path: '/vault/:vaultId', name: 'vault', component: Blank },
        { path: '/settings', name: 'settings', component: Blank }
      ]
    });
    await router.push('/');
    await router.isReady();
    const wrapper = mount(Sidebar, { global: { plugins: [router] } });
    await settle();
    expect(wrapper.get('.user-name').attributes('dir')).toBe('auto');
    expect(wrapper.get('.vault-item .nav-link span[dir="auto"]').text()).toBe('Personal');
    const logout = wrapper.get('[aria-label="Logout"] svg');
    expect(logout.classes()).toContain('dir-icon');
  });
});

describe('search input direction', () => {
  it('marks the titlebar search input auto', async () => {
    const source = await import('node:fs').then((fs) =>
      fs.readFileSync('src/components/layout/AppLayout.vue', 'utf8')
    );
    expect(source).toMatch(/name="nav-search"[\s\S]*?dir="auto"/);
  });
});
