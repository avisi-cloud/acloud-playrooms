import { expect, test } from '@playwright/test';

test('adds a context using browser login from the playhouse chooser', async ({ page }) => {
  await page.goto('/rooms');
  await page.getByRole('button', { name: /Playhouse playhouse-platform-dev/ }).click();
  const chooser = page.getByRole('dialog', { name: 'Choose a playhouse' });
  await chooser.getByRole('button', { name: 'Add context', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add context' });
  await dialog.getByLabel('Context name').fill('browser-demo');
  await dialog.getByLabel('Organisation', { exact: true }).fill('example');
  await dialog.getByText('Advanced', { exact: true }).click();
  await dialog.getByLabel('API URL').fill('https://api.example.test');
  await dialog.getByLabel('Issuer URL').fill('https://id.example.test');
  await dialog.getByLabel('Client ID').fill('desktop');
  await dialog.getByLabel('HTTP proxy', { exact: true }).fill('http://proxy.example.test');
  await dialog.getByRole('button', { name: 'Add context', exact: true }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: /browser-demo · example/ })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Account: alex@example.test, options' }),
  ).toBeEnabled();
});

test('adds a context from Settings with a masked personal access token', async ({ page }) => {
  await page.goto('/settings/acloud');
  await page.getByRole('button', { name: 'Add context', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add context' });
  await dialog.getByLabel('Context name').fill('token-demo');
  await dialog.getByLabel('Organisation', { exact: true }).fill('example');
  await dialog.getByRole('radio', { name: 'Personal access token' }).check();
  const token = dialog.getByRole('textbox', { name: 'Personal access token' });
  await expect(token).toHaveAttribute('type', 'password');
  await token.fill('dummy-private-access-token');
  await dialog.getByLabel('Store in plain text').check();
  await dialog.getByRole('button', { name: 'Add context', exact: true }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: /token-demo · example/ })).toBeVisible();
  await expect(page.getByText('dummy-private-access-token')).toHaveCount(0);
});

test('can sign in again and set a token for the current context', async ({ page }) => {
  await page.goto('/rooms');
  const account = page.getByRole('button', { name: 'Account: alex@example.test, options' });
  const menu = page.getByRole('menu', { name: 'Account options' });
  await account.click();
  await menu.getByRole('menuitem', { name: 'Sign in again' }).click();
  await expect(page.getByText('Signed in', { exact: true })).toBeVisible();
  await account.click();
  await menu.getByRole('menuitem', { name: 'Set personal access token for this context' }).click();

  const dialog = page.getByRole('dialog', { name: 'Set personal access token' });
  await expect(dialog.getByText('development')).toBeVisible();
  await dialog
    .getByRole('textbox', { name: 'Personal access token' })
    .fill('dummy-replacement-token');
  await dialog.getByRole('button', { name: 'Set token', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Personal access token set', { exact: true })).toBeVisible();
});
