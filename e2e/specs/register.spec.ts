import { PERSONAL_VAULT, PROFILE_NAME } from '../fixtures/profile';
import { registerProfile, waitForPath } from '../helpers/auth';

/**
 * #151: the complete first-run path against the real debug app. The suite
 * starts every spec in its own process with a throwaway app data directory, so
 * this is always a genuine first run.
 */
describe('first run: register', () => {
  it('registers a profile through the UI and lands on all items', async () => {
    // 1. Launch without a session lands on the profile picker.
    await waitForPath('/auth');
    const newUser = await $('button.new-user-button[aria-label="New User"]');
    await expect(newUser).toBeDisplayed();
    await expect($('form.login-form')).not.toBeExisting();

    // 2-6. Register through the UI and submit when the policy is satisfied.
    await registerProfile();

    // 7. The shell proves a real session: the sidebar names the profile and
    //    the core created the Personal vault for it.
    await expect($('.user-name')).toHaveText(PROFILE_NAME);

    const personalVault = await $(
      `//li[contains(concat(" ", normalize-space(@class), " "), " vault-item ")][.//a[contains(concat(" ", normalize-space(@class), " "), " nav-link ")][.//span[normalize-space()="${PERSONAL_VAULT}"]]]`
    );
    await expect(personalVault).toBeDisplayed();

    // The first run has nothing in the vault yet.
    await expect($('.empty-state h3')).toHaveText('No items found');
  });
});
