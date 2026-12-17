import { computed, h } from 'vue';
import type { VNode } from 'vue';
import {
  IntlErrorCode,
  createIntl,
  createIntlCache,
  type IntlShape
} from '@formatjs/intl';
import { getLoadedCatalogue } from './catalogue';
import type { MessageDescriptor, MessageValues } from './defineMessages';
import { DEFAULT_LOCALE } from './locales';
import { catalogueRevision, locale } from './locale';

export type { MessageDescriptor, MessageValue, MessageValues } from './defineMessages';
export { defineMessages } from './defineMessages';
export {
  DEFAULT_LOCALE,
  LOCALES,
  PSEUDO_LOCALE_TAG,
  getLocaleEntry,
  getSelectableLocaleEntry,
  isSelectableLocale,
  isSelectableStatus,
  selectableLocales
} from './locales';
export type { LocaleEntry, LocaleStatus } from './locales';
export {
  LOCALE_STORAGE_KEY,
  catalogueRevision,
  clearStoredLocale,
  detectLocale,
  dir,
  initLocale,
  locale,
  localeDisplayName,
  matchRegistryLocale,
  readStoredLocale,
  setLocale,
  writeStoredLocale
} from './locale';
export { commonMessages } from './messages/common';
export { navMessages } from './messages/nav';
export { itemsMessages } from './messages/items';
export { kindMessages } from './messages/kind';
export { fieldMessages } from './messages/field';
export { actionMessages } from './messages/action';
export { formMessages } from './messages/form';
export { modalMessages } from './messages/modal';
export { aboutMessages } from './messages/about';
export { colorMessages } from './messages/color';
export { strengthMessages } from './messages/strength';
export { settingsMessages } from './messages/settings';
export { authMessages } from './messages/auth';
export { passwordPolicyMessages } from './messages/passwordPolicy';
export {
  masterPasswordRuleText,
  masterPasswordSuggestionText,
  masterPasswordWarningText,
  passwordStrengthLabel
} from './passwordPolicy';
export { ERROR_MESSAGES, errorBannerMessages, tError } from './errors';
export { BIDI_ISOLATE_END, BIDI_ISOLATE_START, isolate } from './bidi';

/** Fixed allowlist of rich-text tags supported by IntlText. */
export const RICH_TEXT_TAGS = ['strong', 'b', 'bdi', 'em', 'code'] as const;
export type RichTextTag = (typeof RICH_TEXT_TAGS)[number];

const richTextElements: Record<
  RichTextTag,
  (chunks: Array<string | VNode>) => VNode
> = {
  strong: (chunks) => h('strong', null, chunks),
  b: (chunks) => h('b', null, chunks),
  bdi: (chunks) => h('bdi', null, chunks),
  em: (chunks) => h('em', null, chunks),
  code: (chunks) => h('code', null, chunks)
};

const intlCache = createIntlCache();

/**
 * The single reactive IntlShape for the active locale and merged catalogue.
 * Every t(), IntlText, date helper and error renderer consumes this source, so
 * switching locale re-renders them live without a restart.
 */
export const intl = computed<IntlShape<VNode>>(() => {
  // Read these reactive sources so the computed re-evaluates on live switch
  // and when a lazy catalogue finishes loading.
  const activeLocale = locale.value;
  catalogueRevision.value;

  return createIntl<VNode>(
    {
      locale: activeLocale,
      defaultLocale: DEFAULT_LOCALE,
      messages: getLoadedCatalogue(activeLocale),
      defaultRichTextElements: richTextElements,
      // String catalogues are used until/unless AST compilation is adopted.
      onWarn: () => {},
      onError: (error) => {
        // Missing catalogue entries intentionally fall back to the
        // descriptor's English defaultMessage. Format/rich-text errors
        // (including tags outside the allowlist) must surface.
        if (error.code === IntlErrorCode.MISSING_TRANSLATION) return;
        throw error;
      }
    },
    intlCache
  );
});

/** Current IntlShape (reactive when read inside a computed or render). */
export function getIntl(): IntlShape<VNode> {
  return intl.value;
}

type TranslateArgs<V extends MessageValues> = keyof V extends never
  ? []
  : [values: V];

/**
 * Descriptor-only text lookup. Accepts a MessageDescriptor, never a raw ID.
 * Returns text only; rich messages must be rendered with <IntlText>.
 */
export function t<V extends MessageValues>(
  descriptor: MessageDescriptor<V>,
  ...args: TranslateArgs<V>
): string {
  const values = args[0] as MessageValues | undefined;
  const format = intl.value.formatMessage as unknown as (
    message: MessageDescriptor,
    values?: MessageValues
  ) => unknown;
  const result = format(descriptor, values);
  if (typeof result === 'string') return result;
  throw new Error(
    `Message ${descriptor.id} contains rich text; render it with IntlText instead of t()`
  );
}

export type FormattedMessage = string | VNode | Array<string | VNode>;

/** Formats a descriptor into text or Vue VNodes for IntlText. */
export function formatMessageParts<V extends MessageValues>(
  descriptor: MessageDescriptor<V>,
  values?: V
): FormattedMessage {
  const format = intl.value.formatMessage as unknown as (
    message: MessageDescriptor,
    values?: MessageValues
  ) => FormattedMessage;
  return format(descriptor, values);
}

export { IntlText } from './IntlText';
