import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';

import { PROFILE_NAME } from '../fixtures/profile';
import { waitForPath } from '../helpers/auth';

/**
 * #152: proves each spec starts from a genuinely clean installation.
 *
 * The runner (`scripts/e2e/run.mjs`) gives every spec its own process, temp
 * root and `LOCKR_E2E_DATA_DIR`. This spec registers nothing, so it must see
 * the first-run picker and an app data directory with no profile files. The
 * `vaults/` directory is expected because the core creates its vault store at
 * startup, before any profile exists.
 */
describe('per-spec isolation: fresh app data directory', () => {
  it('starts on auth with no profile tiles and no profile files on disk', async () => {
    await waitForPath('/auth');

    // The picker's only tile is "New User"; no registered profile is listed.
    await expect($('button.new-user-button[aria-label="New User"]')).toBeDisplayed();
    await expect($('form.login-form')).not.toBeExisting();
    await expect(
      $$('ul.user-list button.user-button:not(.new-user-button)')
    ).toBeElementsArrayOfSize(0);
    await expect($(`button.user-button[aria-label="${PROFILE_NAME}"]`)).not.toBeExisting();

    const dataDir = process.env.LOCKR_E2E_DATA_DIR;
    if (!dataDir) {
      throw new Error('LOCKR_E2E_DATA_DIR is not set; run the suite through yarn test:e2e');
    }

    const entries = readdirSync(dataDir);
    // A profile is a top-level `<user-uuid>.json` file (see user_manager.rs).
    const profileFiles = entries.filter(
      (name) => name.endsWith('.json') && statSync(path.join(dataDir, name)).isFile()
    );
    expect(profileFiles).toEqual([]);

    // The core did initialise its vault store under the per-spec directory.
    expect(entries).toContain('vaults');
  });
});
