import { Fragment, defineComponent, h, type PropType } from 'vue';
import { formatMessageParts } from './index';
import type { MessageDescriptor, MessageValues } from './defineMessages';

/**
 * Renders a (possibly rich-text) descriptor. formatMessage returns a string
 * or an array of strings/VNodes; rich tags are mapped by the runtime's fixed
 * allowlist and rendered as real elements, never via v-html.
 */
export const IntlText = defineComponent({
  name: 'IntlText',
  props: {
    message: {
      type: Object as PropType<MessageDescriptor<MessageValues>>,
      required: true
    },
    values: {
      type: Object as PropType<MessageValues>,
      default: undefined
    }
  },
  setup(props) {
    return () => {
      const rendered = formatMessageParts(
        props.message,
        props.values as MessageValues | undefined
      );
      if (typeof rendered === 'string') return rendered;
      if (Array.isArray(rendered)) return h(Fragment, rendered);
      return rendered;
    };
  }
});
