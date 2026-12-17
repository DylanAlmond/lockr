import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import LocaleSwitcher from '../../src/components/ui/LocaleSwitcher.vue';
import {
  LOCALE_STORAGE_KEY,
  clearStoredLocale,
  isolate,
  locale,
  localeDisplayName,
  selectableLocales,
  setLocale,
  settingsMessages,
  t
} from '../../src/i18n';

describe('LocaleSwitcher', () => {
  beforeEach(async () => {
    clearStoredLocale();
    await setLocale('en-GB');
  });

  afterEach(() => {
    clearStoredLocale();
  });

  it('lists selectable locales in registry order with autonyms and no flags', () => {
    const wrapper = mount(LocaleSwitcher);
    const options = wrapper.findAll('option');
    const expected = selectableLocales();

    expect(options).toHaveLength(expected.length);
    expect(options.map((option) => option.element.value)).toEqual(
      expected.map((entry) => entry.tag)
    );
    expect(options[0]?.text()).toBe(localeDisplayName('en-GB'));
    expect(wrapper.find('img').exists()).toBe(false);
    expect(wrapper.text()).not.toMatch(/[\u{1F1E6}-\u{1F1FF}]/u);
  });

  it('uses the translated settings.language.label as its accessible name', () => {
    const wrapper = mount(LocaleSwitcher);
    const select = wrapper.get('select');
    expect(select.attributes('aria-label')).toBe('Language');
    expect(select.attributes('aria-label')).toBe(t(settingsMessages.languageLabel));
  });

  it('applies the selected locale immediately and updates autonyms and beta labels', async () => {
    const wrapper = mount(LocaleSwitcher);
    const select = wrapper.get('select');

    // en-XA is a beta locale in the dev registry, so it carries a Beta label.
    expect(wrapper.findAll('option').map((option) => option.text())).toContain(
      `${isolate(localeDisplayName('en-XA'))} (${isolate(t(settingsMessages.languageBeta))})`
    );
    expect(wrapper.find('.locale-beta').exists()).toBe(false);

    await select.setValue('en-XA');
    await vi.waitFor(() => expect(locale.value).toBe('en-XA'));
    await flushPromises();
    await nextTick();

    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('en-XA');
    expect((select.element as HTMLSelectElement).value).toBe('en-XA');
    expect(document.documentElement.lang).toBe('en-XA');
    expect(select.attributes('aria-label')).not.toBe('Language');
    expect(select.attributes('aria-label')).toBe(t(settingsMessages.languageLabel));
    expect(wrapper.get('.locale-beta').text()).toBe(t(settingsMessages.languageBeta));
    expect(wrapper.get('option:checked').text()).toContain(localeDisplayName('en-XA'));

    await select.setValue('en-GB');
    await vi.waitFor(() => expect(locale.value).toBe('en-GB'));
    await flushPromises();
    await nextTick();
    expect(select.attributes('aria-label')).toBe('Language');
    expect(wrapper.find('.locale-beta').exists()).toBe(false);
  });

  it('filters draft locales out of the selectable set', () => {
    expect(
      selectableLocales([
        { tag: 'en-GB', dir: 'ltr', status: 'source' },
        { tag: 'de', dir: 'ltr', status: 'draft' },
        { tag: 'es', dir: 'ltr', status: 'beta' },
        { tag: 'ar', dir: 'rtl', status: 'reviewed', reviewedBy: ['x'], reviewedAt: '2026-12-06' }
      ]).map((entry) => entry.tag)
    ).toEqual(['en-GB', 'es', 'ar']);
  });

  it('falls back to the tag when Intl.DisplayNames cannot resolve a language', () => {
    expect(localeDisplayName('de')).toBe('Deutsch');
    expect(localeDisplayName('%%%')).toBe('%%%');
  });
});
