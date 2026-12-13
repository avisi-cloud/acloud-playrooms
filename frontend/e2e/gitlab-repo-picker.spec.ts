import { expect, test } from '@playwright/test';

test('searches GitLab, stars a project and adds the picked one once', async ({ page }) => {
  await page.goto('/rooms');
  await page.getByRole('button', { name: /\bCreate Playroom$/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Create playroom', exact: true });
  await drawer.getByRole('button', { name: 'Show advanced options' }).click();
  await expect(drawer.getByRole('navigation', { name: 'Wizard steps' })).toBeVisible();
  await drawer.getByRole('textbox', { name: 'Name', exact: true }).fill('picker-room');
  await drawer.getByRole('button', { name: /\bNext$/ }).click();
  await drawer.getByRole('button', { name: /\bNext$/ }).click();

  const search = drawer.getByRole('combobox', { name: 'Add a repository' });
  await search.focus();
  const results = drawer.getByRole('listbox', { name: 'Repositories' });
  await expect(results.getByRole('group', { name: 'Favourites' })).toBeVisible();
  await expect(results.getByRole('group', { name: 'Recent' })).toBeVisible();
  await search.fill('api');

  const target = drawer.getByRole('button', { name: 'Add favourite platform/state-api' });
  await target.click();
  await expect(
    drawer.getByRole('button', { name: 'Remove favourite platform/state-api' }),
  ).toBeVisible();
  const row = results.getByRole('option', { name: /platform\/state-api/ });
  await row.click();
  await expect(results).toBeHidden();
  await expect(drawer.getByRole('button', { name: 'Remove platform/state-api' })).toBeVisible();

  await search.click();
  await search.fill('state-api');
  await expect(row).toContainText('Added');
  await expect(row).toBeDisabled();
  await search.press('ArrowDown');
  await search.press('Enter');
  await expect(drawer.getByRole('button', { name: 'Remove platform/state-api' })).toHaveCount(1);
  await drawer.getByText('Git repositories', { exact: true }).click();
  await expect(results).toBeHidden();
});
