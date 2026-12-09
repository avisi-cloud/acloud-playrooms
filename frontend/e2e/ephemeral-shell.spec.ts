import { expect, test } from '@playwright/test';

test('applies and resets ephemeral shell for all contexts and this context', async ({ page }) => {
  await page.goto('/settings/acloud');
  const storage = page.getByRole('combobox', { name: 'Credential storage' });
  const scope = page.getByRole('combobox', { name: 'Scope', exact: true });
  const apply = page.getByRole('button', { name: 'Apply', exact: true });
  const reset = page.getByRole('button', { name: 'Reset to default' });
  await expect(apply).toBeDisabled();

  await storage.click();
  await page.getByRole('option', { name: 'Write a kubeconfig to ~/.kube' }).click();
  await apply.click();
  const globalCommand = 'dummy-preview config ephemeral-shell false';
  await expect(page.getByText(globalCommand, { exact: true })).toBeVisible();

  await reset.click();
  await expect(
    page.getByText('dummy-preview config ephemeral-shell --unset', { exact: true }),
  ).toBeVisible();

  await scope.click();
  await page.getByRole('option', { name: 'This context (development)', exact: true }).click();
  await storage.click();
  await page.getByRole('option', { name: 'Keep credentials in memory (default)' }).click();
  await apply.click();
  await expect(
    page.getByText('dummy-preview config ephemeral-shell true --context development', {
      exact: true,
    }),
  ).toBeVisible();

  await reset.click();
  const contextReset = page.getByText(
    'dummy-preview config ephemeral-shell --unset --context development',
    { exact: true },
  );
  await expect(contextReset).toBeVisible();
  await contextReset.click();
  await expect(page.getByRole('region', { name: 'Activity log' })).toContainText(
    'dummy-preview config ephemeral-shell --unset --context development',
  );
});

test('explains why ephemeral shell is unavailable on an older acloud', async ({ page }) => {
  await page.goto('/settings/acloud?acloud=older');
  await expect(
    page.getByText('Requires acloud 0.41 or later. Installed version: 0.40.0.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Apply', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Reset to default' })).toHaveCount(0);
});
