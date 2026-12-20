import { expect, test } from '@playwright/test';

test('shows credential storage per context and confirms a move to the system store', async ({
  page,
}) => {
  await page.goto('/settings/acloud');
  const credentials = page.getByRole('region', { name: 'Credentials', exact: true });
  const table = credentials.getByRole('table', { name: 'Credentials', exact: true });
  await expect(credentials.getByText('Secret Service', { exact: false })).toBeVisible();
  await expect(table.getByRole('row', { name: /development Credential store/ })).toBeVisible();
  await expect(table.getByRole('row', { name: /staging Plain text by choice/ })).toBeVisible();
  await expect(table.getByRole('row', { name: /archive Plain text/ })).toBeVisible();
  await expect(table.getByRole('row', { name: /sandbox Signed out/ })).toBeVisible();

  const move = credentials.getByRole('button', { name: 'Move all to the credential store' });
  await move.click();
  const confirm = page.getByRole('dialog', { name: 'Move credentials to the credential store' });
  await expect(
    confirm.getByText(/also moves credentials for contexts that chose plain text/),
  ).toBeVisible();
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(confirm).toBeHidden();
  await expect(table.getByRole('row', { name: /staging Plain text by choice/ })).toBeVisible();

  await move.click();
  await confirm.getByRole('button', { name: 'Move credentials', exact: true }).click();
  await expect(table.getByRole('row', { name: /staging Credential store/ })).toBeVisible();
  await expect(table.getByRole('row', { name: /archive Credential store/ })).toBeVisible();
  await expect(
    credentials.getByText(
      'Warning: user "unused-user" still has credentials in plain text in the config file, but no context uses it; remove that user from the config file.',
      { exact: true },
    ),
  ).toBeVisible();

  await page.getByRole('button', { name: /^Activity:/ }).click();
  await expect(page.getByRole('region', { name: 'Activity log' })).toContainText(
    'config set-credential-store system',
  );
});

test('hides credential storage on acloud 0.41', async ({ page }) => {
  await page.goto('/settings/acloud?compatibility=before-042');
  await expect(page.getByRole('heading', { name: 'Contexts', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Credentials', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Move all to the credential store' })).toHaveCount(
    0,
  );
});
