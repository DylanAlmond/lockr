import { defineMessages } from '../defineMessages';

export const commonMessages = defineMessages<{
  probe: { readonly language: string; readonly date: string };
}>({
  probe: {
    id: 'common.probe',
    defaultMessage: 'Probe: <strong>{language}</strong> ({date})',
    description:
      'Temporary end-to-end i18n probe shown in Settings: active language autonym and locale-formatted date'
  }
});
