import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkI18n } from '../../scripts/i18n-check.mjs';
import { scaffoldLocale } from '../../scripts/i18n-new.mjs';
import { isSelectableStatus } from '../../src/i18n/locales';

const temporaryDirectories: string[] = [];

function makeDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), 'lockr-i18n-new-'));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
});

function write(root: string, relativePath: string, contents: string): void {
  const fullPath = join(root, relativePath);
  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, contents, 'utf8');
}

const REGISTRY = `export type LocaleStatus = 'source' | 'reviewed' | 'beta' | 'draft';

export interface LocaleEntry {
  tag: string;
  dir: 'ltr' | 'rtl';
  status: LocaleStatus;
  reviewedBy?: string[];
  reviewedAt?: string;
}

const BASE_LOCALES: readonly LocaleEntry[] = [
  { tag: 'en-GB', dir: 'ltr', status: 'source' }
];

export const LOCALES: readonly LocaleEntry[] = import.meta.env.DEV
  ? [...BASE_LOCALES]
  : BASE_LOCALES;
`;

const SOURCE_CATALOGUE = '{\r\n  "a.key": "A",\r\n  "b.key": "B"\r\n}\r\n';
const SORTED_LF_CATALOGUE = '{\n  "a.key": "A",\n  "b.key": "B"\n}\n';
const DESCRIPTORS = `export const messages = {
  'a.key': { id: 'a.key', defaultMessage: 'A', description: 'fixture descriptor' },
  'b.key': { id: 'b.key', defaultMessage: 'B', description: 'fixture descriptor' }
};
`;

function writeMinimalProject(root: string): void {
  write(root, 'src/i18n/locales.ts', REGISTRY);
  write(root, 'src/i18n/locales/en-GB.json', SOURCE_CATALOGUE);
  write(root, 'src/i18n/messages/common.ts', DESCRIPTORS);
}

describe('i18n-new scaffolding', () => {
  it('copies en-GB.json as sorted LF JSON and appends a draft registry entry', () => {
    const directory = makeDirectory();
    writeMinimalProject(directory);

    const result = scaffoldLocale(directory, 'fr', 'ltr');

    expect(result.entry).toEqual({ tag: 'fr', dir: 'ltr', status: 'draft' });
    expect(isSelectableStatus(result.entry.status)).toBe(false);
    expect(readFileSync(join(directory, 'src/i18n/locales/fr.json'), 'utf8')).toBe(
      SORTED_LF_CATALOGUE
    );

    const registry = readFileSync(join(directory, 'src/i18n/locales.ts'), 'utf8');
    expect(registry).toContain(
      "  { tag: 'en-GB', dir: 'ltr', status: 'source' },\n  { tag: 'fr', dir: 'ltr', status: 'draft' }\n];"
    );
    expect(checkI18n(directory).failures).toEqual([]);
  });

  it('appends after an existing reviewed entry that has an array property', () => {
    const directory = makeDirectory();
    writeMinimalProject(directory);
    write(
      directory,
      'src/i18n/locales.ts',
      REGISTRY.replace(
        "  { tag: 'en-GB', dir: 'ltr', status: 'source' }\n",
        [
          "  { tag: 'en-GB', dir: 'ltr', status: 'source' },",
          "  { tag: 'de', dir: 'ltr', status: 'reviewed', reviewedBy: ['DylanAlmond'], reviewedAt: '2026-12-06' }",
          '',
          ''
        ].join('\n')
      )
    );

    scaffoldLocale(directory, 'ar', 'rtl');

    const registry = readFileSync(join(directory, 'src/i18n/locales.ts'), 'utf8');
    expect(registry).toContain("  { tag: 'de', dir: 'ltr', status: 'reviewed'");
    expect(registry).toContain(
      "  { tag: 'ar', dir: 'rtl', status: 'draft' }\n];"
    );
  });

  it('refuses a tag that is already in the registry without modifying files', () => {
    const directory = makeDirectory();
    writeMinimalProject(directory);
    const registryBefore = readFileSync(join(directory, 'src/i18n/locales.ts'), 'utf8');

    expect(() => scaffoldLocale(directory, 'en-GB', 'ltr')).toThrow(/already in the registry/i);
    expect(readFileSync(join(directory, 'src/i18n/locales.ts'), 'utf8')).toBe(registryBefore);
    expect(existsSync(join(directory, 'src/i18n/locales/fr.json'))).toBe(false);
  });

  it('refuses an existing catalogue file even when it has no registry entry', () => {
    const directory = makeDirectory();
    writeMinimalProject(directory);
    write(directory, 'src/i18n/locales/fr.json', '{}\n');
    const registryBefore = readFileSync(join(directory, 'src/i18n/locales.ts'), 'utf8');

    expect(() => scaffoldLocale(directory, 'fr', 'ltr')).toThrow(/already exists/i);
    expect(readFileSync(join(directory, 'src/i18n/locales.ts'), 'utf8')).toBe(registryBefore);
    expect(readFileSync(join(directory, 'src/i18n/locales/fr.json'), 'utf8')).toBe('{}\n');
  });

  it('rejects non-canonical tags, the pseudo-locale and invalid directions', () => {
    const directory = makeDirectory();
    writeMinimalProject(directory);

    expect(() => scaffoldLocale(directory, 'de_DE', 'ltr')).toThrow(/canonical|BCP-47/i);
    expect(() => scaffoldLocale(directory, 'not a tag', 'ltr')).toThrow(/canonical|BCP-47/i);
    expect(() => scaffoldLocale(directory, 'en-XA', 'ltr')).toThrow(/pseudo/i);
    expect(() => scaffoldLocale(directory, 'fr', 'ttb' as 'ltr')).toThrow(/dir/i);
  });

  it('scaffolds through the CLI and refuses a second run with a non-zero exit code', () => {
    const directory = makeDirectory();
    writeMinimalProject(directory);
    const script = join(process.cwd(), 'scripts/i18n-new.mjs');

    const output = execFileSync(
      process.execPath,
      [script, 'ar', '--dir', 'rtl', '--root', directory],
      { cwd: process.cwd(), encoding: 'utf8' }
    );
    expect(output).toContain('ar');
    expect(readFileSync(join(directory, 'src/i18n/locales.ts'), 'utf8')).toContain(
      "{ tag: 'ar', dir: 'rtl', status: 'draft' }"
    );

    let status = 0;
    let stderr = '';
    try {
      execFileSync(
        process.execPath,
        [script, 'ar', '--dir', 'rtl', '--root', directory],
        { cwd: process.cwd(), encoding: 'utf8', stdio: 'pipe' }
      );
    } catch (error) {
      const failure = error as { status?: number; stderr?: string };
      status = failure.status ?? 1;
      stderr = String(failure.stderr ?? '');
    }
    expect(status).not.toBe(0);
    expect(stderr).toMatch(/already in the registry/i);
  });
});
