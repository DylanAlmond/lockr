import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { defineComponent, h } from 'vue';
import { mount, flushPromises } from '@vue/test-utils';
import { createRouter, createMemoryHistory, type Router } from 'vue-router';
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import RegisterView from '../../src/components/views/RegisterView.vue';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const mockedInvoke = vi.mocked(tauriInvoke);

const STRONG = 'Marmalade-Quartz-Falcon-91';
const RULES = [
  'At least 12 characters',
  'Strength: Good or better',
  'Not based on your name or the terms: "lockr", "lockr password manager", "master password"'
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
    minimumScore: 3,
    warning: strong ? null : 'Add another word or two',
    suggestions: [],
    rules: [
      { text: RULES[0], met: lengthOk },
      { text: RULES[1], met: strong },
      { text: RULES[2], met: contextOk }
    ],
    errorMessage: strong ? '' : 'Master password must be at least 12 characters long.'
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

  it('hides the rules until the evaluation loads, then renders backend rule text', async () => {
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
    expect(wrapper.text()).toContain('Strength: Weak');
    expect(wrapper.findAll('.password-policy__rules li.met')).toHaveLength(1);
    expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBeDefined();
  });

  it('does not hard-code the thresholds in the rules', async () => {
    const { wrapper } = await mountRegister();
    mockedInvoke.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
      if (command === 'check_master_password') {
        return {
          ...evaluation(String(args?.password ?? '')),
          rules: [
            { text: 'Backend rule A', met: true },
            { text: 'Backend rule B', met: false }
          ]
        };
      }
      return undefined;
    });

    await wrapper.find('input[name="name"]').setValue('Alice');
    await wrapper.find('input[name="master_password"]').setValue('short');
    await flushPromises();

    expect(wrapper.text()).toContain('Backend rule A');
    expect(wrapper.text()).toContain('Backend rule B');
    expect(wrapper.text()).not.toContain('At least 12 characters');
  });

  it('enables submit and shows readiness for a strong password', async () => {
    const { wrapper } = await mountRegister();

    await wrapper.find('input[name="name"]').setValue('Alice');
    await wrapper.find('input[name="master_password"]').setValue(STRONG);
    await flushPromises();

    expect(wrapper.text()).toContain('Strength: Excellent');
    expect(wrapper.findAll('.password-policy__rules li.met')).toHaveLength(3);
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

  it('shows the policy message only when the re-check is a policy rejection', async () => {
    const { wrapper } = await mountRegister();
    let checks = 0;
    mockedInvoke.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
      if (command === 'check_master_password') {
        checks += 1;
        // The first check lets the form submit; the post-failure check is the
        // authoritative policy rejection.
        return checks === 1
          ? evaluation(STRONG)
          : { ...evaluation('short'), errorMessage: 'Master password is too weak.' };
      }
      if (command === 'register_user') {
        throw 'Master password is too weak.';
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
