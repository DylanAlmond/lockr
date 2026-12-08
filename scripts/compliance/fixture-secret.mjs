import { readText } from './lib.mjs';

/**
 * The fixture password is intentionally committed only to `src/seed.ts`. The
 * bundle check must derive its needle from that file so changing the fixture
 * cannot silently turn the check into a no-op.
 */
export function readSeedMasterPassword() {
  const seed = readText('src/seed.ts');
  const match = seed.match(/const\s+MASTER_PASSWORD\s*=\s*(['"])(.*?)\1/);
  if (!match || match[2].length === 0) {
    throw new Error('src/seed.ts must define a non-empty MASTER_PASSWORD fixture value');
  }
  return match[2];
}
