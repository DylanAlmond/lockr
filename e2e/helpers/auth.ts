import { MASTER_PASSWORD, PROFILE_NAME } from '../fixtures/profile';

/**
 * The renderer is a `createWebHistory()` SPA served from a Tauri custom
 * protocol (`http://tauri.localhost` on Windows, `tauri://localhost`
 * elsewhere), so specs compare pathnames, never full origins.
 */
export function pathOf(url: string): string {
  return new URL(url).pathname;
}

export async function currentPath(): Promise<string> {
  return pathOf(await browser.getUrl());
}

/**
 * Wait for a route change driven by the UI. Deep-linking is not reliable under
 * the Tauri asset protocol, so navigation must happen through clicks.
 */
export async function waitForPath(pathname: string, timeout = 30_000): Promise<void> {
  let last = '';

  try {
    await browser.waitUntil(
      async () => {
        last = await currentPath();
        return last === pathname;
      },
      { timeout }
    );
  } catch {
    throw new Error(`Expected the app to navigate to ${pathname}, but it stayed on ${last}`);
  }
}

/**
 * Wait for a route whose pathname matches a pattern. Vault and item routes
 * carry generated UUIDs, so an exact path is not knowable up front.
 */
export async function waitForPathMatching(
  pattern: RegExp,
  timeout = 30_000
): Promise<void> {
  let last = '';

  try {
    await browser.waitUntil(
      async () => {
        last = await currentPath();
        return pattern.test(last);
      },
      { timeout }
    );
  } catch {
    throw new Error(`Expected the app to navigate to ${pattern}, but it stayed on ${last}`);
  }
}

/**
 * The full first-run path, starting from the profile picker at `/auth`:
 * pick "New User", fill the form, wait for the live policy evaluation to
 * accept the password, then submit. Ends on `/all-items` with the new session
 * unlocked.
 */
export async function registerProfile(
  name: string = PROFILE_NAME,
  password: string = MASTER_PASSWORD
): Promise<void> {
  await waitForPath('/auth');

  const newUser = await $('button.new-user-button[aria-label="New User"]');
  await newUser.waitForClickable();
  await newUser.click();
  await waitForPath('/auth/new');

  await $('input[name="name"]').setValue(name);
  await $('input[name="master_password"]').setValue(password);

  // The policy panel only renders once the core has evaluated the password,
  // and the submit button stays disabled until it is acceptable, so wait for
  // the result instead of sleeping.
  const submit = await $('form.login-form button[type="submit"]');
  await browser.waitUntil(
    async () => {
      const met = await $$('.password-policy__rules li.met');
      return (await met.length) === 4 && (await submit.isEnabled());
    },
    {
      timeout: 15_000,
      timeoutMsg: 'The master password never satisfied all four policy rules'
    }
  );

  await submit.click();
  await waitForPath('/all-items');
}

/**
 * Lockr's user-facing teardown. There is no separate in-app "Lock" control:
 * Logout ends the session, clears the decrypted state and returns to the
 * profile picker, where the password is required again. Specs for #152 treat
 * this path as the lock journey.
 */
export async function logout(): Promise<void> {
  const button = await $('header.sidebar button[aria-label="Logout"]');
  await button.waitForClickable();
  await button.click();
  await waitForPath('/auth');
}

/**
 * Pick a registered profile on the auth picker. The route gains `?user=<uuid>`
 * and the password form replaces the tile list, so wait for the form rather
 * than only for the path (which stays `/auth`).
 */
export async function selectProfile(name: string = PROFILE_NAME): Promise<void> {
  const tile = await $(`button.user-button[aria-label="${name}"]`);
  await tile.waitForClickable();
  await tile.click();
  await $('form.login-form input[name="master_password"]').waitForDisplayed();
}

/**
 * Submit a password for the already-selected profile and wait for the shell.
 * Use this only for a password expected to succeed; a rejected attempt must
 * assert the inline error instead of waiting for navigation.
 */
export async function unlockProfile(password: string = MASTER_PASSWORD): Promise<void> {
  await $('form.login-form').waitForDisplayed();

  await $('input[name="master_password"]').setValue(password);
  const submit = await $('form.login-form button[type="submit"]');
  await submit.waitForClickable();
  await submit.click();

  await waitForPath('/all-items');
}

/** The full login journey from the picker: select the profile, then unlock. */
export async function loginProfile(
  name: string = PROFILE_NAME,
  password: string = MASTER_PASSWORD
): Promise<void> {
  await selectProfile(name);
  await unlockProfile(password);
}
