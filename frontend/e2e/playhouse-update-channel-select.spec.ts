import { expect, Locator, test } from '@playwright/test';

/** The editable select only opens from its arrow, not from the text field. */
async function openSelect(drawer: Locator, label: string) {
  const select = drawer
    .locator('p-select')
    .filter({ has: drawer.page().getByRole('textbox', { name: label }) });
  await select.locator('.p-select-dropdown').click();
}

test('picks the update channel and pinned version from lists when creating a playhouse', async ({
  page,
}) => {
  await page.goto('/playhouse');
  await page.getByRole('button', { name: 'Create Playhouse' }).first().click();
  const drawer = page.getByRole('dialog', { name: 'Create playhouse' });
  await drawer.getByLabel('Playhouse name', { exact: true }).fill('demo');
  await drawer.getByRole('button', { name: 'Placement' }).click();
  await drawer.getByText('Show advanced options').click();

  await openSelect(drawer, 'Update channel');
  await expect(
    page.getByRole('option').filter({ hasText: /stable.*v1\.35\.0 · available/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('option').filter({ hasText: /rapid.*v1\.36\.0 · not available/ }),
  ).toBeVisible();
  await page
    .getByRole('option')
    .filter({ hasText: /stable/ })
    .click();
  await expect(drawer.getByRole('textbox', { name: 'Update channel' })).toHaveValue('stable');

  await openSelect(drawer, 'Pinned version');
  await page.getByRole('option', { name: 'v1.34.1', exact: true }).click();
  await expect(drawer.getByRole('textbox', { name: 'Pinned version' })).toHaveValue('v1.34.1');
  // A pinned version replaces the channel, so the channel select is off.
  await expect(drawer.getByRole('textbox', { name: 'Update channel' })).toBeDisabled();
});

test('picks the update channel from a list when editing a playhouse', async ({ page }) => {
  await page.goto('/playhouse');
  await page.getByRole('button', { name: 'Edit playhouse playhouse-platform-dev' }).click();
  const drawer = page.getByRole('dialog', { name: 'Edit playhouse' });

  await openSelect(drawer, 'Update channel');
  await expect(
    page.getByRole('option').filter({ hasText: /regular.*v1\.34\.1 · available/ }),
  ).toBeVisible();
  await page.getByRole('option').filter({ hasText: /rapid/ }).click();
  await expect(drawer.getByRole('textbox', { name: 'Update channel' })).toHaveValue('rapid');
  await expect(drawer.getByText('1 change', { exact: true })).toBeVisible();
});
