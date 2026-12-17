import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, nextTick, ref } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import SettingsView from '../../src/components/views/SettingsView.vue';
import { useModal } from '../../src/composables/useModal';
import {
  clearStoredLocale,
  isolate,
  locale,
  localeDisplayName,
  setLocale,
  settingsMessages,
  t
} from '../../src/i18n';

const userMocks = vi.hoisted(() => ({
  updateProfile: vi.fn(async () => true),
  deleteUser: vi.fn(async () => true)
}));

vi.mock('../../src/composables/useUser.ts', async () => {
  const user = ref({
    id: 'user-1',
    name: 'Alice',
    color: '#6240BF',
    icon: null as string | null
  });
  const isLoading = ref(false);
  (globalThis as { __settingsUser?: { value: unknown } }).__settingsUser = user;
  (globalThis as { __settingsLoading?: { value: boolean } }).__settingsLoading = isLoading;
  return {
    useUser: () => ({
      user,
      isLoading,
      updateProfile: userMocks.updateProfile,
      deleteUser: userMocks.deleteUser
    })
  };
});

const AppShellStub = defineComponent({
  name: 'AppShell',
  setup(_, { slots }) {
    return () => h('div', [slots.titlebar?.(), slots.default?.()]);
  }
});

const Blank = defineComponent({
  setup() {
    return () => h('div');
  }
});

async function mountSettings() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: Blank },
      { path: '/settings', component: Blank },
      { path: '/auth', component: Blank },
      { path: '/all-items', component: Blank }
    ]
  });
  await router.push('/settings');
  await router.isReady();
  const wrapper = mount(SettingsView, {
    global: {
      plugins: [router],
      stubs: { AppShell: AppShellStub }
    }
  });
  await flushPromises();
  await nextTick();
  return { wrapper, router };
}

async function settle() {
  await flushPromises();
  await nextTick();
}

beforeEach(async () => {
  vi.clearAllMocks();
  useModal().closeModal();
  clearStoredLocale();
  await setLocale('en-GB');
  const user = (globalThis as { __settingsUser?: { value: unknown } }).__settingsUser;
  if (user) {
    user.value = { id: 'user-1', name: 'Alice', color: '#6240BF', icon: null };
  }
  const loading = (globalThis as {
    __settingsLoading?: { value: boolean };
  }).__settingsLoading;
  if (loading) loading.value = false;
});

afterEach(async () => {
  useModal().closeModal();
  await setLocale('en-GB');
  await nextTick();
  clearStoredLocale();
});

describe('localized settings surface', () => {
  it('renders SettingsView sections, profile form, vault data and danger zone from descriptors', async () => {
    const { wrapper } = await mountSettings();

    expect(wrapper.get('.back-button').attributes('aria-label')).toBe('Back');
    expect(wrapper.findAll('.settings-section > h2').map((node) => node.text())).toEqual([
      'Profile',
      'Language',
      'Vault Data',
      'Danger Zone'
    ]);
    expect(wrapper.get('[role="button"]').attributes('aria-label')).toBe(
      'Click to upload profile picture'
    );
    expect(wrapper.findAll('.item-field h2').map((node) => node.text())).toContain('name');
    expect(wrapper.get('.field-input').attributes('placeholder')).toBe('Your name');
    expect(wrapper.get('.field-input').attributes('dir')).toBe('auto');
    expect(wrapper.get('.profile-form button[type="submit"]').text()).toBe('Save Changes');

    const empty = wrapper.get('.section-actions');
    expect(wrapper.get('.settings-section:nth-of-type(3) .section-hint').text()).toBe(
      'Import or export your vaults. Coming soon.'
    );
    expect(wrapper.find('.danger-zone .section-hint').text()).toBe(
      "Permanently delete your account from this device. This can't be undone."
    );
    const vaultButtons = wrapper.findAll('.section-actions button');
    expect(vaultButtons.map((button) => button.text())).toEqual([
      'Import Vaults',
      'Export Vaults',
      'Delete Account'
    ]);
    expect(vaultButtons[0]?.attributes('title')).toBe('Coming soon');
    expect(vaultButtons[1]?.attributes('title')).toBe('Coming soon');
    expect(empty).toBeTruthy();

    const languageSelect = wrapper.get('.locale-select');
    expect(languageSelect.attributes('aria-label')).toBe('Language');
    const options = wrapper.findAll('option');
    expect(options.slice(0, 4).map((option) => option.element.value)).toEqual([
      'en-GB',
      'de',
      'es',
      'ar'
    ]);
    for (const [index, tag] of ['de', 'es', 'ar'].entries()) {
      expect(options[index + 1]?.text()).toBe(
        t(settingsMessages.languageBetaOption, {
          language: isolate(localeDisplayName(tag)),
          beta: isolate(t(settingsMessages.languageBeta))
        })
      );
    }
  });

  it('opens the delete-account confirmation from descriptors', async () => {
    const { wrapper } = await mountSettings();
    await wrapper.get('.danger-zone button').trigger('click');
    await nextTick();

    const props = useModal().modalState.value.props as {
      title: string;
      message: string;
      actionLabel: string;
      confirmationValue: string;
    };
    expect(props.title).toBe('Delete Account');
    expect(props.message).toBe(
      "Are you sure you want to continue? This will permanently delete your account profile from this device. This can't be undone."
    );
    expect(props.actionLabel).toBe('Delete');
    expect(props.confirmationValue).toBe('Alice');
  });

  it('updates all visible SettingsView copy live when the language changes', async () => {
    const { wrapper } = await mountSettings();
    const select = wrapper.get('.locale-select');

    await select.setValue('en-XA');
    await vi.waitFor(() => expect(locale.value).toBe('en-XA'));
    await settle();

    expect(document.documentElement.lang).toBe('en-XA');
    expect(wrapper.get('.back-button').attributes('aria-label')).toContain('[!!');
    expect(wrapper.findAll('.settings-section > h2').every((node) => node.text().includes('[!!'))).toBe(true);
    expect(wrapper.get('[role="button"]').attributes('aria-label')).toContain('[!!');
    expect(wrapper.get('.field-input').attributes('placeholder')).toContain('[!!');
    expect(wrapper.get('.profile-form button[type="submit"]').text()).toContain('[!!');
    expect(wrapper.find('.danger-zone .section-hint').text()).toContain('[!!');
    expect(wrapper.get('.danger-zone button').text()).toContain('[!!');
    expect(select.attributes('aria-label')).toContain('[!!');
    expect(wrapper.findAll('.section-actions button').slice(0, 2).every((button) => button.text().includes('[!!'))).toBe(true);

    await wrapper.get('.danger-zone button').trigger('click');
    await nextTick();
    const props = useModal().modalState.value.props as {
      title: string;
      message: string;
      actionLabel: string;
    };
    expect(props.title).toContain('[!!');
    expect(props.message).toContain('[!!');
    expect(props.actionLabel).toContain('[!!');
  });

  it('shows the saving busy label from descriptors while a profile save is in flight', async () => {
    const { wrapper } = await mountSettings();
    const loading = (globalThis as {
      __settingsLoading?: { value: boolean };
    }).__settingsLoading;
    await wrapper.get('.field-input').setValue('Alice Updated');
    expect(wrapper.get('.profile-form button[type="submit"]').text()).toBe('Save Changes');
    loading!.value = true;
    await settle();
    expect(wrapper.get('.profile-form button[type="submit"]').text()).toBe('Saving…');
    loading!.value = false;
  });
});
