import tsParser from '@typescript-eslint/parser';
import vueParser from 'vue-eslint-parser';
import formatjs from 'eslint-plugin-formatjs';

// i18n rules are errors per docs/i18n/plan.md section 11 (enforced in the
// final QA slice). The recommended preset's element blocklist is disabled so
// selectordinal and non-gender select are allowed.
const i18nRules = {
  'formatjs/blocklist-elements': 'off',
  'formatjs/prefer-pound-in-plural': 'error',
  'formatjs/no-offset': 'error',
  'formatjs/no-multiple-whitespaces': 'error',
  'formatjs/no-useless-message': 'error',
  'formatjs/enforce-placeholders': 'error',
  'formatjs/no-invalid-icu': 'error',
  'formatjs/enforce-default-message': ['error', 'literal'],
  'formatjs/enforce-description': ['error', 'literal']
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
