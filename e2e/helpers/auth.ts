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
