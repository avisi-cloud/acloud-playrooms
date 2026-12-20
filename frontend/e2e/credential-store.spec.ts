import { expect, test } from '@playwright/test';

test('explains a missing credential store and offers the plain-text login', async ({ page }) => {
  await page.goto('/rooms?failure=credential-store');
  const failure = page.locator('.read-failure');
  await expect(failure).toContainText('Your system has no credential store, or it is locked.');
  await expect(failure).not.toContainText('no secret service');

  await failure.getByRole('button', { name: /Fix credential storage$/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Credential storage', exact: true });
  await expect(dialog).toContainText(
    'acloud can keep your credentials in plain text in ~/.acloud.yaml instead.',
  );
  // acloud's own command, as it printed it, with a copy button.
  await expect(dialog).toContainText('Command suggested by acloud');
  await expect(dialog).toContainText('acloud --context development auth login --insecure-storage');
  await expect(dialog.getByRole('button', { name: /Copy$/ })).toBeVisible();

  await dialog.getByRole('button', { name: 'Log in with plain-text storage', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Complete the login in your terminal')).toBeVisible();
  await expect(page.getByText('Signed in', { exact: true })).toBeVisible();
});

test('offers plain-text storage after a setup login fails', async ({ page }) => {
  await page.goto('/setup?step=login&failure=credential-store-login');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(
    page.getByText('Your system has no credential store, or it is locked.', { exact: false }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Log in with plain-text storage', exact: true }).click();
  await expect(page.getByText('Signed in as alex@example.test')).toBeVisible();
});

test('labels an account whose email is unknown with the acloud user name', async ({ page }) => {
  await page.goto('/rooms?account=unknown-email');
  await expect(
    page.getByRole('button', { name: 'Signed in (demo-user), account options' }),
  ).toBeVisible();
});
