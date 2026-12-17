import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import AlertModal from '../../src/components/ui/AlertModal.vue';
import Input from '../../src/components/ui/Input.vue';
import ItemField from '../../src/components/ui/ItemField.vue';
import TagList from '../../src/components/ui/TagList.vue';
import MoveItemModal from '../../src/components/ui/MoveItemModal.vue';
import DeleteVaultModal from '../../src/components/ui/DeleteVaultModal.vue';
import AboutAppModal from '../../src/components/ui/AboutAppModal.vue';
import LocaleSwitcher from '../../src/components/ui/LocaleSwitcher.vue';
import {
  clearStoredLocale,
  isolate,
  localeDisplayName,
  setLocale,
  settingsMessages,
  t
} from '../../src/i18n';

vi.mock('@tauri-apps/api/app', () => ({
  getVersion: vi.fn(async () => '0.1.0')
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async () => [])
}));

vi.mock('../../src/assets/logo.svg', () => ({
  default: { name: 'LogoStub', render: () => null }
}));

vi.mock('vue-router', () => ({
  useRoute: () => ({ name: 'vault', fullPath: '/vault/v1', params: {}, query: {} }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() })
}));

const fixtures = vi.hoisted(() => ({
  activeItem: null as Record<string, unknown> | null,
  vault: { id: 'v1', name: 'Personal', color: '#6240BF' }
}));

vi.mock('../../src/stores/appStore.ts', () => ({
  default: () => ({
    state: { activeItem: fixtures.activeItem, mutationCount: 0, vaultMutationCount: 0 },
    setActiveItem: vi.fn(),
    updateActiveItem: vi.fn(async () => true),
    moveActiveItem: vi.fn(async () => null)
  })
}));

vi.mock('../../src/composables/useVault.ts', () => ({
  useVault: () => ({
    getUnlockedVaults: vi.fn(async () => [fixtures.vault]),
    getVaultById: vi.fn(async () => fixtures.vault),
    getItemSecret: vi.fn(async () => null),
    getItemPasswordStrength: vi.fn(async () => null),
    copyItemSecret: vi.fn(async () => true)
  })
}));

async function settle() {
  await Promise.resolve();
  await nextTick();
}

beforeEach(async () => {
  clearStoredLocale();
  await setLocale('en-GB');
});

afterEach(async () => {
  await setLocale('en-GB');
  await nextTick();
  clearStoredLocale();
  document.documentElement.dir = 'ltr';
});

describe('bidi isolation helper', () => {
  it('wraps interpolated values in U+2068/U+2069 isolates', () => {
    expect(isolate('Ada')).toBe('\u2068Ada\u2069');
  });
});

describe('shared bidi primitives', () => {
  it('Input forwards dir and defaults passwords to ltr regardless of reveal', () => {
    const text = mount(Input, { props: { type: 'text', modelValue: 'hello', dir: 'auto' } });
    expect(text.get('input').attributes('dir')).toBe('auto');

    const rtl = mount(Input, { props: { type: 'text', modelValue: 'hello', dir: 'rtl' } });
    expect(rtl.get('input').attributes('dir')).toBe('rtl');

    const password = mount(Input, { props: { type: 'password', modelValue: 'secret' } });
    expect(password.get('input').attributes('dir')).toBe('ltr');
  });

  it('localizes Input password toggle labels with the field value isolated', async () => {
    const wrapper = mount(Input, { props: { type: 'password', modelValue: 'secret' } });
    const button = wrapper.get('button');
    expect(button.attributes('aria-label')).toContain(isolate('password'));
    await button.trigger('click');
    await settle();
    expect(button.attributes('aria-label')).toContain(isolate('password'));
  });

  it('ItemField accepts a direction prop and applies it to display and input values', () => {
    const display = mount(ItemField, {
      props: { label: 'username', displayValue: 'ada', direction: 'ltr', canCopy: true }
    });
    expect(display.get('.field-meta > span').attributes('dir')).toBe('ltr');
    expect(display.get('button').attributes('aria-label')).toContain(isolate('username'));

    const input = mount(ItemField, {
      props: { label: 'name', input: true, modelValue: 'Ada', direction: 'auto' }
    });
    expect(input.get('input').attributes('dir')).toBe('auto');

    const defaulted = mount(ItemField, {
      props: { label: 'body', displayValue: 'Some note' }
    });
    expect(defaulted.get('.field-meta > span').attributes('dir')).toBe('auto');
  });

  it('AlertModal sets auto on title, message and confirmation input and wraps the value in bdi', () => {
    const wrapper = mount(AlertModal, {
      props: { title: 'Delete "Ada"', message: 'Message', confirmationValue: 'Ada' }
    });
    expect(wrapper.get('h2').attributes('dir')).toBe('auto');
    expect(wrapper.get('main > p').attributes('dir')).toBe('auto');
    expect(wrapper.get('input').attributes('dir')).toBe('auto');
    expect(wrapper.get('label bdi').text()).toBe('Ada');
    expect(wrapper.get('label strong').text()).toBe('Ada');
  });

  it('TagList marks tag values and the tag input as auto', async () => {
    const wrapper = mount(TagList, { props: { modelValue: ['work'], editable: true } });
    expect(wrapper.get('.tag-item span').attributes('dir')).toBe('auto');
    await wrapper.get('.add-btn').trigger('click');
    await nextTick();
    expect(wrapper.get('.tag-input').attributes('dir')).toBe('auto');
  });

  it('DeleteVaultModal isolates the vault name and offers an ltr master password input', () => {
    const wrapper = mount(DeleteVaultModal, {
      props: { vault: { id: 'v1', name: 'Personal', color: '#6240BF' } }
    });
    expect(wrapper.get('h2').attributes('dir')).toBe('auto');
    expect(wrapper.get('h2').text()).toContain(isolate('Personal'));
    expect(wrapper.get('input').attributes('dir')).toBe('ltr');
  });

  it('MoveItemModal isolates the item label and marks the description auto', async () => {
    fixtures.activeItem = {
      kind: 'note',
      id: 'n1',
      vault_id: 'v1',
      display_name: 'Recovery Notes',
      favourite: false,
      tags: [],
      icon: null,
      color: '#6240BF',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      title: 'Recovery Notes',
      body: 'body'
    };
    const wrapper = mount(MoveItemModal);
    await settle();
    const description = wrapper.get('.description');
    expect(description.attributes('dir')).toBe('auto');
    expect(description.text()).toContain(isolate('Recovery Notes'));
    fixtures.activeItem = null;
  });

  it('About version and LocaleSwitcher language autonym values are isolated', async () => {
    const about = mount(AboutAppModal);
    await settle();
    expect(about.get('.version').text()).toContain(isolate('0.1.0'));

    const switcher = mount(LocaleSwitcher);
    const options = switcher.findAll('option');
    const beta = options.find((option) => option.element.value === 'en-XA');
    expect(beta?.text()).toBe(
      t(settingsMessages.languageBetaOption, {
        language: isolate(localeDisplayName('en-XA')),
        beta: isolate(t(settingsMessages.languageBeta))
      })
    );
  });
});
