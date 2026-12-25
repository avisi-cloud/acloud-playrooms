import { expect, test, type Page } from '@playwright/test';

async function editRoom(page: Page, name: string) {
  await page
    .getByRole('button', { name: 'More actions for playroom ' + name, exact: true })
    .click();
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
  return page.getByRole('dialog', { name: 'Edit playroom', exact: true });
}

test('updates idle stop without a restart and reloads the room with the new timeout', async ({
  page,
}) => {
  await page.goto('/rooms');
  const name = 'api-development';
  const drawer = await editRoom(page, name);
  await drawer.getByRole('button', { name: /^Safety/ }).click();
  const idleStop = drawer.getByRole('combobox', { name: 'Idle stop', exact: true });
  await expect(idleStop).toHaveText('1 hour');
  await idleStop.click();
  await page.getByRole('option', { name: '4 hours', exact: true }).click();

  await drawer.getByRole('button', { name: /^Review/ }).click();
  await expect(drawer.getByText('1 hour → 4 hours', { exact: true })).toBeVisible();
  await expect(drawer.getByText('Applied without a restart', { exact: true })).toBeVisible();
  await drawer.getByRole('button', { name: 'Show command', exact: true }).click();
  await expect(drawer.locator('app-command-preview')).toContainText('--idle-timeout 4h');
  await drawer.getByRole('button', { name: /\bSave changes$/ }).click();
  await expect(drawer).toBeHidden();
  await expect(page.getByText('Updated "api-development"', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: /\bRefresh$/ }).click();

  await editRoom(page, name);
  await drawer.getByRole('button', { name: /^Safety/ }).click();
  await expect(idleStop).toHaveText('4 hours');
});

test('explains the first update and lets a legacy room keep idle stop off', async ({ page }) => {
  await page.goto('/rooms');
  const drawer = await editRoom(page, 'workspace-with-a-long-name-for-layout-experiments');
  await expect(
    drawer.getByText(/turns on idle stop \(after 1 hour\) and restarts the room once/),
  ).toBeVisible();
  await drawer.getByRole('button', { name: /^Safety/ }).click();
  const idleStop = drawer.getByRole('combobox', { name: 'Idle stop', exact: true });
  await expect(idleStop).toHaveText('Not reported');
  await idleStop.click();
  await page.getByRole('option', { name: 'Never', exact: true }).click();
  await expect(drawer.getByText(/Idle stop stays off/)).toBeVisible();
  await drawer.getByRole('button', { name: 'Show command', exact: true }).click();
  await expect(drawer.locator('app-command-preview')).toContainText('--idle-timeout off');
  await drawer.getByRole('button', { name: /\bSave changes$/ }).click();
  await expect(drawer).toBeHidden();
});
