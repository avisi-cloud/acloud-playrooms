import { expect, test } from '@playwright/test';

test('opens account options and keyboard shortcuts with the keyboard', async ({ page }) => {
  await page.goto('/rooms');
  const account = page.getByRole('button', { name: 'Account: alex@example.test, options' });
  const menu = page.getByRole('menu', { name: 'Account options' });

  await expect(account).toHaveText('A alex@example.test');
  await account.press('Enter');
  await expect(account).toHaveAttribute('aria-expanded', 'true');
  await expect(menu).toBeFocused();
  await expect(menu.getByRole('menuitem')).toHaveText([
    'Log out',
    'Sign in again',
    'Set personal access token for this context',
    'Settings',
    'Keyboard shortcuts',
    'Report a problem or idea',
    'About',
  ]);
  await expect(menu.getByRole('separator')).toHaveCount(1);

  await menu.press('Escape');
  await expect(menu).toBeHidden();
  await expect(account).toHaveAttribute('aria-expanded', 'false');
  await expect(account).toBeFocused();

  await account.press('Space');
  for (let move = 0; move < 5; move++) await menu.press('ArrowDown');
  await menu.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
  await expect(menu).toBeHidden();
});

test('logs out and back in from the account menu', async ({ page }) => {
  await page.goto('/rooms');
  const signedIn = page.getByRole('button', { name: 'Account: alex@example.test, options' });
  const signedOut = page.getByRole('button', { name: 'Not signed in, log in' });
  const menu = page.getByRole('menu', { name: 'Account options' });

  await signedIn.click();
  await menu.getByRole('menuitem', { name: 'Log out' }).click();
  await expect(signedOut).toHaveText('Not signed in');
  await expect(signedOut.locator('.pi-user')).toBeVisible();

  await signedOut.click();
  await menu.getByRole('menuitem', { name: 'Log in' }).click();
  await expect(signedIn).toBeEnabled();
  await expect(menu).toBeHidden();
});

test('opens the feedback URL, Settings and About from the account menu', async ({ page }) => {
  await page.addInitScript(() => {
    window.open = (url) => {
      document.body.dataset.openedFeedbackUrl = String(url);
      return null;
    };
  });
  await page.goto('/rooms');
  const account = page.getByRole('button', { name: 'Account: alex@example.test, options' });
  const menu = page.getByRole('menu', { name: 'Account options' });

  await account.click();
  await menu.getByRole('menuitem', { name: 'Report a problem or idea' }).click();
  await expect(page.locator('body')).toHaveAttribute(
    'data-opened-feedback-url',
    'https://github.com/avisi-cloud/acloud-playrooms/issues',
  );
  await expect(menu).toBeHidden();

  await account.click();
  await menu.getByRole('menuitem', { name: 'Settings', exact: true }).click();
  await expect(page).toHaveURL('/settings/general');
  await expect(menu).toBeHidden();

  await account.click();
  await menu.getByRole('menuitem', { name: 'About' }).click();
  await expect(page).toHaveURL('/settings/about');
  await expect(menu).toBeHidden();
});
