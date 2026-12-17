import { PROFILE_NAME } from '../fixtures/profile';
import {
  currentPath,
  loginProfile,
  logout,
  registerProfile,
  selectProfile,
  unlockProfile
} from '../helpers/auth';

/**
 * #152: login, unlock and lock against the real debug app.
 *
 * Lockr has no separate in-app "Lock" control today. The user-facing teardown
 * is `Logout` (`header.sidebar button[aria-label="Logout"]`), which ends the
 * session, drops every decrypted secret and returns to the profile picker,
 * where the master password is required again. This spec therefore exercises
 * the real lock journey through Logout rather than inventing a hidden command.
 *
 * The runner starts each spec in its own process with a throwaway app data
 * directory, so registration here is always a genuine first run.
 */
const WRONG_PASSWORD = 'definitely-wrong-password';
const WRONG_PASSWORD_ERROR = 'Wrong master password.';

const profileTile = () => $(`button.user-button[aria-label="${PROFILE_NAME}"]`);

describe('login, unlock and lock', () => {
  it('rejects a wrong password, unlocks with the right one and locks back to auth', async () => {
    // 1. Seed a profile through the UI; registration leaves an unlocked session.
    await registerProfile();
    await expect($('.user-name')).toHaveText(PROFILE_NAME);
    await expect($('header.sidebar button[aria-label="Logout"]')).toBeDisplayed();

    // 2. Lock the installation through the real teardown: Logout returns to
    //    the picker, the profile is still listed, and the password form is gone.
    await logout();
    await expect(profileTile()).toBeDisplayed();
    await expect($('form.login-form')).not.toBeExisting();
    expect(await currentPath()).toBe('/auth');

    // 3. Select the profile tile: the form names the profile and asks for the
    //    master password again.
    await selectProfile();
    await expect($('form.login-form')).toBeDisplayed();
    await expect($('form.login-form .user-profile > span')).toHaveText(PROFILE_NAME);
    await expect($('input[name="master_password"]')).toBeDisplayed();

    // 4. One wrong attempt must surface the backend rejection and stay on the
    //    auth route. Five failures lock the installation for five minutes, so
    //    this spec never makes more than one.
    await $('input[name="master_password"]').setValue(WRONG_PASSWORD);
    await $('form.login-form button[type="submit"]').click();
    await expect(
      $('.error-banner--auth[role="alert"] .error-banner__message')
    ).toHaveText(WRONG_PASSWORD_ERROR);
    expect(await currentPath()).toBe('/auth');
    await expect($('form.login-form')).toBeDisplayed();

    // 5. The correct password unlocks the vaults and reaches the shell.
    await unlockProfile();
    await expect($('.user-name')).toHaveText(PROFILE_NAME);
    expect(await currentPath()).toBe('/all-items');

    // 6. Lock again and log in again: the lock journey is repeatable, not a
    //    one-shot transition.
    await logout();
    await expect(profileTile()).toBeDisplayed();
    await expect($('form.login-form')).not.toBeExisting();
    expect(await currentPath()).toBe('/auth');

    await loginProfile();
    expect(await currentPath()).toBe('/all-items');
    await expect($('.user-name')).toHaveText(PROFILE_NAME);
  });
});
