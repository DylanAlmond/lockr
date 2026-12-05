import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { defineComponent, h } from 'vue';
import { mount, flushPromises } from '@vue/test-utils';
import { createRouter, createMemoryHistory, type Router } from 'vue-router';
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import RegisterView from '../../src/components/views/RegisterView.vue';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const mockedInvoke = vi.mocked(tauriInvoke);

const STRONG = 'Marmalade-Quartz-Falcon-91';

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
  return {
    acceptable: strong,
    lengthOk: password.length >= 12,
    strengthOk: strong,
    score: strong ? 4 : 1,
    minimumLength: 12,
    minimumScore: 3,
    warning: strong ? null : 'Add another word or two',
    suggestions: []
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

  it('shows the rules before submit and disables submit for a weak password', async () => {
    const { wrapper } = await mountRegister();

    expect(wrapper.text()).toContain('At least 12 characters');
    expect(wrapper.text()).toContain('Strength score 3 of 4 or higher');
    expect(wrapper.text()).toContain('Not based on your name, Lockr');

    await wrapper.find('input[name="name"]').setValue('Alice');
    await wrapper.find('input[name="master_password"]').setValue('short');
    await flushPromises();

    expect(mockedInvoke).toHaveBeenCalledWith('check_master_password', {
      name: 'Alice',
      password: 'short'
    });
    expect(wrapper.text()).toContain('Strength: 1 / 4');
    expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBeDefined();
  });

  it('enables submit and shows readiness for a strong password', async () => {
    const { wrapper } = await mountRegister();

    await wrapper.find('input[name="name"]').setValue('Alice');
    await wrapper.find('input[name="master_password"]').setValue(STRONG);
    await flushPromises();

    expect(wrapper.text()).toContain('Strength: 4 / 4');
    expect(wrapper.text()).toContain('ready');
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

  it('surfaces the core policy error if registration is rejected', async () => {
    const { wrapper } = await mountRegister();
    mockedInvoke.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
      if (command === 'check_master_password') {
        return evaluation(String(args?.password ?? ''));
      }
      if (command === 'register_user') {
        throw 'Master password is too weak. Use at least 12 characters...';
      }
      return undefined;
    });

    await wrapper.find('input[name="name"]').setValue('Alice');
    await wrapper.find('input[name="master_password"]').setValue(STRONG);
    await flushPromises();

    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(wrapper.text()).toContain('Master password is too weak');
  });
});
