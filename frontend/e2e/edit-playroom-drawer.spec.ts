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

  const tabs = drawer.getByRole('navigation', { name: 'Wizard steps' });
  await expect(tabs.getByRole('button')).toHaveText([
    /Tool and size/,
    /Access/,
    /Safety/,
    /Review/,
  ]);
  await expect(drawer.getByRole('button', { name: /^Coding tool: / })).toBeVisible();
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
  await expect(drawer.getByRole('button', { name: /^Coding tool: / })).toBeVisible();
});
