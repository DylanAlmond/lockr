import { defineMessages } from '../defineMessages';

export const aboutMessages = defineMessages<{
  version: { readonly version: string };
  description: Record<never, never>;
  copyright: { readonly year: number };
}>({
  version: {
    id: 'about.version',
    defaultMessage: 'Version Beta {version}',
    description:
      'Version label in the About modal; version is the build version supplied by the Tauri app API'
  },
  description: {
    id: 'about.description',
    defaultMessage:
      'A desktop application built with <strong>Tauri</strong>, <strong>Vue</strong>, and <strong>TypeScript</strong>.',
    description:
      'About modal description naming the technologies used; product names stay untranslated'
  },
  copyright: {
    id: 'about.copyright',
    defaultMessage: '© {year} Dylan Almond',
    description:
      'Copyright line in the About modal; keep the © symbol and Dylan Almond literal, year is the Gregorian current year'
  }
});
