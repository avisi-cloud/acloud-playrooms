import { expect, test } from '@playwright/test';

test('offers machine types only for the machine pools the update adds', async ({ page }) => {
  await page.goto('/playhouse');

  // This playhouse has all three pools, so the update adds none.
  await page.getByRole('button', { name: 'Edit playhouse playhouse-platform-dev' }).click();
  const drawer = page.getByRole('dialog', { name: 'Edit playhouse' });
  await expect(drawer.getByText('Capacity', { exact: true })).toBeVisible();
  await expect(drawer.getByText('Machine pools to add')).toHaveCount(0);
  await expect(drawer.getByLabel('Privileged machine type', { exact: true })).toHaveCount(0);
  await drawer.getByRole('button', { name: 'Close edit playhouse' }).click();

  // This one has only the playrooms pool: the system and privileged pools are added.
  await page.getByRole('button', { name: 'Edit playhouse playhouse-platform-shared' }).click();
  await expect(drawer.getByText('Machine pools to add')).toBeVisible();
  await expect(drawer.getByLabel('Playroom machine type', { exact: true })).toHaveCount(0);
  await drawer.getByLabel('Privileged machine type', { exact: true }).fill('m5.large');
  await expect(drawer.getByText('Adds the privileged machine pool (type m5.large)')).toBeVisible();
  await expect(drawer.getByText('1 change', { exact: true })).toBeVisible();
});
