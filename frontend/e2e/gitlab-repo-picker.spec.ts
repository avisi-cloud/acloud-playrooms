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

  await drawer.getByRole('button', { name: /Search repositories$/ }).click();
  const picker = page.getByRole('dialog', { name: 'Search GitLab', exact: true });
  const search = picker.getByRole('textbox', { name: 'Search GitLab projects' });
  await search.fill('api');
  const rows = picker.getByRole('list', { name: 'GitLab projects' }).getByRole('listitem');
  await expect(rows.first()).toBeVisible();

  const target = picker.getByRole('button', { name: 'Add favourite platform/state-api' });
  await target.click();
  await expect(
    picker.getByRole('button', { name: 'Remove favourite platform/state-api' }),
  ).toBeVisible();
  await expect(rows.first()).toContainText('platform/state-api');

  await search.press('ArrowDown');
  await search.press('Enter');
  await expect(picker).toBeHidden();
  await expect(drawer.getByRole('combobox', { name: 'git repository 1', exact: true })).toHaveValue(
    'https://gitlab.example.com/platform/state-api.git',
  );

  await drawer.getByRole('button', { name: /Search repositories$/ }).click();
  await picker.getByRole('textbox', { name: 'Search GitLab projects' }).fill('state-api');
  await picker.getByRole('button', { name: /^platform\/state-api/ }).click({ force: true });
  await expect(drawer.getByRole('combobox', { name: /^git repository/ })).toHaveCount(1);
});
