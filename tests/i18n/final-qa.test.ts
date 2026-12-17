import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { auditCopy, looksLikeCopy } from '../../scripts/i18n-copy-audit.mjs';

function withFixture(
  files: Record<string, string>,
  run: (root: string) => void
): void {
  const root = mkdtempSync(join(tmpdir(), 'lockr-i18n-copy-'));
  try {
    for (const [relativePath, contents] of Object.entries(files)) {
      const fullPath = join(root, relativePath);
      mkdirSync(dirname(fullPath), { recursive: true });
      writeFileSync(fullPath, contents, 'utf8');
    }
    run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const FORMATJS_RULES = [
  'prefer-pound-in-plural',
  'no-offset',
  'no-multiple-whitespaces',
  'no-useless-message',
  'enforce-placeholders',
  'no-invalid-icu',
  'enforce-default-message',
  'enforce-description'
];

describe('final QA static guards', () => {
  it('keeps the repository free of hardcoded copy and String(e)', () => {
    const result = auditCopy(process.cwd());
    expect(result.failures).toEqual([]);
    expect(result.filesChecked).toBeGreaterThan(0);
    expect(result.templatesChecked).toBeGreaterThan(0);
  });

  it('catches static template text, text attributes and template expression copy', () => {
    withFixture(
      {
        'src/components/Bad.vue': `
          <template>
            <p>Hardcoded text</p>
            <button aria-label="Delete item" placeholder="Type here">x</button>
            <span>{{ ok ? 'Yes' : 'No' }}</span>
          </template>
          <script setup lang="ts">
            const ok = true;
          </script>
        `
      },
      (root) => {
        const text = auditCopy(root).failures.join('\n');
        expect(text).toContain('Hardcoded text');
        expect(text).toContain('aria-label attribute "Delete item"');
        expect(text).toContain('placeholder attribute "Type here"');
        expect(text).toContain('template expression "Yes"');
        expect(text).toContain('template expression "No"');
      }
    );
  });

  it('catches non-Latin hardcoded template text and text attributes in any script', () => {
    withFixture(
      {
        'src/components/NonLatin.vue': `
          <template>
            <p>حذف العنصر</p>
            <span>מחק פריט</span>
            <strong>删除项目</strong>
            <button aria-label="حذف العنصر" title="删除">x</button>
            <i>123 — © …</i>
          </template>
          <script setup lang="ts">
            const brand = 'Lockr';
            const product = 'Visa';
          </script>
        `
      },
      (root) => {
        const text = auditCopy(root).failures.join('\n');
        expect(text).toContain('hardcoded static template text "حذف العنصر"');
        expect(text).toContain('hardcoded static template text "מחק פריט"');
        expect(text).toContain('hardcoded static template text "删除项目"');
        expect(text).toContain('hardcoded aria-label attribute "حذف العنصر"');
        expect(text).toContain('hardcoded title attribute "删除"');
        expect(text).not.toContain('123');
        expect(text).not.toContain('©');
        expect(text).not.toContain('Lockr');
        expect(text).not.toContain('Visa');
      }
    );
  });

  it('catches hardcoded script copy and String(e) but allows technical and developer strings', () => {
    withFixture(
      {
        'src/util/bad.ts': `
          export function failure(e: unknown) {
            const label = 'Save changes';
            console.error('Icon upload failed:', e);
            throw new Error('Developer-facing invariant failure');
            return label + String(e);
          }
        `,
        'src/components/Clean.vue': `
          <template>
            <button :aria-label="label" @click="handler()">{{ label }}</button>
          </template>
          <script setup lang="ts">
            import { commonMessages, t } from '../i18n';
            const label = t(commonMessages.save);
            function handler() {}
            const route = '/settings';
            const eventName = 'update:modelValue';
            const style = 'var(--color-accent)';
            const mode = 'edit';
            console.warn('technical diagnostic', route, eventName, style, mode);
          </script>
        `
      },
      (root) => {
        const failures = auditCopy(root).failures;
        const text = failures.join('\n');
        expect(text).toContain('hardcoded user-facing copy "Save changes"');
        expect(text).toContain('String(error) stringification is forbidden');
        expect(text).not.toContain('Icon upload failed');
        expect(text).not.toContain('Developer-facing invariant failure');
        expect(failures.every((failure) => failure.startsWith('src/util/bad.ts'))).toBe(true);
      }
    );
  });

  it('honours the documented exempt files and prefixes', () => {
    withFixture(
      {
        'src/seed.ts': `export const demo = 'Demo password for Ada';`,
        'src/support-gate.ts': `export const message = 'Lockr cannot run on this Linux system';`,
        'src/i18n/messages/common.ts': `export const probe = { id: 'x', defaultMessage: 'Save Changes', description: 'desc' };`
      },
      (root) => {
        expect(auditCopy(root).failures).toEqual([]);
      }
    );
  });

  it('enforces the i18n lint rules at error severity', () => {
    const config = readFileSync(join(process.cwd(), 'eslint.config.js'), 'utf8');
    expect(config).not.toMatch(/['"]warn['"]/);
    for (const rule of FORMATJS_RULES) {
      expect(config).toContain(`'formatjs/${rule}':`);
    }
    expect(config).toContain(`'formatjs/enforce-default-message': ['error', 'literal']`);
    expect(config).toContain(`'formatjs/enforce-description': ['error', 'literal']`);
    expect(config).not.toMatch(/formatjs\/(?!blocklist-elements)[^']*':\s*'(?:off|warn)'/);
  });
});

describe('looksLikeCopy', () => {
  it('distinguishes copy from identifiers and technical literals', () => {
    expect(looksLikeCopy('Delete item')).toBe(true);
    expect(looksLikeCopy('Delete')).toBe(true);
    expect(looksLikeCopy('OK')).toBe(true);
    expect(looksLikeCopy('حذف')).toBe(true);
    expect(looksLikeCopy('حذف العنصر')).toBe(true);
    expect(looksLikeCopy('edit')).toBe(false);
    expect(looksLikeCopy('/settings')).toBe(false);
    expect(looksLikeCopy('update:modelValue')).toBe(false);
    expect(looksLikeCopy('var(--color-accent)')).toBe(false);
    expect(looksLikeCopy('Escape')).toBe(false);
    expect(looksLikeCopy('Lockr')).toBe(false);
  });
});
