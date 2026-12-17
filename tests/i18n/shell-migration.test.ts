import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, nextTick } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import Titlebar from '../../src/components/layout/Titlebar.vue';
import Sidebar from '../../src/components/layout/Sidebar.vue';
import ItemList from '../../src/components/panel/ItemList.vue';
import {
  clearStoredLocale,
  commonMessages,
  isolate,
  itemsMessages,
  navMessages,
  setLocale,
  t
} from '../../src/i18n';
import type { SafeItem } from '../../src/types';

const windowMock = vi.hoisted(() => ({
  minimize: vi.fn(),
  toggleMaximize: vi.fn(),
  close: vi.fn(),
  isMaximized: vi.fn().mockResolvedValue(false),
  onResized: vi.fn().mockResolvedValue(() => {})
}));

const fixtures = vi.hoisted(() => ({
  items: [] as SafeItem[],
  state: {
    activeItem: null as SafeItem | null,
    mutationCount: 0,
    vaultMutationCount: 0
  },
  user: null as { id: string; name: string; color: string; icon: string | null } | null
}));

vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => windowMock
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async () => [])
}));

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>();
  return {
    ...actual,
    useRoute: () => ({
      name: 'all-items',
      path: '/all-items',
      params: {},
      query: {}
    }),
    useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn() })
  };
});

vi.mock('../../src/composables/useVault.ts', () => ({
  useVault: () => ({
    getAllItems: vi.fn(async () => fixtures.items),
    getUnlockedVaults: vi.fn(async () => [])
  })
}));

vi.mock('../../src/stores/appStore.ts', () => ({
  default: () => ({
    state: fixtures.state
  })
}));

vi.mock('../../src/composables/useUser.ts', async () => {
  const { ref } = await import('vue');
  const user = ref(null);
  (globalThis as { __shellTestUser?: unknown }).__shellTestUser = user;
  return {
    useUser: () => ({
      user,
      logout: vi.fn(),
      fetchUser: vi.fn()
    })
  };
});

vi.mock('../../src/assets/logo-text.svg', () => ({
  default: { name: 'LogoStub', render: () => null }
}));

vi.mock('../../src/composables/useSearch.ts', () => {
  return {
    useSearch: () => ({ searchQuery: { value: undefined } })
  };
});

const Blank = defineComponent({
  setup() {
    return () => h('div');
  }
});

async function makeRouter() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/all-items', name: 'all-items', component: Blank },
      { path: '/vault/:vaultId', name: 'vault', component: Blank },
      { path: '/settings', name: 'settings', component: Blank }
    ]
  });
  await router.push('/all-items');
  await router.isReady();
  return router;
}

async function settle() {
  await flushPromises();
  await nextTick();
}

beforeEach(async () => {
  clearStoredLocale();
  await setLocale('en-GB');
  vi.clearAllMocks();
  windowMock.isMaximized.mockResolvedValue(false);
  windowMock.onResized.mockResolvedValue(() => {});
});

afterEach(async () => {
  await setLocale('en-GB');
  await nextTick();
  clearStoredLocale();
  fixtures.items = [];
  fixtures.state.activeItem = null;
  const userRef = (globalThis as { __shellTestUser?: { value: unknown } }).__shellTestUser;
  if (userRef) userRef.value = null;
});

describe('migrated shell copy', () => {
  it('renders Titlebar window control labels from descriptors and switches live', async () => {
    const wrapper = mount(Titlebar);
    await settle();

    const labels = () =>
      wrapper.findAll('.window-button').map((button) => button.attributes('aria-label'));
    expect(labels()).toEqual(['Minimize', 'Maximize', 'Close']);

    await setLocale('en-XA');
    await nextTick();
    expect(labels()).toEqual([
      t(navMessages.windowMinimize),
      t(navMessages.windowMaximize),
      t(commonMessages.close)
    ]);
    expect(labels().every((label) => label?.includes('[!!'))).toBe(true);
  });

  it('renders Sidebar navigation, vault and account copy from descriptors', async () => {
    const userRef = (globalThis as {
      __shellTestUser?: { value: { id: string; name: string; color: string; icon: string | null } | null };
    }).__shellTestUser;
    if (userRef) {
      userRef.value = { id: 'u1', name: '', color: '#6240BF', icon: '/icons/user.png' };
    }
    const router = await makeRouter();
    const wrapper = mount(Sidebar, { global: { plugins: [router] } });
    await settle();

    expect(wrapper.findAll('.link-list')[0]?.findAll('.nav-link span').map((node) => node.text())).toEqual([
      'All Items',
      'Favourites',
      'Recently Accessed'
    ]);
    expect(wrapper.text()).toContain('My Vaults');
    expect(wrapper.get('.user-name').text()).toBe('No User');
    expect(wrapper.get('img').attributes('alt')).toBe('User icon');
    expect(wrapper.findAll('[aria-label]').map((node) => node.attributes('aria-label'))).toContain(
      'Vault Options'
    );

    await setLocale('en-XA');
    await nextTick();
    expect(wrapper.findAll('.link-list')[0]?.findAll('.nav-link span').map((node) => node.text())).toEqual([
      t(navMessages.allItems),
      t(navMessages.favourites),
      t(navMessages.recentlyAccessed)
    ]);
    expect(wrapper.get('.user-name').text()).toContain('[!!');
    expect(wrapper.get('img').attributes('alt')).toContain('[!!');
  });

  it('renders ItemList sort options, sort labels, empty state and item shell copy', async () => {
    fixtures.items = [
      {
        kind: 'card',
        id: 'c1',
        vault_id: 'v1',
        display_name: 'Card',
        favourite: false,
        tags: [],
        icon: 'data:image/png;base64,iVBORw0KGgo=',
        color: '#6240BF',
        created_at: new Date(2026, 11, 6, 15, 4, 5).toISOString(),
        updated_at: new Date(2026, 11, 6, 15, 4, 5).toISOString(),
        cardholder_name: 'Ada',
        brand: 'Visa',
        expiry_month: 7,
        expiry_year: 2030,
        card_number_last4: '1234',
        secrets_present: []
      }
    ];

    const wrapper = mount(ItemList, {
      props: {
        vault_id: null,
        favourite_only: false,
        recently_accessed: false,
        tags: null,
        search_query: null
      },
      global: {
        stubs: {
          RouterLink: { template: '<a class="item"><slot /></a>' },
          Select: {
            props: ['options'],
            template: '<div class="sort-options">{{ options.map((o) => o.label).join("|") }}</div>'
          },
          Button: {
            props: ['ariaLabel'],
            template: '<button :aria-label="ariaLabel"><slot /></button>'
          },
          Star: true
        }
      }
    });
    await settle();

    expect(wrapper.get('.sort-options').text()).toBe('Date Updated|Alphabetical');
    expect(wrapper.findAll('.item-icon img')[0]?.attributes('alt')).toBe('Item icon');
    expect(wrapper.text()).toContain(`ending in ${isolate('1234')}`);
    expect(wrapper.get('.filter-wrapper button').attributes('aria-label')).toBe('A-Z');

    await setLocale('en-XA');
    await nextTick();
    expect(wrapper.get('.sort-options').text()).toBe(
      `${t(itemsMessages.sortDateUpdated)}|${t(itemsMessages.sortAlphabetical)}`
    );
    expect(wrapper.get('.filter-wrapper button').attributes('aria-label')).toContain('[!!');
    expect(wrapper.text()).toContain(
      t(itemsMessages.cardEndingIn, { last4: isolate('1234') })
    );

    fixtures.items = [];
    await setLocale('en-GB');
    await nextTick();
    const emptyRouter = await makeRouter();
    const empty = mount(ItemList, {
      props: {
        vault_id: null,
        favourite_only: false,
        recently_accessed: false,
        tags: null,
        search_query: null
      },
      global: {
        plugins: [emptyRouter],
        stubs: {
          RouterLink: { template: '<a class="item"><slot /></a>' },
          Select: true,
          Button: { template: '<button><slot /></button>' },
          Star: true
        }
      }
    });
    await settle();
    expect(empty.get('.empty-state h3').text()).toBe('No items found');
    expect(empty.get('.empty-state p').text()).toBe('Add your first item to get started.');
    expect(empty.get('.empty-state button').text()).toBe('New Item');

    await setLocale('en-XA');
    await nextTick();
    expect(empty.get('.empty-state h3').text()).toContain('[!!');
    expect(empty.get('.empty-state p').text()).toContain('[!!');
    expect(empty.get('.empty-state button').text()).toContain('[!!');
  });
});
