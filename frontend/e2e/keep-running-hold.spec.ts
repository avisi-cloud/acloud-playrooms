import { expect, type Locator, type Page, test } from '@playwright/test';

const card = (page: Page, name: string): Locator =>
  page.getByRole('link', { name: `Open playroom ${name}`, exact: true });

const openMoreMenu = (page: Page, name: string) =>
  card(page, name)
    .getByRole('button', { name: `More actions for playroom ${name}` })
    .click();

const dialog = (page: Page) => page.getByRole('dialog', { name: /Keep .* running/ });

test.beforeEach(async ({ page }) => {
  await page.goto('/rooms');
  await expect(card(page, 'api-development')).toBeVisible();
});

test('keeps a room running from its card and clears the hold again', async ({ page }) => {
  await expect(card(page, 'api-development')).toContainText(/Stops in \d+m if idle/);

  await openMoreMenu(page, 'api-development');
  await expect(page.getByRole('menuitem', { name: /Stop keeping running/ })).toHaveCount(0);
  await page.getByRole('menuitem', { name: /Keep running…/ }).click();
  const choices = dialog(page).locator('.segmented button');
  await expect(choices).toHaveText(['2 hours', '4 hours', '8 hours', 'Until tomorrow (24h)']);
  await expect(dialog(page).getByText('Alpha')).toBeVisible();
  await choices.filter({ hasText: '2 hours' }).click();
  await dialog(page)
    .getByRole('button', { name: /Keep running$/ })
    .click();

  await expect(card(page, 'api-development')).toContainText(/Kept running until \d\d:\d\d/);
  await expect(page.getByText(/Holding "api-development" until/)).toBeVisible();

  await openMoreMenu(page, 'api-development');
  await page.getByRole('menuitem', { name: /Stop keeping running/ }).click();
  await expect(card(page, 'api-development')).toContainText(/Stops in \d+m if idle/);
  await expect(page.getByText('Cleared the hold on "api-development".')).toBeVisible();
});

test('offers Stop keeping running on a room that is already on hold', async ({ page }) => {
  await expect(card(page, 'frontend-redesign')).toContainText(/Kept running until/);
  await openMoreMenu(page, 'frontend-redesign');
  await expect(page.getByRole('menuitem', { name: /Stop keeping running/ })).toBeVisible();
  await page.getByRole('menuitem', { name: /Keep running…/ }).click();
  await expect(dialog(page).getByText(/Kept running until/)).toBeVisible();
  await expect(dialog(page).getByRole('button', { name: /Stop keeping running/ })).toBeVisible();
});

test('keeps a room running from its details', async ({ page }) => {
  await card(page, 'api-development').locator('.card-name').click();
  await page.getByRole('button', { name: 'More actions for playroom api-development' }).click();
  await page.getByRole('menuitem', { name: /Keep running…/ }).click();
  await dialog(page).locator('.segmented button').filter({ hasText: '8 hours' }).click();
  await dialog(page)
    .getByRole('button', { name: /Keep running$/ })
    .click();
  await expect(page.getByText(/Holding "api-development" until/)).toBeVisible();
  const section = page.locator('.list-section').filter({
    has: page.getByRole('heading', { name: 'Idle stop', exact: true }),
  });
  await expect(section.getByText('Kept running until')).toBeVisible();
});

test('says a hold changes nothing while idle stop is off', async ({ page }) => {
  await page.getByRole('button', { name: /Playhouse playhouse-platform-dev/ }).click();
  const chooser = page.getByRole('dialog', { name: 'Choose a playhouse', exact: true });
  await chooser.getByRole('option', { name: /Product engineering/ }).click();
  await chooser.getByRole('radio', { name: /playhouse-product-dev/ }).click();
  await chooser.getByRole('button', { name: /\bOpen playhouse$/ }).click();
  await expect(card(page, 'design-system')).toContainText('Idle stop off');

  await openMoreMenu(page, 'design-system');
  await page.getByRole('menuitem', { name: /Keep running…/ }).click();
  await dialog(page)
    .getByRole('button', { name: /Keep running$/ })
    .click();
  await expect(
    page.getByText(
      'Idle stop is off for "design-system", so the hold is saved but changes nothing in the playhouse.',
    ),
  ).toBeVisible();
});

test('has no Keep running on a room that is not running', async ({ page }) => {
  await openMoreMenu(page, 'review-payments');
  await expect(page.getByRole('menuitem', { name: /Open details/ })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: /Keep running…/ })).toHaveCount(0);
});

test.describe('in the list view', () => {
  const openRowMenu = async (page: Page, name: string) => {
    await page.getByRole('button', { name: 'List', exact: true }).click();
    await page.getByRole('button', { name: `More actions for playroom ${name}` }).click();
  };

  test('keeps a room running from its row and clears the hold again', async ({ page }) => {
    await openRowMenu(page, 'api-development');
    await expect(page.getByRole('menuitem', { name: /Stop keeping running/ })).toHaveCount(0);
    await page.getByRole('menuitem', { name: /Keep running…/ }).click();
    await dialog(page).locator('.segmented button').filter({ hasText: '4 hours' }).click();
    await dialog(page)
      .getByRole('button', { name: /Keep running$/ })
      .click();
    await expect(page.getByText(/Holding "api-development" until/)).toBeVisible();

    await page.getByRole('button', { name: 'More actions for playroom api-development' }).click();
    await page.getByRole('menuitem', { name: /Stop keeping running/ }).click();
    await expect(page.getByText('Cleared the hold on "api-development".')).toBeVisible();
  });

  test('offers Stop keeping running on a held row and nothing on a room that is not running', async ({
    page,
  }) => {
    await openRowMenu(page, 'frontend-redesign');
    await expect(page.getByRole('menuitem', { name: /Keep running…/ })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /Stop keeping running/ })).toBeVisible();
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'More actions for playroom review-payments' }).click();
    await expect(page.getByRole('menuitem', { name: /Open details/ })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /Keep running…/ })).toHaveCount(0);
  });
});
