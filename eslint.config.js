import tsParser from '@typescript-eslint/parser';
import vueParser from 'vue-eslint-parser';
import formatjs from 'eslint-plugin-formatjs';

// i18n rules start at warn per docs/i18n/plan.md section 11 and flip to
// error in the final QA slice. The recommended preset's element blocklist is
// disabled so selectordinal and non-gender select are allowed.
const i18nRules = {
  'formatjs/blocklist-elements': 'off',
  'formatjs/prefer-pound-in-plural': 'warn',
  'formatjs/no-offset': 'warn',
  'formatjs/no-multiple-whitespaces': 'warn',
  'formatjs/no-useless-message': 'warn',
  'formatjs/enforce-placeholders': 'warn',
  'formatjs/no-invalid-icu': 'warn',
  'formatjs/enforce-default-message': ['warn', 'literal'],
  'formatjs/enforce-description': ['warn', 'literal']
};

export default [
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      'src-tauri/**',
      'e2e/**',
      'docs/**',
      'coverage/**',
      '**/*.d.ts'
    ]
  },
  {
    files: ['**/*.vue'],
    languageOptions: {
      parser: vueParser,
      parserOptions: {
        parser: tsParser,
        ecmaVersion: 'latest',
        sourceType: 'module',
        extraFileExtensions: ['.vue']
      }
    },
    plugins: { formatjs },
    rules: i18nRules
  },
  {
    files: ['**/*.{ts,tsx,js,mjs}'],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module'
      }
    },
    plugins: { formatjs },
    rules: i18nRules
  }
];
