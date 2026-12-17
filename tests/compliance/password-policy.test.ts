import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { defineComponent, h } from 'vue';
import { mount, flushPromises } from '@vue/test-utils';
import { createRouter, createMemoryHistory, type Router } from 'vue-router';
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import RegisterView from '../../src/components/views/RegisterView.vue';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const mockedInvoke = vi.mocked(tauriInvoke);

const STRONG = 'Marmalade-Quartz-Falcon-91';
const isolate = (value: string): string => `\u2068${value}\u2069`;
const RULES = [
  'At least 12 characters',
  'At most 1024 characters',
  `Strength: ${isolate('Good')} or better`,
  'Not based on your name, Lockr or "master password"'
];

const Blank = defineComponent({
  setup() {
    return () => h('div');
  }
});

function makeRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: Blank },
      { path: '/auth/new', component: RegisterView },
      { path: '/all-items', component: Blank }
    ]
  });
}

function evaluation(password: string) {
  const strong = password === STRONG;
  const lengthOk = password.length >= 12;
  const maximumOk = password.length <= 1024;
  const contextOk =
    !password.toLowerCase().includes('alice') &&
    !password.toLowerCase().includes('lockr');
  return {
    acceptable: strong,
    lengthOk,
    strengthOk: strong,
    contextOk,
    score: strong ? 4 : 1,
    minimumLength: 12,
    maximumLength: 1024,
    minimumScore: 3,
    warning: strong ? null : 'common_password',
    suggestions: strong ? [] : ['add_another_word_or_two'],
    rules: [
      { code: 'min_length', met: lengthOk },
      { code: 'max_length', met: maximumOk },
      { code: 'minimum_strength', met: strong },
      { code: 'context', met: contextOk }
    ],
    error: strong
      ? null
      : { code: 'validation.password_too_short', params: { min: 12 } }
  };
}

async function mountRegister() {
  const router = makeRouter();
  await router.push('/auth/new');
  await router.isReady();

  mockedInvoke.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
    if (command === 'check_master_password') {
      return evaluation(String(args?.password ?? ''));
    }
    if (command === 'register_user') {
      return [{ id: 'vault-1', name: 'Personal', color: '#6240BF' }];
    }
    if (command === 'get_user') {
      return { id: 'user-1', name: 'Alice', color: '#6240BF', icon: null };
    }
    return undefined;
  });

  const wrapper = mount(RegisterView, { global: { plugins: [router] } });
  await flushPromises();
  return { wrapper, router };
}

describe('renderer:password-policy', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('hides the rules until the evaluation loads, then renders localized rule text from backend codes', async () => {
    const { wrapper } = await mountRegister();

    expect(wrapper.text()).not.toContain('Master password rules');

    await wrapper.find('input[name="name"]').setValue('Alice');
    await wrapper.find('input[name="master_password"]').setValue('short');
    await flushPromises();

    expect(mockedInvoke).toHaveBeenCalledWith('check_master_password', {
      name: 'Alice',
      password: 'short'
    });
    for (const rule of RULES) {
      expect(wrapper.text()).toContain(rule);
    }
    expect(wrapper.text()).toContain(`Strength: ${isolate('Weak')}`);
    expect(wrapper.get('.password-hint').text()).toBe('This is a very common password.');
    expect(wrapper.findAll('.password-policy__rules li.met')).toHaveLength(2);
    expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBeDefined();
  });

  it('does not hard-code the thresholds in the rules', async () => {
    const { wrapper } = await mountRegister();
    mockedInvoke.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
      if (command === 'check_master_password') {
        return {
          ...evaluation(String(args?.password ?? '')),
          minimumLength: 15,
          maximumLength: 64,
          minimumScore: 2,
          rules: [
            { code: 'min_length', met: false },
            { code: 'max_length', met: true },
            { code: 'minimum_strength', met: false },
            { code: 'context', met: true },
            { code: 'future_rule_code', met: true }
          ]
        };
      }
      return undefined;
    });

    await wrapper.find('input[name="name"]').setValue('Alice');
    await wrapper.find('input[name="master_password"]').setValue('short');
    await flushPromises();

    expect(wrapper.text()).toContain('At least 15 characters');
    expect(wrapper.text()).toContain('At most 64 characters');
    expect(wrapper.text()).toContain(`Strength: ${isolate('Fair')} or better`);
    expect(wrapper.text()).not.toContain('At least 12 characters');
    expect(wrapper.text()).not.toContain('future_rule_code');
  });

  it('enables submit and shows readiness for a strong password', async () => {
    const { wrapper } = await mountRegister();

    await wrapper.find('input[name="name"]').setValue('Alice');
    await wrapper.find('input[name="master_password"]').setValue(STRONG);
    await flushPromises();

    expect(wrapper.text()).toContain(`Strength: ${isolate('Excellent')}`);
    expect(wrapper.findAll('.password-policy__rules li.met')).toHaveLength(4);
    expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBeUndefined();
  });

  it('does not call register_user when the advisory meter rejects the password', async () => {
    const { wrapper } = await mountRegister();

    await wrapper.find('input[name="name"]').setValue('Alice');
    await wrapper.find('input[name="master_password"]').setValue('short');
    await flushPromises();

    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(mockedInvoke).not.toHaveBeenCalledWith('register_user', expect.anything());
    expect(wrapper.text()).toContain('Choose a master password that meets the rules below.');
  });

  it('shows the mapped policy rejection when registration fails the policy check', async () => {
    const { wrapper } = await mountRegister();
    mockedInvoke.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
      if (command === 'check_master_password') {
        return evaluation(String(args?.password ?? ''));
      }
      if (command === 'register_user') {
        throw { code: 'validation.password_too_weak', params: {} };
      }
      return undefined;
    });

    await wrapper.find('input[name="name"]').setValue('Alice');
    await wrapper.find('input[name="master_password"]').setValue(STRONG);
    await flushPromises();

    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(wrapper.text()).toContain('Master password is too weak.');
  });

  it('does not echo an arbitrary core error', async () => {
    const { wrapper } = await mountRegister();
    mockedInvoke.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
      if (command === 'check_master_password') {
        return evaluation(String(args?.password ?? ''));
      }
      if (command === 'register_user') {
        throw 'IO error: C:\\Users\\Alice\\AppData\\lockr\\secret.vault';
      }
      return undefined;
    });

    await wrapper.find('input[name="name"]').setValue('Alice');
    await wrapper.find('input[name="master_password"]').setValue(STRONG);
    await flushPromises();

    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(wrapper.text()).toContain('Failed to create a new user.');
    expect(wrapper.text()).not.toContain('AppData');
    expect(wrapper.text()).not.toContain('IO error');
  });
});
