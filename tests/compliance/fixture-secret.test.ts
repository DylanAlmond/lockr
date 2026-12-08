import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readSeedMasterPassword } from '../../scripts/compliance/fixture-secret.mjs';

function readRepoFile(path: string): string {
  return readFileSync(join(process.cwd(), path), 'utf8');
}

// static:bundle-secrets - the fixture needle is derived from src/seed.ts, not
// a stale literal. These tests fail if the helper and the seed disagree or if
// the bundle check starts hard-coding an old password again.
describe('static:bundle-secrets fixture needle', () => {
  it('derives the needle from the MASTER_PASSWORD in src/seed.ts', () => {
    const seed = readRepoFile('src/seed.ts');
    const match = seed.match(/const\s+MASTER_PASSWORD\s*=\s*(['"])(.*?)\1/);

    expect(match).not.toBeNull();
    expect(readSeedMasterPassword()).toBe(match![2]);
    expect(readSeedMasterPassword().length).toBeGreaterThan(0);
  });

  it('uses the derived helper in bundle.mjs instead of a hard-coded old value', () => {
    const bundle = readRepoFile('scripts/compliance/bundle.mjs');

    expect(bundle).toContain('readSeedMasterPassword');
    expect(bundle).not.toContain("'test12'");
    expect(bundle).not.toContain('"test12"');
  });
});
