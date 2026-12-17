import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick } from 'vue';
import { mount, flushPromises } from '@vue/test-utils';
import { createRouter, createMemoryHistory } from 'vue-router';
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import ErrorBanner from '../../src/components/ui/ErrorBanner.vue';
import RegisterView from '../../src/components/views/RegisterView.vue';
import { useVault } from '../../src/composables/useVault';
import { useUser } from '../../src/composables/useUser';
import { useErrorStore } from '../../src/stores/errorStore';
import {
  ERROR_CODES,
  ALLOWED_ERROR_PARAM_KEYS,
  apiError,
  isApiError,
  parseAppError
} from '../../src/types/errors';
import { ERROR_MESSAGES, tError } from '../../src/i18n/errors';
import { isSessionExpiredError } from '../../src/util/ipc';
import { clearStoredLocale, isolate, locale, setLocale, t } from '../../src/i18n';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const mockedInvoke = vi.mocked(tauriInvoke);

const PARAM_SAMPLES: Partial<Record<string, Record<string, string | number>>> = {
  'validation.card_expiry_range': { min: 1, max: 12, value: 13 },
  'validation.unknown_secret_field': { field: 'card_number' },
  'validation.too_long': { field: 'display_name', max: 256 },
  'validation.too_many_tags': { max: 32 },
  'validation.password_too_short': { min: 12 },
  'validation.password_too_long': { max: 1024 },
  'validation.required': { field: 'username' },
  'file.too_large': { max: 5 * 1024 * 1024 },
  'request.invalid_id': { argument: 'vault_id' }
};

describe('parseAppError', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('normalises strings and unknown rejections to internal.unexpected', () => {
    for (const rejection of [
      'something failed',
      new Error('boom'),
      null,
      undefined,
      42,
      [],
      { code: 123, params: {} },
      { code: 'future.backend_code', params: { field: 'x' } }
    ]) {
      expect(parseAppError(rejection)).toEqual({
        code: 'internal.unexpected',
        params: {}
      });
    }
  });

  it('keeps known codes and allowlisted scalar params from structured objects', () => {
    expect(
      parseAppError({
        code: 'validation.card_expiry_range',
        params: { min: 1, max: 12, value: 13 }
      })
    ).toEqual({
      code: 'validation.card_expiry_range',
      params: { min: 1, max: 12, value: 13 }
    });

    expect(
      parseAppError({
        code: 'validation.required',
        params: {
          field: 'username',
          path: '/secret/path',
          min: true,
          max: { nested: 1 },
          extra: 'dropped'
        }
      })
    ).toEqual({
      code: 'validation.required',
      params: { field: 'username' }
    });

    expect(parseAppError({ code: 'validation.required' })).toEqual({
      code: 'validation.required',
      params: {}
    });
    expect(parseAppError({ code: 'validation.required', params: 'bad' })).toEqual({
      code: 'validation.required',
      params: {}
    });
  });

  it('accepts local codes and preserves allowlisted scalar params', () => {
    const local = apiError('file.too_large', { max: 123 });
    expect(parseAppError(local)).toEqual({ code: 'file.too_large', params: { max: 123 } });
    expect(isApiError(local)).toBe(true);
    expect(isApiError('file.too_large')).toBe(false);
    expect(isApiError({ code: 'unknown.code', params: {} })).toBe(false);
  });

  it('logs unknown backend codes in development only', () => {
    parseAppError({ code: 'future.cause', params: {} });
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining('future.cause')
    );
  });
});

describe('tError and error catalogue coverage', () => {
  beforeEach(async () => {
    clearStoredLocale();
    await setLocale('en-GB');
  });

  afterEach(async () => {
    clearStoredLocale();
    await setLocale('en-GB');
  });

  it('has an error.<code> descriptor and en-GB catalogue entry for every ErrorCode', () => {
    const catalogue = JSON.parse(
      readFileSync(join(process.cwd(), 'src/i18n/locales/en-GB.json'), 'utf8')
    ) as Record<string, string>;

    for (const code of ERROR_CODES) {
      expect(ERROR_MESSAGES[code]?.id).toBe(`error.${code}`);
      expect(Object.hasOwn(catalogue, `error.${code}`)).toBe(true);
    }
  });

  it('renders local and backend codes with params', () => {
    expect(tError(apiError('validation.login_required'))).toBe(
      'Please select a user and enter a master password.'
    );
    expect(tError(apiError('validation.password_policy'))).toBe(
      'Choose a master password that meets the rules below.'
    );
    expect(tError(apiError('file.not_image'))).toBe(
      'Unsupported image format. Use PNG, JPEG or WebP.'
    );
    expect(
      tError({
        code: 'validation.card_expiry_range',
        params: { min: 1, max: 12, value: 13 }
      })
    ).toBe('Card expiry month must be between 1 and 12, got 13.');
    expect(tError(apiError('request.invalid_id', { argument: 'vault_id' }))).toBe(
      `Invalid ${isolate('vault_id')}.`
    );
  });

  it('renders every error code without throwing', () => {
    for (const code of ERROR_CODES) {
      const error = apiError(code, PARAM_SAMPLES[code] ?? {});
      const message = tError(error);
      expect(message.length).toBeGreaterThan(0);
      expect(message).not.toContain(`error.${code}`);
    }
  });

  it('falls back to internal.unexpected for unknown, malformed or string errors', () => {
    const fallback = t(ERROR_MESSAGES['internal.unexpected']);
    expect(fallback).toBe('Something went wrong.');
    expect(tError('legacy backend prose')).toBe(fallback);
    expect(tError({ code: 'newer.unknown_code', params: {} })).toBe(fallback);
    expect(tError(null)).toBe(fallback);
  });

  it('updates error text live when the locale switches', async () => {
    const error = apiError('auth.wrong_password');
    expect(tError(error)).toBe('Wrong master password.');

    await setLocale('ar');
    expect(locale.value).toBe('ar');
    expect(document.documentElement.dir).toBe('rtl');
    expect(tError(error)).toBe('كلمة المرور الرئيسية غير صحيحة.');

    await setLocale('en-XA');
    const pseudo = tError(error);
    expect(locale.value).toBe('en-XA');
    expect(pseudo).not.toBe('Wrong master password.');
    expect(tError(error)).toBe(pseudo);

    await setLocale('en-GB');
    expect(tError(error)).toBe('Wrong master password.');
  });

  it('detects session expiry from the structured code only', () => {
    expect(isSessionExpiredError({ code: 'session.expired', params: {} })).toBe(true);
    expect(isSessionExpiredError('session expired')).toBe(false);
    expect(isSessionExpiredError({ code: 'session.none', params: {} })).toBe(false);
  });
});

describe('error store', () => {
  beforeEach(() => {
    useErrorStore().clear();
  });

  it('sets parsed errors and clears on demand', () => {
    const store = useErrorStore();
    expect(store.current.value).toBeNull();

    store.set({ code: 'vault.locked', params: {} });
    expect(store.current.value).toEqual({ code: 'vault.locked', params: {} });

    store.set('unstructured failure');
    expect(store.current.value).toEqual({ code: 'internal.unexpected', params: {} });

    store.clear();
    expect(store.current.value).toBeNull();
  });

  it('is set by useVault catches and cleared by a successful operation', async () => {
    vi.clearAllMocks();
    const store = useErrorStore();
    const vault = useVault();

    mockedInvoke.mockRejectedValueOnce({ code: 'vault.not_found', params: {} });
    await expect(vault.getVaultById('missing')).resolves.toBeNull();
    expect(store.current.value).toEqual({ code: 'vault.not_found', params: {} });

    mockedInvoke.mockResolvedValueOnce({ id: 'vault-1', name: 'Personal', color: '#6240BF' });
    await expect(vault.getVaultById('vault-1')).resolves.toMatchObject({ id: 'vault-1' });
    expect(store.current.value).toBeNull();
  });

  it('is set by useUser catches and cleared by a successful operation', async () => {
    vi.clearAllMocks();
    const store = useErrorStore();
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: defineComponent({ render: () => h('div') }) }]
    });
    await router.push('/');
    await router.isReady();

    let api: ReturnType<typeof useUser> | null = null;
    const Probe = defineComponent({
      setup() {
        api = useUser();
        return () => h('div');
      }
    });
    const wrapper = mount(Probe, { global: { plugins: [router] } });
    await flushPromises();

    mockedInvoke.mockRejectedValueOnce({ code: 'user.not_registered', params: {} });
    await expect(api!.getUsers()).resolves.toBeNull();
    expect(store.current.value).toEqual({ code: 'user.not_registered', params: {} });

    mockedInvoke.mockResolvedValueOnce([]);
    await expect(api!.getUsers()).resolves.toEqual([]);
    expect(store.current.value).toBeNull();
    wrapper.unmount();
  });
});

describe('ErrorBanner', () => {
  beforeEach(async () => {
    useErrorStore().clear();
    clearStoredLocale();
    await setLocale('en-GB');
  });

  afterEach(async () => {
    useErrorStore().clear();
    clearStoredLocale();
    await setLocale('en-GB');
  });

  it('renders an assertive alert with the mapped message and translated dismiss label', () => {
    const store = useErrorStore();
    store.set(apiError('validation.card_expiry_range', { min: 1, max: 12, value: 13 }));

    const wrapper = mount(ErrorBanner);
    const alert = wrapper.get('[role="alert"]');
    expect(alert.attributes('aria-live')).toBe('assertive');
    expect(alert.text()).toContain('Card expiry month must be between 1 and 12, got 13.');

    const dismiss = wrapper.get('button');
    expect(dismiss.attributes('aria-label')).toBe('Dismiss');
    expect(dismiss.attributes('title')).toBe('Dismiss');
    expect(dismiss.text()).toBe('Dismiss');
    expect(wrapper.get('[role="alert"]').classes()).toContain('error-banner--workspace');
  });

  it('supports the constrained auth placement and is mounted by the layouts, not the app root', () => {
    const store = useErrorStore();
    store.set(apiError('auth.wrong_password'));
    const wrapper = mount(ErrorBanner, { props: { placement: 'auth' } });
    expect(wrapper.get('[role="alert"]').classes()).toContain('error-banner--auth');

    const app = readFileSync(join(process.cwd(), 'src/App.vue'), 'utf8');
    const shell = readFileSync(
      join(process.cwd(), 'src/components/layout/AppShell.vue'),
      'utf8'
    );
    const login = readFileSync(
      join(process.cwd(), 'src/components/views/LoginView.vue'),
      'utf8'
    );
    expect(app).not.toContain('<ErrorBanner');
    expect(shell).toContain('<ErrorBanner placement="workspace" />');
    expect(login).toContain('<ErrorBanner placement="auth" />');
    wrapper.unmount();
  });

  it('is dismissed and clears the store when the dismiss button is clicked', async () => {
    const store = useErrorStore();
    store.set(apiError('auth.wrong_password'));
    const wrapper = mount(ErrorBanner);
    expect(wrapper.find('[role="alert"]').exists()).toBe(true);

    await wrapper.get('button').trigger('click');
    expect(store.current.value).toBeNull();
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
  });

  it('updates message and dismiss label live when the locale switches', async () => {
    const store = useErrorStore();
    store.set(apiError('auth.wrong_password'));
    const wrapper = mount(ErrorBanner);
    const englishMessage = wrapper.get('[role="alert"]').text();
    const englishLabel = wrapper.get('button').attributes('aria-label');

    await setLocale('en-XA');
    await nextTick();
    expect(wrapper.get('[role="alert"]').text()).not.toBe(englishMessage);
    expect(wrapper.get('button').attributes('aria-label')).not.toBe(englishLabel);

    await setLocale('en-GB');
    await nextTick();
    expect(wrapper.get('[role="alert"]').text()).toBe(englishMessage);
    expect(wrapper.get('button').attributes('aria-label')).toBe(englishLabel);
  });
});

describe('inline auth errors', () => {
  beforeEach(async () => {
    useErrorStore().clear();
    clearStoredLocale();
    await setLocale('en-GB');
  });

  afterEach(async () => {
    useErrorStore().clear();
    clearStoredLocale();
    await setLocale('en-GB');
  });

  it('renders RegisterView validation errors through tError and updates live', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: defineComponent({ render: () => h('div') }) },
        { path: '/auth/new', component: RegisterView },
        { path: '/all-items', component: defineComponent({ render: () => h('div') }) }
      ]
    });
    await router.push('/auth/new');
    await router.isReady();

    const wrapper = mount(RegisterView, { global: { plugins: [router] } });
    await flushPromises();
    await wrapper.get('form').trigger('submit');
    await nextTick();

    expect(wrapper.get('.error-text').text()).toBe(
      'Please enter a name and a master password.'
    );

    await setLocale('en-XA');
    await nextTick();
    expect(wrapper.get('.error-text').text()).not.toBe(
      'Please enter a name and a master password.'
    );

    await setLocale('en-GB');
    await nextTick();
    expect(wrapper.get('.error-text').text()).toBe(
      'Please enter a name and a master password.'
    );
  });

  it('keeps RegisterView inline error state in the shared error store', async () => {
    const store = useErrorStore();
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: defineComponent({ render: () => h('div') }) },
        { path: '/auth/new', component: RegisterView },
        { path: '/all-items', component: defineComponent({ render: () => h('div') }) }
      ]
    });
    await router.push('/auth/new');
    await router.isReady();

    const wrapper = mount(RegisterView, { global: { plugins: [router] } });
    await flushPromises();
    await wrapper.get('form').trigger('submit');
    await nextTick();

    const validation = apiError('validation.registration_required');
    expect(store.current.value).toEqual(validation);
    expect(wrapper.get('.error-text').text()).toBe(tError(validation));

    store.set(apiError('auth.registration_failed'));
    await nextTick();
    expect(wrapper.get('.error-text').text()).toBe(
      'Failed to create a new user.'
    );

    store.clear();
    await nextTick();
    expect(wrapper.find('.error-text').exists()).toBe(false);
  });
});

describe('error params allowlist', () => {
  it('matches the backend allowlist keys', () => {
    expect([...ALLOWED_ERROR_PARAM_KEYS]).toEqual([
      'field',
      'kind',
      'min',
      'max',
      'value',
      'argument'
    ]);
  });
});
