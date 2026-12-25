import { expect, test, type Page } from '@playwright/test';

const toast = (page: Page, text: string) => page.locator('.toast-detail').filter({ hasText: text });

const createDrawer = (page: Page) =>
  page.getByRole('dialog', { name: 'Create playroom', exact: true });

test.beforeEach(async ({ page }) => {
  await page.goto('/rooms');
  await expect(page.getByRole('link', { name: 'Open playroom api-development' })).toBeVisible();
});

test('the Create switch starts off, and a new room opens nothing', async ({ page }) => {
  await page.getByRole('button', { name: /\bCreate playroom$/ }).click();
  await expect(
    createDrawer(page).getByRole('switch', { name: 'Connect when ready' }),
  ).not.toBeChecked();
  await createDrawer(page).getByRole('textbox', { name: 'Name', exact: true }).fill('quiet-room');
  await createDrawer(page)
    .getByRole('button', { name: /\bCreate playroom$/ })
    .click();
  await expect(toast(page, 'Created "quiet-room"')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open playroom quiet-room' })).toContainText('Ready');
  await expect(toast(page, 'Opened "quiet-room"')).toHaveCount(0);
});

test('opens the terminal once when the new room is ready, and remembers the switch', async ({
  page,
}) => {
  await page.getByRole('button', { name: /\bCreate playroom$/ }).click();
  await createDrawer(page).getByRole('switch', { name: 'Connect when ready' }).check();
  await createDrawer(page).getByRole('textbox', { name: 'Name', exact: true }).fill('eager-room');
  await createDrawer(page)
    .getByRole('button', { name: /\bCreate playroom$/ })
    .click();
  await expect(toast(page, 'Opened "eager-room" in terminal')).toHaveCount(1);
  await page.getByRole('button', { name: /\bRefresh$/ }).click();
  await expect(page.getByRole('link', { name: 'Open playroom eager-room' })).toContainText('Ready');
  await expect(toast(page, 'Opened "eager-room"')).toHaveCount(1);

  await page.getByRole('button', { name: /\bCreate playroom$/ }).click();
  await expect(
    createDrawer(page).getByRole('switch', { name: 'Connect when ready' }),
  ).toBeChecked();
});

test('a room being created has the switch on its card, off at first and reachable by keyboard', async ({
  page,
}) => {
  const card = page.getByRole('link', { name: 'Open playroom integration-tests' });
  const toggle = card.getByRole('switch', { name: "Connect when it's ready" });
  await expect(toggle).not.toBeChecked();
  await toggle.focus();
  await page.keyboard.press('Space');
  await expect(toggle).toBeChecked();
  await expect(page).toHaveURL('/rooms');
  await page.keyboard.press('Space');
  await expect(toggle).not.toBeChecked();
});

test('only a room being created has the card switch', async ({ page }) => {
  await expect(
    page
      .getByRole('link', { name: 'Open playroom api-development' })
      .getByRole('switch', { name: "Connect when it's ready" }),
  ).toHaveCount(0);
});
