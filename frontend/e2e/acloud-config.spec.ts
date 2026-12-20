import { expect, test } from '@playwright/test';

test('views and copies the config without credentials', async ({ context, page }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/settings/acloud?compatibility=newer');

  const config = page.getByRole('region', { name: 'Acloud config', exact: true });
  await config.getByRole('button', { name: 'View acloud config' }).click();
  const output = config.getByRole('region', { name: 'Acloud config output' });
  await expect(output).toContainText('current-context: development');
  await expect(output).toContainText('credential-store-access-token: development-access-token');
  await expect(output).not.toContainText(/^\s*access-token:/m);
  await expect(config.getByRole('button', { name: 'Open in editor' })).toBeVisible();

  await config.getByRole('button', { name: 'Copy acloud config' }).click();
  await expect(page.getByText('Copied the acloud config', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    await output.textContent(),
  );
});

test('hides the config action with an older acloud', async ({ page }) => {
  await page.goto('/settings/acloud?compatibility=before-042');

  const config = page.getByRole('region', { name: 'Acloud config', exact: true });
  await expect(config.getByText('Needs acloud 0.42 or later')).toBeVisible();
  await expect(config.getByRole('button', { name: 'View acloud config' })).toHaveCount(0);
});
