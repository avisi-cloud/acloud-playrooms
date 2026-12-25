import { expect, test, type Page } from '@playwright/test';

const card = (page: Page, name: string) =>
  page.getByRole('link', { name: 'Open playroom ' + name, exact: true });

const toast = (page: Page, text: string) => page.locator('.toast-detail').filter({ hasText: text });

test.beforeEach(async ({ page }) => {
  await page.goto('/rooms');
  await expect(card(page, 'api-development')).toBeVisible();
});

test('connects with one click and no dialog on a ready room', async ({ page }) => {
  await card(page, 'api-development')
    .getByRole('button', { name: 'Connect to playroom api-development', exact: true })
    .click();
  await expect(toast(page, 'Opened "api-development" in terminal')).toBeVisible();
  await expect(page.getByRole('dialog', { name: /^Connect to/ })).toHaveCount(0);
});

test('holds the other ways to connect behind a labelled arrow that works by keyboard', async ({
  page,
}) => {
  const arrow = card(page, 'api-development').getByRole('button', {
    name: 'More ways to connect to playroom api-development',
    exact: true,
  });
  await arrow.focus();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem')).toHaveText([
    /Copy SSH command\s*ssh playroom-api-development/,
    /Copy host\s*api-development\.example\.ts\.net/,
    /Connect with other options…\s*User, terminal, route, ports/,
  ]);
  await expect(menu).toBeFocused();
  await page.keyboard.press('End');
  await expect(menu).toHaveAttribute('aria-activedescendant', /_2$/);
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('dialog', { name: 'Connect to api-development', exact: true }),
  ).toBeVisible();
});

test('remembers the choices only when asked, and then connects without the dialog', async ({
  page,
}) => {
  const open = async () => {
    await card(page, 'api-development')
      .getByRole('button', { name: 'More ways to connect to playroom api-development' })
      .click();
    await page.getByRole('menuitem', { name: /Connect with other options/ }).click();
    return page.getByRole('dialog', { name: 'Connect to api-development', exact: true });
  };
  const dialog = await open();
  const remember = dialog.getByRole('switch', { name: /Use these choices next time/ });
  await expect(remember).not.toBeChecked();
  await dialog.getByRole('textbox', { name: 'User', exact: true }).fill('dev');
  await remember.click();
  await dialog.getByRole('button', { name: /\bConnect$/ }).click();
  await expect(toast(page, 'Opened "api-development" in terminal')).toBeVisible();

  const again = await open();
  await expect(again.getByRole('switch', { name: /Use these choices next time/ })).toBeChecked();
  await expect(again.getByRole('textbox', { name: 'User', exact: true })).toHaveValue('dev');
  await again.getByRole('switch', { name: /Use these choices next time/ }).click();
  await again.getByRole('button', { name: /\bConnect$/ }).click();

  const third = await open();
  await expect(
    third.getByRole('switch', { name: /Use these choices next time/ }),
  ).not.toBeChecked();
});

test('says Start and connect on your own stopped room, and the room starts', async ({ page }) => {
  const mine = card(page, 'api-development');
  await mine.getByRole('button', { name: 'Stop playroom api-development', exact: true }).click();
  const startAndConnect = mine.getByRole('button', {
    name: 'Start and connect to playroom api-development',
    exact: true,
  });
  await expect(startAndConnect).toBeVisible();
  await expect(mine.getByRole('button', { name: 'Start playroom api-development' })).toHaveCount(0);
  await startAndConnect.click();
  await expect(toast(page, 'Starting "api-development" and opening it in terminal')).toBeVisible();
  await expect(
    mine.getByRole('button', { name: 'Connect to playroom api-development', exact: true }),
  ).toBeVisible({ timeout: 20_000 });
});

test('keeps Start for a stopped room that someone else owns, and connects to a ready one', async ({
  page,
}) => {
  const theirs = page.getByRole('listitem').filter({ hasText: 'review-payments' });
  await expect(
    theirs.getByRole('button', { name: 'Start playroom review-payments' }),
  ).toBeVisible();
  const ready = page
    .getByRole('listitem')
    .filter({ hasText: 'workspace-with-a-long-name-for-layout-experiments' });
  await ready.getByRole('button', { name: /^Connect to playroom/ }).click();
  await expect(
    toast(page, 'Opened "workspace-with-a-long-name-for-layout-experiments"'),
  ).toBeVisible();
});
