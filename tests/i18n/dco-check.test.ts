import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkDco, hasSignedOffBy } from '../../scripts/dco-check.mjs';

const temporaryDirectories: string[] = [];

function makeRepository(): string {
  const directory = mkdtempSync(join(tmpdir(), 'lockr-dco-'));
  temporaryDirectories.push(directory);
  git(directory, ['init', '--quiet']);
  return directory;
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
});

function git(cwd: string, args: string[]): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: 'pipe'
  });
}

function writeFile(root: string, relativePath: string, contents: string): void {
  const fullPath = join(root, relativePath);
  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, contents, 'utf8');
}

function commit(root: string, message: string): string {
  git(root, ['add', '--all']);
  git(root, [
    '-c',
    'user.name=Test Contributor',
    '-c',
    'user.email=contributor@example.com',
    '-c',
    'commit.gpgsign=false',
    'commit',
    '--quiet',
    '-m',
    message
  ]);
  return git(root, ['rev-parse', 'HEAD']).trim();
}

function seedBaseCommit(root: string): string {
  writeFile(root, 'src/i18n/locales/en-GB.json', '{\n  "a.key": "A"\n}\n');
  return commit(root, 'Initial catalogue');
}

describe('dco-check', () => {
  it('recognises valid Signed-off-by trailers only', () => {
    expect(hasSignedOffBy('Change\n\nSigned-off-by: Test User <test@example.com>\n')).toBe(true);
    expect(hasSignedOffBy('Change\n\nsigned-off-by: Test User <test@example.com>')).toBe(true);
    expect(hasSignedOffBy('Change\n\nSigned-off-by: Test User')).toBe(false);
    expect(hasSignedOffBy('Change\n\nReviewed-by: Test User <test@example.com>')).toBe(false);
    expect(hasSignedOffBy('Change')).toBe(false);
  });

  it('passes when a catalogue change carries a Signed-off-by trailer', () => {
    const root = makeRepository();
    const base = seedBaseCommit(root);
    writeFile(root, 'src/i18n/locales/de.json', '{\n  "a.key": "A"\n}\n');
    const head = commit(
      root,
      'Add German catalogue\n\nSigned-off-by: Test Contributor <contributor@example.com>'
    );

    const result = checkDco({ root, base, head });
    expect(result.failures).toEqual([]);
    expect(result.skipped).toBe(false);
    expect(result.notes.join('\n')).toContain('DCO sign-off present');
  });

  it('fails when a commit touching catalogue files lacks a Signed-off-by trailer', () => {
    const root = makeRepository();
    const base = seedBaseCommit(root);
    writeFile(root, 'src/i18n/locales/de.json', '{\n  "a.key": "A"\n}\n');
    const head = commit(root, 'Add German catalogue');

    const result = checkDco({ root, base, head });
    expect(result.skipped).toBe(false);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]).toMatch(/Signed-off-by/);
    expect(result.failures[0]).toContain(head.slice(0, 12));
  });

  it('requires every commit in a catalogue PR to be signed off', () => {
    const root = makeRepository();
    const base = seedBaseCommit(root);
    writeFile(root, 'README.md', 'Docs\n');
    commit(root, 'Update docs without sign-off');
    writeFile(root, 'src/i18n/locales/de.json', '{\n  "a.key": "A"\n}\n');
    const head = commit(
      root,
      'Add German catalogue\n\nSigned-off-by: Test Contributor <contributor@example.com>'
    );

    const result = checkDco({ root, base, head });
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]).toMatch(/Signed-off-by/);
  });

  it('passes without requiring a trailer when no catalogue file changed', () => {
    const root = makeRepository();
    const base = seedBaseCommit(root);
    writeFile(root, 'README.md', 'Docs\n');
    writeFile(root, 'src/i18n/locales.ts', 'export const LOCALES = [];\n');
    const head = commit(root, 'Update docs and registry only');

    const result = checkDco({ root, base, head });
    expect(result.failures).toEqual([]);
    expect(result.skipped).toBe(true);
    expect(result.notes.join('\n')).toContain('no commits touch src/i18n/locales/**');
  });

  it('handles a missing base ref gracefully when run locally', () => {
    const root = makeRepository();
    seedBaseCommit(root);
    writeFile(root, 'src/i18n/locales/de.json', '{\n  "a.key": "A"\n}\n');
    commit(root, 'Add German catalogue');

    const result = checkDco({ root });
    expect(result.failures).toEqual([]);
    expect(result.skipped).toBe(true);
    expect(result.notes.join('\n')).toContain('no base');

    const script = join(process.cwd(), 'scripts/dco-check.mjs');
    const output = execFileSync(process.execPath, [script, '--root', root], {
      cwd: process.cwd(),
      encoding: 'utf8'
    });
    expect(output).toContain('no base');
  });
});
