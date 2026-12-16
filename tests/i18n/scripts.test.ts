import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse, TYPE } from '@formatjs/icu-messageformat-parser';
import { generatePseudoCatalogue, pseudoTranslate } from '../../scripts/i18n-pseudo.mjs';
import { checkI18n } from '../../scripts/i18n-check.mjs';

function collectArguments(ast: ReturnType<typeof parse>): string[] {
  const names: string[] = [];
  const visit = (nodes: ReturnType<typeof parse>) => {
    for (const node of nodes) {
      if (
        node.type === TYPE.argument ||
        node.type === TYPE.number ||
        node.type === TYPE.date ||
        node.type === TYPE.time ||
        node.type === TYPE.select ||
        node.type === TYPE.plural
      ) {
        names.push(node.value);
      }
      if (node.type === TYPE.tag) visit(node.children);
      if (node.type === TYPE.plural || node.type === TYPE.select) {
        for (const option of Object.values(node.options)) visit(option.value);
      }
    }
  };
  visit(ast);
  return names.sort();
}

function collectTags(ast: ReturnType<typeof parse>): string[] {
  const tags: string[] = [];
  const visit = (nodes: ReturnType<typeof parse>) => {
    for (const node of nodes) {
      if (node.type === TYPE.tag) {
        tags.push(node.value);
        visit(node.children);
      }
      if (node.type === TYPE.plural || node.type === TYPE.select) {
        for (const option of Object.values(node.options)) visit(option.value);
      }
    }
  };
  visit(ast);
  return tags.sort();
}

describe('pseudo-locale generation', () => {
  it('transforms literal text while preserving ICU placeholders, tags and plurals', () => {
    const source = 'Probe: <strong>{language}</strong> ({date})';
    const pseudo = pseudoTranslate(source);
    expect(pseudo).toContain('[!!');
    expect(pseudo).not.toBe(source);
    expect(collectArguments(parse(pseudo))).toEqual(collectArguments(parse(source)));
    expect(collectTags(parse(pseudo))).toEqual(collectTags(parse(source)));

    const pluralSource = '{count, plural, one{# item} other{# items}}';
    const pluralPseudo = pseudoTranslate(pluralSource);
    const pluralAst = parse(pluralPseudo);
    expect(pluralAst.some((node) => node.type === TYPE.plural)).toBe(true);
    expect(collectArguments(pluralAst)).toEqual(['count']);
    expect(pluralPseudo).not.toContain('{count, plural');
  });

  it('is deterministic and keeps sorted catalogue keys', () => {
    const source = {
      'b.key': 'Second {value}',
      'a.key': 'First <em>text</em>'
    };
    const first = generatePseudoCatalogue(source);
    const second = generatePseudoCatalogue(source);
    expect(first).toEqual(second);
    expect(Object.keys(first)).toEqual(['a.key', 'b.key']);
    for (const message of Object.values(first)) {
      expect(() => parse(message)).not.toThrow();
    }
  });

  it('writes en-XA.json deterministically when run as a script', () => {
    const root = process.cwd();
    execFileSync(process.execPath, ['scripts/i18n-pseudo.mjs'], { cwd: root });
    const outputPath = join(root, 'src/i18n/locales/en-XA.json');
    const first = readFileSync(outputPath, 'utf8');
    execFileSync(process.execPath, ['scripts/i18n-pseudo.mjs'], { cwd: root });
    const second = readFileSync(outputPath, 'utf8');
    expect(second).toBe(first);

    const source = JSON.parse(
      readFileSync(join(root, 'src/i18n/locales/en-GB.json'), 'utf8')
    );
    const generated = JSON.parse(first);
    expect(Object.keys(generated)).toEqual(Object.keys(source));
    expect(first.endsWith('\n')).toBe(true);
    expect(first).toContain('\n  "common.probe":');
  });
});

function writeFixture(
  root: string,
  files: Record<string, string>
): void {
  for (const [relativePath, contents] of Object.entries(files)) {
    const fullPath = join(root, relativePath);
    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, contents, 'utf8');
  }
}

function catalogueText(messages: Record<string, string>): string {
  const sorted: Record<string, string> = {};
  for (const key of Object.keys(messages).sort()) sorted[key] = messages[key];
  return `${JSON.stringify(sorted, null, 2)}\n`;
}

function registryText(entries: Array<Record<string, unknown>>): string {
  return `export const LOCALES = ${JSON.stringify(entries, null, 2)};\n`;
}

const PLURAL_MESSAGE =
  '{count, plural, one{# item} other{# items}}';

function messagesModule(entries: Record<string, string>): string {
  const descriptors = Object.entries(entries)
    .map(
      ([id, defaultMessage]) =>
        `  ${JSON.stringify(id)}: { id: ${JSON.stringify(id)}, defaultMessage: ${JSON.stringify(defaultMessage)}, description: 'fixture descriptor' }`
    )
    .join(',\n');
  return `export const messages = {\n${descriptors}\n};\n`;
}

describe('i18n-check script', () => {
  it('passes on the repository catalogue and registry', () => {
    const output = execFileSync(process.execPath, ['scripts/i18n-check.mjs'], {
      cwd: process.cwd(),
      encoding: 'utf8'
    });
    expect(output).toContain('i18n-check: ok');
  });

  it('accepts a valid minimal fixture with plural categories and optional error skip', () => {
    const directory = mkdtempSync(join(tmpdir(), 'lockr-i18n-check-'));
    try {
      writeFixture(directory, {
        'src/i18n/locales.ts': registryText([
          { tag: 'en-GB', dir: 'ltr', status: 'source' }
        ]),
        'src/i18n/messages/settings.ts': messagesModule({
          'items.count': PLURAL_MESSAGE
        }),
        'src/i18n/locales/en-GB.json': catalogueText({
          'items.count': PLURAL_MESSAGE
        })
      });
      const result = checkI18n(directory);
      expect(result.failures).toEqual([]);
      expect(result.notes.join('\n')).toContain('ERROR_MESSAGES coverage');
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('detects plural completeness, parity, tags, extra keys and critical gaps', () => {
    const directory = mkdtempSync(join(tmpdir(), 'lockr-i18n-check-'));
    try {
      const ids = {
        'items.count': PLURAL_MESSAGE,
        'action.copyField': 'Copy {field}',
        'action.revealField': 'Reveal {field}',
        'plain.text': 'Plain'
      };
      writeFixture(directory, {
        'src/i18n/locales.ts': registryText([
          { tag: 'en-GB', dir: 'ltr', status: 'source' },
          { tag: 'ar', dir: 'rtl', status: 'beta' }
        ]),
        'src/i18n/messages/settings.ts': messagesModule(ids),
        'src/i18n/locales/en-GB.json': catalogueText(ids),
        'src/i18n/locales/ar.json': catalogueText({
          'items.count': '{count, plural, other{# items}}',
          'action.copyField': 'Copy {label}',
          'plain.text': '<script>Plain</script>',
          'extra.key': 'Extra'
        })
      });
      const { failures } = checkI18n(directory);
      const text = failures.join('\n');
      expect(text).toContain('plural {count} is missing categories for ar');
      expect(text).toContain('placeholder/argument parity mismatch');
      expect(text).toContain('tag parity mismatch');
      expect(text).toContain('tag <script> is not in the allowlist');
      expect(text).toContain('extra key extra.key');
      expect(text).toContain('missing critical key(s): action.revealField');
      expect(text).not.toContain('missing non-critical key(s): items.count');
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('reports missing non-critical keys for beta but fails reviewed locales', () => {
    const directory = mkdtempSync(join(tmpdir(), 'lockr-i18n-check-'));
    try {
      const ids = {
        'items.count': PLURAL_MESSAGE,
        'action.copyField': 'Copy {field}',
        'plain.text': 'Plain'
      };
      writeFixture(directory, {
        'src/i18n/locales.ts': registryText([
          { tag: 'en-GB', dir: 'ltr', status: 'source' },
          { tag: 'de', dir: 'ltr', status: 'beta' },
          {
            tag: 'es',
            dir: 'ltr',
            status: 'reviewed',
            reviewedBy: ['reviewer'],
            reviewedAt: '2026-12-06'
          }
        ]),
        'src/i18n/messages/settings.ts': messagesModule(ids),
        'src/i18n/locales/en-GB.json': catalogueText(ids),
        'src/i18n/locales/de.json': catalogueText({
          'items.count': PLURAL_MESSAGE,
          'action.copyField': 'Copy {field}'
        }),
        'src/i18n/locales/es.json': catalogueText({
          'items.count': PLURAL_MESSAGE,
          'action.copyField': 'Copy {field}'
        })
      });
      const { failures, notes } = checkI18n(directory);
      const failureText = failures.join('\n');
      const noteText = notes.join('\n');
      expect(noteText).toContain('de: missing non-critical key(s): plain.text');
      expect(failureText).toContain('es: missing non-critical key(s): plain.text');
      expect(failureText).toContain('reviewed locales must be complete');
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('validates ERROR_MESSAGES coverage once error contract files exist', () => {
    const directory = mkdtempSync(join(tmpdir(), 'lockr-i18n-check-'));
    try {
      const descriptors = {
        'error.session.none': 'Session ended',
        'error.auth.wrong_password': 'Wrong password'
      };
      writeFixture(directory, {
        'src/i18n/locales.ts': registryText([
          { tag: 'en-GB', dir: 'ltr', status: 'source' }
        ]),
        'src/types/errors.ts':
          "export type ErrorCode = 'session.none' | 'auth.wrong_password';\n",
        'src/i18n/errors.ts': `export const ERROR_MESSAGES = {\n  'session.none': { id: 'error.session.none', defaultMessage: 'Session ended', description: 'x' },\n  'auth.wrong_password': { id: 'error.auth.wrong_password', defaultMessage: 'Wrong password', description: 'x' }\n} as const;\n`,
        'src/i18n/locales/en-GB.json': catalogueText(descriptors)
      });
      const passing = checkI18n(directory);
      expect(passing.failures).toEqual([]);

      writeFileSync(
        join(directory, 'src/i18n/errors.ts'),
        "export const ERROR_MESSAGES = {\n  'session.none': { id: 'error.session.none', defaultMessage: 'Session ended', description: 'x' }\n} as const;\n",
        'utf8'
      );
      const failing = checkI18n(directory);
      const text = failing.failures.join('\n');
      expect(text).toContain('no descriptor with id error.auth.wrong_password');
      expect(text).toContain('ERROR_MESSAGES is missing an entry for auth.wrong_password');
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('fails on an invalid catalogue fixture via the CLI', () => {
    const directory = mkdtempSync(join(tmpdir(), 'lockr-i18n-check-'));
    try {
      writeFileSync(
        join(directory, 'en-GB.json'),
        JSON.stringify(
          { 'common.probe': 'Probe {language}' },
          null,
          2
        ) + '\n'
      );
      const result = (() => {
        try {
          execFileSync(
            process.execPath,
            ['scripts/i18n-check.mjs', '--root', directory],
            { cwd: process.cwd(), encoding: 'utf8', stdio: 'pipe' }
          );
          return { status: 0, stderr: '' };
        } catch (error) {
          const failure = error as { status?: number; stderr?: string };
          return { status: failure.status ?? 1, stderr: String(failure.stderr ?? '') };
        }
      })();
      expect(result.status).not.toBe(0);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
