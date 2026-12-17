import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { computed, createApp, defineComponent, h, nextTick, ref } from 'vue';
import { mount } from '@vue/test-utils';
import {
  IntlText,
  commonMessages,
  defineMessages,
  getIntl,
  intl,
  locale,
  localeDisplayName,
  setLocale,
  settingsMessages,
  t
} from '../../src/i18n';
import { formatDateTime } from '../../src/util/format';
import { mergeCatalogues } from '../../src/i18n/catalogue';
import { clearStoredLocale } from '../../src/i18n/locale';

const testMessages = defineMessages<{
  fallback: { readonly name: string };
  rich: { readonly name: string };
  unknownTag: Record<never, never>;
}>({
  fallback: {
    id: 'test.fallback',
    defaultMessage: 'Hello {name}',
    description: 'test-only fallback descriptor'
  },
  rich: {
    id: 'test.rich',
    defaultMessage: 'A <strong>strong</strong> <b>bold</b> <em>{name}</em> <code>code</code>',
    description: 'test-only rich text descriptor'
  },
  unknownTag: {
    id: 'test.unknownTag',
    defaultMessage: 'Bad <script>tag</script>',
    description: 'test-only disallowed tag descriptor'
  }
});

describe('FormatJS runtime', () => {
  beforeEach(async () => {
    clearStoredLocale();
    await setLocale('en-GB');
  });

  afterEach(() => {
    clearStoredLocale();
  });

  it('falls back to the descriptor defaultMessage, never a raw id', async () => {
    expect(t(testMessages.fallback, { name: 'Ada' })).toBe('Hello Ada');

    await setLocale('en-XA');
    expect(t(testMessages.fallback, { name: 'Ada' })).toBe('Hello Ada');
    expect(t(testMessages.fallback, { name: 'Ada' })).not.toBe('test.fallback');
  });

  it('merges catalogues in English -> base -> exact order', () => {
    expect(
      mergeCatalogues(
        { a: 'en', b: 'en', c: 'en' },
        { a: 'de', b: 'de', c: 'de' },
        { b: 'de-AT', c: 'de-AT' }
      )
    ).toEqual({ a: 'de', b: 'de-AT', c: 'de-AT' });
  });

  it('loads catalogues lazily and switches live with root lang/dir', async () => {
    expect(locale.value).toBe('en-GB');
    expect(document.documentElement.lang).toBe('en-GB');
    expect(document.documentElement.dir).toBe('ltr');

    const label = computed(() => t(settingsMessages.languageLabel));
    expect(label.value).toBe('Language');

    await setLocale('en-XA');
    expect(locale.value).toBe('en-XA');
    expect(document.documentElement.lang).toBe('en-XA');
    expect(document.documentElement.dir).toBe('ltr');
    expect(label.value).not.toBe('Language');
    expect(label.value).toContain('[!!');

    await setLocale('en-GB');
    expect(label.value).toBe('Language');
    expect(document.documentElement.lang).toBe('en-GB');
  });

  it('rejects an unsupported tag without persisting it', async () => {
    clearStoredLocale();
    await expect(setLocale('xx-YY')).rejects.toThrow();
    expect(locale.value).toBe('en-GB');
    expect(localStorage.getItem('lockr.locale')).toBeNull();
  });

  it('renders rich messages with the allowlisted tag set and no v-html', async () => {
    const Host = defineComponent({
      setup() {
        return () =>
          h(IntlText, { message: testMessages.rich, values: { name: 'Ada' } });
      }
    });
    const wrapper = mount(Host);
    expect(wrapper.find('strong').text()).toBe('strong');
    expect(wrapper.find('b').text()).toBe('bold');
    expect(wrapper.find('em').text()).toBe('Ada');
    expect(wrapper.find('code').text()).toBe('code');
    expect(wrapper.html()).not.toContain('v-html');

    const scriptHost = defineComponent({
      setup() {
        return () => h(IntlText, { message: testMessages.unknownTag });
      }
    });
    expect(() => mount(scriptHost)).toThrow();
  });

  it('exposes IntlShape and formats the probe with live locale formatting', async () => {
    const probeDate = new Date(Date.UTC(2026, 11, 6, 15, 4, 5));
    const Probe = defineComponent({
      setup() {
        return () =>
          h(IntlText, {
            message: commonMessages.probe,
            values: {
              language: localeDisplayName(locale.value),
              date: formatDateTime(getIntl(), probeDate)
            }
          });
      }
    });

    const wrapper = mount(Probe);
    const english = wrapper.text();
    expect(english).toContain('British English');
    expect(english).toContain('Sunday');
    expect(wrapper.find('strong').text()).toBe('British English');

    await setLocale('en-XA');
    await nextTick();
    expect(wrapper.text()).not.toBe(english);
    expect(wrapper.text()).toContain('[!!');
    expect(wrapper.find('strong').exists()).toBe(true);
    expect(intl.value.locale).toBe('en-XA');

    await setLocale('ar');
    await nextTick();
    expect(locale.value).toBe('ar');
    expect(document.documentElement.dir).toBe('rtl');
    expect(intl.value.locale).toBe('ar');
    expect(wrapper.text()).not.toContain('[!!');
    expect(wrapper.text()).not.toBe(english);
    expect(wrapper.find('strong').text()).toBe(localeDisplayName('ar'));
    expect(wrapper.text()).toContain('فحص');

    await setLocale('en-GB');
    await nextTick();
    expect(wrapper.text()).toBe(english);
  });

  it('reacts inside ordinary components and exposes the same locale source', async () => {
    const state = ref(0);
    const Probe = defineComponent({
      setup() {
        return () =>
          h('span', { id: 'label' }, [
            `${t(settingsMessages.languageLabel)}:${state.value}`
          ]);
      }
    });
    const wrapper = mount(Probe);
    expect(wrapper.get('#label').text()).toBe('Language:0');

    await setLocale('en-XA');
    await nextTick();
    expect(wrapper.get('#label').text()).not.toContain('Language:0');
    state.value += 1;

    await setLocale('en-GB');
    await nextTick();
    expect(wrapper.get('#label').text()).toBe('Language:1');

    const app = createApp({ render: () => h('div') });
    expect(app).toBeTruthy();
  });
});
