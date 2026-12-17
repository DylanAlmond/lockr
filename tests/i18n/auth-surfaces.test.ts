import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, nextTick } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import AuthView from '../../src/components/views/AuthView.vue';
import LoginView from '../../src/components/views/LoginView.vue';
import RegisterView from '../../src/components/views/RegisterView.vue';
import {
  authMessages,
  clearStoredLocale,
  errorBannerMessages,
  isolate,
  localeDisplayName,
  masterPasswordSuggestionText,
  masterPasswordWarningText,
  passwordPolicyMessages,
  setLocale,
  settingsMessages,
  t
} from '../../src/i18n';
import { navMessages } from '../../src/i18n/messages/nav';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const windowMock = vi.hoisted(() => ({
  minimize: vi.fn(),
  toggleMaximize: vi.fn(),
  close: vi.fn(),
  isMaximized: vi.fn().mockResolvedValue(false),
  onResized: vi.fn().mockResolvedValue(() => {})
}));

vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => windowMock
}));

vi.mock('../../src/assets/logo.svg', () => ({
  default: { name: 'LogoStub', render: () => null }
}));

vi.mock('../../src/assets/logo-shield.svg', () => ({
  default: { name: 'ShieldStub', render: () => null }
}));

const mockedInvoke = vi.mocked(tauriInvoke);

const ALICE = {
  id: 'user-1',
  name: 'Alice',
  color: '#6240BF',
  icon: 'data:image/png;base64,iVBORw0KGgo='
};

const Blank = defineComponent({
  setup() {
    return () => h('div');
  }
});

async function makeRouter(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: Blank },
      { path: '/auth', component: Blank },
      { path: '/auth/new', component: Blank },
      { path: '/auth?user=user-1', component: Blank },
      { path: '/all-items', component: Blank }
    ]
  });
  await router.push(path);
  await router.isReady();
  return router;
}

async function mountLogin(path: string, handlers?: (command: string) => unknown) {
  mockedInvoke.mockImplementation(async (command: string) => {
    if (handlers) {
      const value = handlers(command);
      if (value !== undefined) return value;
    }
    if (command === 'get_users') return [ALICE];
    if (command === 'get_login_throttle') {
      return { locked: false, retryAfterSecs: 0 };
    }
    return undefined;
  });
  const router = await makeRouter('/auth');
  await router.push(path);
  await flushPromises();
  const wrapper = mount(LoginView, { global: { plugins: [router] } });
  await flushPromises();
  return { wrapper, router };
}

async function settle() {
  await flushPromises();
  await nextTick();
}

beforeEach(async () => {
  vi.clearAllMocks();
  clearStoredLocale();
  await setLocale('en-GB');
});

afterEach(async () => {
  await setLocale('en-GB');
  await nextTick();
  clearStoredLocale();
});

describe('localized auth surfaces', () => {
  it('renders LoginView picker copy from descriptors and updates it live', async () => {
    const { wrapper } = await mountLogin('/auth');

    const newUser = wrapper.get('.new-user-button');
    expect(newUser.attributes('aria-label')).toBe('New User');
    expect(wrapper.text()).toContain('New User');
    expect(wrapper.get('.user-list .user-profile span[dir="auto"]').text()).toBe('Alice');
    expect(wrapper.get('img').attributes('alt')).toBe('User icon');

    await setLocale('en-XA');
    await settle();

    expect(newUser.attributes('aria-label')).toContain('[!!');
    expect(newUser.attributes('aria-label')).not.toBe('New User');
    expect(wrapper.get('img').attributes('alt')).toContain('[!!');
  });

  it('renders LoginView form copy, alt text and banner errors from descriptors', async () => {
    const { wrapper } = await mountLogin('/auth?user=user-1');

    const input = wrapper.get('input[name="master_password"]');
    const submit = wrapper.get('button[type="submit"]');
    expect(input.attributes('placeholder')).toBe('Enter your master password...');
    expect(input.attributes('dir')).toBe('ltr');
    expect(wrapper.get('.user-profile span[dir="auto"]').text()).toBe('Alice');
    expect(wrapper.get('img').attributes('alt')).toBe('User icon');
    expect(submit.text()).toBe('Unlock');

    await wrapper.get('form').trigger('submit');
    await settle();
    expect(wrapper.get('.error-banner--auth .error-banner__message').text()).toBe(
      'Please select a user and enter a master password.'
    );

    await setLocale('en-XA');
    await settle();

    expect(input.attributes('placeholder')).toContain('[!!');
    expect(wrapper.get('img').attributes('alt')).toContain('[!!');
    expect(submit.text()).toContain('[!!');
    expect(wrapper.get('.error-banner--auth .error-banner__message').text()).toContain('[!!');
  });

  it('localizes the throttle countdown and its duration live on the login form', async () => {
    const { wrapper } = await mountLogin('/auth?user=user-1', (command) => {
      if (command === 'get_users') return [ALICE];
      if (command === 'get_login_throttle') {
        return { locked: true, retryAfterSecs: 300 };
      }
      return undefined;
    });
    await settle();

    const submit = wrapper.get('button[type="submit"]');
    expect(wrapper.get('.error-text').text()).toBe(
      t(errorBannerMessages.throttleCountdown, {
        duration: isolate('5 minutes')
      })
    );
    expect(submit.text()).toBe(
      t(authMessages.tryAgainIn, { duration: isolate('5 minutes') })
    );

    await setLocale('en-XA');
    await settle();

    expect(wrapper.get('.error-text').text()).toContain('[!!');
    expect(wrapper.get('.error-text').text()).not.toContain('5 minutes');
    expect(submit.text()).toContain('[!!');
    expect(submit.text()).not.toContain('Try again in 5 minutes');
  });

  it('localizes RegisterView placeholders, rules, strength, warning and actions', async () => {
    mockedInvoke.mockImplementation(async (command: string) => {
      if (command === 'check_master_password') {
        return {
          acceptable: false,
          lengthOk: false,
          strengthOk: false,
          contextOk: true,
          score: 1,
          minimumLength: 12,
          maximumLength: 1024,
          minimumScore: 3,
          warning: 'common_password',
          suggestions: ['use_a_few_words'],
          rules: [
            { code: 'min_length', met: false, text: 'raw backend rule prose' },
            { code: 'max_length', met: true },
            { code: 'minimum_strength', met: false },
            { code: 'context', met: true }
          ],
          error: { code: 'validation.password_too_short', params: { min: 12 } }
        };
      }
      return undefined;
    });
    const router = await makeRouter('/auth/new');
    const wrapper = mount(RegisterView, { global: { plugins: [router] } });
    await settle();

    const nameInput = wrapper.get('input[name="name"]');
    const passwordInput = wrapper.get('input[name="master_password"]');
    const submit = wrapper.get('button[type="submit"]');
    expect(nameInput.attributes('placeholder')).toBe('Enter a new user name...');
    expect(passwordInput.attributes('placeholder')).toBe('Enter a new master password...');
    expect(nameInput.attributes('dir')).toBe('auto');
    expect(passwordInput.attributes('dir')).toBe('ltr');
    expect(submit.text()).toBe('Create & Unlock');

    await nameInput.setValue('Alice');
    await passwordInput.setValue('short');
    await settle();

    expect(wrapper.get('.password-policy__title').text()).toBe('Master password rules');
    expect(wrapper.text()).toContain('At least 12 characters');
    expect(wrapper.text()).toContain('At most 1024 characters');
    expect(wrapper.text()).toContain(
      t(passwordPolicyMessages.ruleMinimumStrength, {
        strength: isolate('Good')
      })
    );
    expect(wrapper.text()).toContain(
      'Not based on your name, Lockr or "master password"'
    );
    expect(wrapper.get('.password-strength').text()).toBe(
      t(authMessages.passwordStrength, { strength: isolate('Weak') })
    );
    expect(wrapper.get('.password-hint').text()).toBe(
      'This is a very common password.'
    );
    expect(wrapper.findAll('.password-policy__rules li.met')).toHaveLength(2);
    expect(wrapper.text()).not.toContain('raw backend rule prose');

    await setLocale('en-XA');
    await settle();

    expect(nameInput.attributes('placeholder')).toContain('[!!');
    expect(passwordInput.attributes('placeholder')).toContain('[!!');
    expect(submit.text()).toContain('[!!');
    expect(wrapper.get('.password-policy__title').text()).toContain('[!!');
    expect(wrapper.text()).toContain('[!!');
    expect(wrapper.get('.password-strength').text()).not.toBe(
      t(authMessages.passwordStrength, { strength: isolate('Weak') })
    );
    expect(wrapper.get('.password-hint').text()).not.toBe(
      'This is a very common password.'
    );
  });

  it('renders password policy thresholds supplied by the backend and ignores unknown codes', async () => {
    mockedInvoke.mockImplementation(async (command: string) => {
      if (command === 'check_master_password') {
        return {
          acceptable: false,
          lengthOk: false,
          strengthOk: false,
          contextOk: true,
          score: 1,
          minimumLength: 15,
          maximumLength: 64,
          minimumScore: 2,
          warning: 'future_warning_code',
          suggestions: ['future_suggestion_code'],
          rules: [
            { code: 'min_length', met: false },
            { code: 'max_length', met: true },
            { code: 'minimum_strength', met: false },
            { code: 'context', met: true },
            { code: 'future_rule_code', met: false }
          ],
          error: null
        };
      }
      return undefined;
    });
    const router = await makeRouter('/auth/new');
    const wrapper = mount(RegisterView, { global: { plugins: [router] } });
    await settle();

    await wrapper.get('input[name="name"]').setValue('Alice');
    await wrapper.get('input[name="master_password"]').setValue('short');
    await settle();

    expect(wrapper.text()).toContain('At least 15 characters');
    expect(wrapper.text()).toContain('At most 64 characters');
    expect(wrapper.text()).toContain(
      t(passwordPolicyMessages.ruleMinimumStrength, {
        strength: isolate('Fair')
      })
    );
    expect(wrapper.text()).not.toContain('future_rule_code');
    expect(wrapper.text()).not.toContain('future_warning_code');
  });

  it('renders LoginView authentication failures through tError without raw backend prose', async () => {
    const { wrapper } = await mountLogin('/auth?user=user-1', (command) => {
      if (command === 'get_users') return [ALICE];
      if (command === 'get_login_throttle') {
        return { locked: false, retryAfterSecs: 0 };
      }
      if (command === 'login_user') {
        throw 'raw backend prose with a secret path C:\\Users\\Alice';
      }
      return undefined;
    });
    await wrapper.get('input[name="master_password"]').setValue('wrong-password');
    await wrapper.get('form').trigger('submit');
    await settle();

    expect(wrapper.get('.error-banner--auth .error-banner__message').text()).toBe(
      'Failed to unlock vaults. Is the password correct?'
    );
    expect(wrapper.text()).not.toContain('raw backend prose');
    expect(wrapper.text()).not.toContain('AppData');

    await setLocale('en-XA');
    await settle();

    expect(wrapper.get('.error-banner--auth .error-banner__message').text()).toContain('[!!');
    expect(wrapper.get('.error-banner--auth .error-banner__message').text()).not.toBe(
      'Failed to unlock vaults. Is the password correct?'
    );
  });

  it('renders a structured wrong-password failure in the auth banner and dismisses it', async () => {
    const { wrapper } = await mountLogin('/auth?user=user-1', (command) => {
      if (command === 'get_users') return [ALICE];
      if (command === 'get_login_throttle') {
        return { locked: false, retryAfterSecs: 0 };
      }
      if (command === 'login_user') {
        throw { code: 'auth.wrong_password', params: {} };
      }
      return undefined;
    });
    await wrapper.get('input[name="master_password"]').setValue('wrong-password');
    await wrapper.get('form').trigger('submit');
    await settle();

    const banner = wrapper.get('.error-banner--auth');
    expect(banner.attributes('role')).toBe('alert');
    expect(banner.get('.error-banner__message').text()).toBe('Wrong master password.');
    expect(wrapper.find('.error-text').exists()).toBe(false);

    await banner.get('button').trigger('click');
    await settle();
    expect(wrapper.find('.error-banner--auth').exists()).toBe(false);
  });

  it('maps password feedback codes to descriptors and ignores unknown codes', async () => {
    expect(masterPasswordWarningText('common_password')).toBe(
      'This is a very common password.'
    );
    expect(masterPasswordSuggestionText('add_another_word_or_two')).toBe(
      'Add another word or two. Uncommon words are better.'
    );
    expect(masterPasswordWarningText('future_warning_code')).toBeNull();
    expect(masterPasswordSuggestionText('future_suggestion_code')).toBeNull();

    await setLocale('en-XA');
    expect(masterPasswordWarningText('common_password')).toContain('[!!');
    expect(masterPasswordSuggestionText('add_another_word_or_two')).toContain('[!!');
  });

  it('renders AuthView back label and compact language switcher from descriptors', async () => {
    const router = await makeRouter('/auth/new');
    const wrapper = mount(AuthView, { global: { plugins: [router] } });
    await settle();

    const back = wrapper.get('.back-button');
    expect(back.attributes('aria-label')).toBe('Back');
    const select = wrapper.get('.locale-select');
    expect(select.attributes('aria-label')).toBe('Language');
    expect(wrapper.get('.auth-language').attributes('title')).toBe('Change language');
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
    expect(options.map((option) => option.text())).toContain(
      `${isolate(localeDisplayName('en-XA'))} (${isolate('Beta')})`
    );

    await setLocale('en-XA');
    await settle();

    expect(back.attributes('aria-label')).toBe(t(navMessages.back));
    expect(back.attributes('aria-label')).toContain('[!!');
    expect(select.attributes('aria-label')).not.toBe('Language');
    expect(wrapper.get('.auth-language').attributes('title')).toContain('[!!');
    expect(wrapper.get('.locale-beta').text()).toContain('[!!');
  });
});
