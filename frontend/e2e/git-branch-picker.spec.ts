import { expect, test } from '@playwright/test';

test('picks a branch for a listed repository and clears it for the default branch', async ({
  page,
}) => {
  await page.goto('/rooms');
  await page.getByRole('button', { name: /\bCreate Playroom$/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Create playroom', exact: true });
  await drawer.getByRole('button', { name: 'Show advanced options' }).click();
  await expect(drawer.getByRole('navigation', { name: 'Wizard steps' })).toBeVisible();
  await drawer.getByRole('textbox', { name: 'Name', exact: true }).fill('branch-room');
  await drawer.getByRole('button', { name: /\bNext$/ }).click();
  await drawer.getByRole('button', { name: /\bNext$/ }).click();

  const repository = drawer.getByRole('combobox', { name: 'git repository 1', exact: true });
  const url = 'https://gitlab.example.com/platform/state-api.git';
  await repository.fill(url);
  const branch = drawer.getByRole('combobox', { name: 'Branch of git repository 1' });
  await expect(branch).toBeVisible();

  await branch.click();
  await page.getByRole('option', { name: 'main (default)' }).waitFor();
  await page.getByRole('searchbox').fill('feat');
  await page.getByRole('option', { name: 'feature/login' }).click();
  await expect(repository).toHaveValue(`${url}@feature/login`);

  await branch.click();
  await page.getByRole('option', { name: 'main (default)' }).click();
  await expect(repository).toHaveValue(url);

  await repository.fill('https://git.elsewhere.example/team/repo.git');
  await expect(branch).toBeHidden();
});
