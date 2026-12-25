import { expect, test } from '@playwright/test';

async function openEditDrawer(page: import('@playwright/test').Page) {
  await page.goto('/rooms');
  await page
    .getByRole('button', { name: 'More actions for playroom api-development', exact: true })
    .click();
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
  return page.getByRole('dialog', { name: 'Edit playroom', exact: true });
}

test('names the drawer Edit and holds the tool and the sizes in its first step', async ({
  page,
}) => {
  const drawer = await openEditDrawer(page);
  await expect(drawer).toContainText('api-development');
  await expect(drawer).not.toContainText('Update playroom');
  await expect(drawer).not.toContainText('review your changes');

  const tabs = drawer.getByRole('navigation', { name: 'Edit playroom settings' });
  await expect(tabs.getByRole('button')).toHaveText([
    /^Tool and size$/,
    /^Access$/,
    /^Safety$/,
    /^Review$/,
  ]);
  await expect(drawer.getByRole('radiogroup', { name: 'Coding tool', exact: true })).toBeVisible();
  await expect(drawer.getByRole('heading', { name: 'Guaranteed and maximum' })).toBeVisible();
  await expect(drawer.getByRole('button', { name: /\bSave changes$/ })).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'Next: Access' })).toBeVisible();
});

test('lists a changed size in Review and its Edit link opens Tool and size', async ({ page }) => {
  const drawer = await openEditDrawer(page);
  await drawer.getByRole('button', { name: 'Increase Disk' }).click();
  await drawer.getByRole('button', { name: /^Review/ }).click();
  await drawer
    .getByRole('button', { name: /^Edit / })
    .first()
    .click();
  await expect(drawer.getByRole('radiogroup', { name: 'Coding tool', exact: true })).toBeVisible();
});

test('shows the tool in use and the sizes as tiles in Tool and size', async ({ page }) => {
  const drawer = await openEditDrawer(page);
  const tools = drawer.getByRole('radiogroup', { name: 'Coding tool', exact: true });
  await expect(
    tools.getByRole('radio', { name: /^opencode.*In use now/, checked: true }),
  ).toBeVisible();
  const sizes = drawer.getByRole('radiogroup', { name: 'Size', exact: true });
  await expect(sizes.getByRole('radio', { name: /^Max.*Whole machine/ })).toBeVisible();
  await expect(drawer.getByRole('heading', { name: 'Guaranteed and maximum' })).toBeVisible();
});

test('a size tile sets the four values and Review lists them', async ({ page }) => {
  const drawer = await openEditDrawer(page);
  const sizes = drawer.getByRole('radiogroup', { name: 'Size', exact: true });
  await sizes.getByRole('radio', { name: /^Small/ }).click();
  await expect(sizes.getByRole('radio', { name: /^Small/, checked: true })).toBeVisible();
  await expect(drawer.getByRole('slider', { name: 'CPU maximum', exact: true })).toHaveAttribute(
    'aria-valuetext',
    '2 CPU',
  );
  await drawer.getByRole('button', { name: /^Review/ }).click();
  await expect(drawer.getByText(/0\.25–2 CPU/)).toBeVisible();
});

test('moving a slider moves the chosen size tile to the one that matches', async ({ page }) => {
  const drawer = await openEditDrawer(page);
  const sizes = drawer.getByRole('radiogroup', { name: 'Size', exact: true });
  await sizes.getByRole('radio', { name: /^Small/ }).click();
  await drawer.getByRole('button', { name: 'Increase CPU maximum', exact: true }).click();
  // Small with a CPU maximum of 4 is exactly your default, which wins a tie.
  await expect(sizes.getByRole('radio', { name: /^Your default/, checked: true })).toBeVisible();
  await drawer.getByRole('button', { name: 'Increase CPU maximum', exact: true }).click();
  await expect(sizes.getByRole('radio', { name: /^Custom/, checked: true })).toBeVisible();
});
