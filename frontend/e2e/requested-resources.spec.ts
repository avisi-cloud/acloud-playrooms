import { expect, test } from '@playwright/test';

test('shows what the rooms request under the room count of the playhouse in use', async ({
  page,
}) => {
  await page.goto('/rooms');
  await expect(
    page.getByRole('link', { name: 'Open playroom api-development', exact: true }),
  ).toBeVisible();
  // Keeps the rooms that were just read: a reload would forget them.
  await page.keyboard.press('Meta+2');
  await expect(page.getByRole('heading', { level: 1, name: 'Playhouses.' })).toBeVisible();

  const inUse = page.locator('.ph-table tbody tr.selected-row');
  const totals = inUse.locator('.requested-totals');
  await expect(totals).toHaveText('Requested 4.5 CPU · 18 GiB · 140 GiB');
  await expect(inUse.locator('.playhouse-summary')).toContainText('playrooms');
  // The other playhouses show nothing: their rooms have not been read.
  await expect(page.locator('.requested-totals')).toHaveCount(1);

  await totals.hover();
  const tooltip = page.getByRole('tooltip');
  await expect(tooltip).toContainText('Requested: 4.5 CPU · 18 GiB memory · 140 GiB storage');
  await expect(tooltip).toContainText('Yours: 2 CPU · 8 GiB memory · 100 GiB storage');
});

test('shows no requested totals before the rooms of the playhouse have been read', async ({
  page,
}) => {
  await page.goto('/playhouse');
  await expect(page.locator('.ph-table tbody tr').first()).toBeVisible();
  await expect(page.locator('.requested-totals')).toHaveCount(0);
});
