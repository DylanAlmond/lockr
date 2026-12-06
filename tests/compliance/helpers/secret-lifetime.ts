import { defineComponent, h, type Component } from 'vue';
import { mount } from '@vue/test-utils';
import { createRouter, createMemoryHistory, type Router } from 'vue-router';

const Blank = defineComponent({
  setup() {
    return () => h('div');
  }
});

export function makeRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: Blank },
      { path: '/vault/:vaultId/:itemId?/:mode?', name: 'vault', component: Blank }
    ]
  });
}

export async function mountAt(component: Component, path: string) {
  const router = makeRouter();
  await router.push(path);
  await router.isReady();
  const wrapper = mount(component, { global: { plugins: [router] } });
  return { wrapper, router };
}

export function accountItem() {
  return {
    kind: 'account' as const,
    id: 'item-1',
    vault_id: 'vault-1',
    display_name: 'Example',
    username: 'alice',
    email: 'alice@example.com',
    favourite: false,
    tags: [],
    icon: null,
    color: '#6240BF',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z'
  };
}

export function cardItem() {
  return {
    kind: 'card' as const,
    id: 'card-1',
    vault_id: 'vault-1',
    display_name: 'Example Card',
    favourite: false,
    tags: [],
    icon: null,
    color: '#6240BF',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    cardholder_name: 'Alice',
    brand: 'Visa',
    expiry_month: 7,
    expiry_year: 2030,
    card_number_last4: '1111',
    secrets_present: ['card_number', 'security_code', 'pin']
  };
}

export const entropy = {
  guesses: 1_000_000,
  guesses_log10: 6,
  crack_times: {},
  score: 3,
  feedback: null,
  sequence: [],
  calc_time: {}
};

export function inputForLabel(wrapper: ReturnType<typeof mount>, label: string) {
  const field = wrapper.findAll('.item-field').find((node) => node.find('h2').text() === label);
  if (!field) throw new Error(`field ${label} not found`);
  return field.find('input');
}
