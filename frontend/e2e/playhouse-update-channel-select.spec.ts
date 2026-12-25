import { expect, Locator, test } from '@playwright/test';

/** The editable select only opens from its arrow, not from the text field. */
async function openSelect(drawer: Locator, label: string) {
  const select = drawer
    .locator('p-select')
    .filter({ has: drawer.page().getByRole('textbox', { name: label }) });
  await select.locator('.p-select-dropdown').click();
}

test('picks the update channel, or one version, from lists when creating a playhouse', async ({
  page,
}) => {
  await page.goto('/playhouse');
  await page
    .getByRole('button', { name: /Create playhouse$/ })
    .first()
    .click();
  const drawer = page.getByRole('dialog', { name: 'Create playhouse' });
  await drawer.getByRole('button', { name: 'Advanced', exact: true }).click();
  await drawer.getByRole('button', { name: 'Placement', exact: true }).click();

  // One choice first: follow a channel, or stay on one version.
  await expect(drawer.getByRole('button', { name: 'Follow a channel' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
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

  await drawer.getByRole('button', { name: 'Stay on one version' }).click();
  await expect(drawer.getByRole('textbox', { name: 'Update channel' })).toHaveCount(0);
  await openSelect(drawer, 'Version');
  await page.getByRole('option', { name: 'v1.34.1', exact: true }).click();
  await expect(drawer.getByRole('textbox', { name: 'Version' })).toHaveValue('v1.34.1');

  // The choice is kept when going back, and the command follows the chosen way.
  await drawer.getByRole('button', { name: 'Follow a channel' }).click();
  await expect(drawer.getByRole('textbox', { name: 'Update channel' })).toHaveValue('stable');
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
