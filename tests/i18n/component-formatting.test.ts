import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { flushPromises, mount, shallowMount } from '@vue/test-utils';
import ItemList from '../../src/components/panel/ItemList.vue';
import NoteDetails from '../../src/components/panel/NoteDetails.vue';
import CardDetails from '../../src/components/panel/CardDetails.vue';
import AboutAppModal from '../../src/components/ui/AboutAppModal.vue';
import { clearStoredLocale, commonMessages, isolate, locale, setLocale, t } from '../../src/i18n';
import type { SafeItem } from '../../src/types';

const fixtures = vi.hoisted(() => ({
  items: [] as SafeItem[],
  state: {
    activeItem: null as SafeItem | null,
    mutationCount: 0,
    vaultMutationCount: 0
  }
}));

vi.mock('vue-router', () => ({
  useRoute: () => ({ name: 'all-items', params: {}, query: {} }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() })
}));

vi.mock('../../src/composables/useVault.ts', () => ({
  useVault: () => ({
    getAllItems: vi.fn(async () => fixtures.items),
    getItemSecret: vi.fn(async () => null),
    getItemPasswordStrength: vi.fn(async () => null),
    getVaultById: vi.fn(async () => ({ id: 'v1', name: 'Vault', color: '#000000' })),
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

vi.mock('../../src/assets/logo.svg', () => ({
  default: { name: 'LogoStub', render: () => null }
}));

vi.mock('@tauri-apps/api/app', () => ({
  getVersion: vi.fn(async () => '0.1.0')
}));

const accountItem = (
  id: string,
  displayName: string,
  updatedAt = new Date(2026, 11, 15, 12, 0, 0).toISOString()
): SafeItem => ({
  kind: 'account',
  id,
  vault_id: 'v1',
  display_name: displayName,
  username: displayName.toLowerCase(),
  email: null,
  favourite: false,
  tags: [],
  icon: null,
  color: '#000000',
  created_at: updatedAt,
  updated_at: updatedAt
});

const noteItem = (overrides: Partial<SafeItem> = {}): SafeItem =>
  ({
    kind: 'note',
    id: 'n1',
    vault_id: 'v1',
    display_name: 'istanbul',
    favourite: false,
    tags: [],
    icon: null,
    color: '#000000',
    created_at: new Date(2026, 11, 6, 15, 4, 5).toISOString(),
    updated_at: new Date(2026, 11, 6, 15, 4, 5).toISOString(),
    title: 'note',
    body: 'body',
    ...overrides
  }) as SafeItem;

const cardItem = (): SafeItem => ({
  kind: 'card',
  id: 'c1',
  vault_id: 'v1',
  display_name: 'Card',
  favourite: false,
  tags: [],
  icon: null,
  color: '#000000',
  created_at: new Date(2026, 11, 6, 15, 4, 5).toISOString(),
  updated_at: new Date(2026, 11, 6, 15, 4, 5).toISOString(),
  cardholder_name: 'Ada',
  brand: 'Visa',
  expiry_month: 7,
  expiry_year: 2030,
  card_number_last4: null,
  secrets_present: []
});

async function settle() {
  await flushPromises();
  await nextTick();
}

afterEach(async () => {
  await setLocale('en-GB');
  await nextTick();
  clearStoredLocale();
  fixtures.items = [];
  fixtures.state.activeItem = null;
});

describe('locale-aware component formatting', () => {
  it('updates month headings live when the locale changes', async () => {
    fixtures.items = [accountItem('a1', 'Alpha')];
    const wrapper = mount(ItemList, {
      props: {
        vault_id: null,
        favourite_only: false,
        recently_accessed: true,
        tags: null,
        search_query: null
      },
      global: {
        stubs: {
          RouterLink: { template: '<a class="item"><slot /></a>' },
          Select: true,
          Button: true,
          Star: true
        }
      }
    });
    await settle();

    expect(wrapper.findAll('.item-group h2').map((heading) => heading.text())).toEqual([
      'December 2026'
    ]);

    // de is not in the dev registry yet (P8); driving the reactive locale
    // source is the same switch setLocale performs.
    locale.value = 'de';
    await nextTick();
    expect(wrapper.findAll('.item-group h2').map((heading) => heading.text())).toEqual([
      'Dezember 2026'
    ]);

    locale.value = 'en-GB';
    await nextTick();
    expect(wrapper.findAll('.item-group h2').map((heading) => heading.text())).toEqual([
      'December 2026'
    ]);
  });

  it('sorts items and forms initials with the active locale', async () => {
    const names = ['istanbul', 'Istanbul', 'ılık', 'İzmir', 'Ankara'];
    fixtures.items = names.map((name, index) => accountItem(`a${index}`, name));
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
          Select: true,
          Button: true,
          Star: true
        }
      }
    });
    await settle();

    const titles = () =>
      wrapper.findAll('.item-meta h3').map((heading) => heading.text());
    expect(titles()).toEqual(['Ankara', 'istanbul', 'Istanbul', 'ılık', 'İzmir']);

    locale.value = 'tr';
    await nextTick();
    expect(titles()).toEqual(['Ankara', 'ılık', 'Istanbul', 'istanbul', 'İzmir']);

    const istanbul = wrapper
      .findAll('.item')
      .find((item) => item.find('h3').text() === 'istanbul');
    expect(istanbul?.get('.icon-text').text()).toBe('İ');
  });

  it('updates last-edited dates and initials live on locale switch', async () => {
    fixtures.state.activeItem = noteItem();
    const wrapper = shallowMount(NoteDetails);
    await settle();

    expect(wrapper.get('.timestamp-section').text()).toContain(
      t(commonMessages.lastEdited, {
        date: isolate('Sunday, 6 December 2026 at 15:04:05')
      })
    );
    expect(wrapper.get('.icon-text').text()).toBe('I');

    await setLocale('en-XA');
    await settle();
    expect(wrapper.get('.timestamp-section').text()).toContain(
      t(commonMessages.lastEdited, {
        date: isolate('Sunday, December 6, 2026 at 3:04:05 PM')
      })
    );

    locale.value = 'tr';
    await nextTick();
    expect(wrapper.get('.timestamp-section').text()).toContain(
      t(commonMessages.lastEdited, {
        date: isolate('6 Aralık 2026 Pazar 15:04:05')
      })
    );
    expect(wrapper.get('.icon-text').text()).toBe('İ');
  });

  it('keeps card expiry as an identifier in MM/YYYY form', async () => {
    fixtures.state.activeItem = cardItem();
    const wrapper = mount(CardDetails, {
      global: {
        stubs: {
          ItemField: {
            props: ['label', 'displayValue'],
            template: '<div class="field">{{ label }}: {{ displayValue }}</div>'
          },
          Button: true,
          TagList: true,
          Dropdown: true,
          Star: true
        }
      }
    });
    await settle();

    expect(wrapper.text()).toContain('expiry: 07/2030');
    locale.value = 'ar';
    await nextTick();
    expect(wrapper.text()).toContain('expiry: 07/2030');
  });

  it('keeps the About copyright symbol and Gregorian year across locales', async () => {
    const wrapper = mount(AboutAppModal);
    const year = String(new Date().getFullYear());
    expect(wrapper.get('.copyright').text()).toContain(year);
    expect(wrapper.get('.copyright').text()).toContain('©');
    expect(wrapper.get('.copyright').text()).toBe(`© ${year} Dylan Almond`);

    locale.value = 'ar';
    await nextTick();
    expect(wrapper.get('.copyright').text()).toContain(year);
    expect(wrapper.get('.copyright').text()).toContain('©');
  });
});
