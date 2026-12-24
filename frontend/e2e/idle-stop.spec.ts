import { expect, type Locator, type Page, test } from '@playwright/test';

const card = (page: Page, name: string): Locator =>
  page.getByRole('link', { name: `Open playroom ${name}`, exact: true });

test.beforeEach(async ({ page }) => {
  await page.goto('/rooms');
  await expect(card(page, 'api-development')).toBeVisible();
});

test('tells on each running card when it stops or why it does not', async ({ page }) => {
  await expect(card(page, 'api-development')).toContainText(/Stops in \d+m if idle/);
  await expect(card(page, 'frontend-redesign')).toContainText(/Kept running until \d\d:\d\d/);
  await expect(card(page, 'workspace-with-a-long-name-for-layout-experiments')).toContainText(
    "Doesn't stop when idle — update the room",
  );
});

test('says nothing about idle stop on a room that has not started or is unknown', async ({
  page,
}) => {
  for (const name of ['integration-tests', 'failed-image-build']) {
    await expect(card(page, name).locator('.card-idle-stop')).toHaveCount(0);
  }
});

test('says idle stop is off on a running room', async ({ page }) => {
  await page.getByRole('button', { name: /Playhouse playhouse-platform-dev/ }).click();
  const chooser = page.getByRole('dialog', { name: 'Choose a playhouse', exact: true });
  await chooser.getByRole('option', { name: /Product engineering/ }).click();
  await chooser.getByRole('radio', { name: /playhouse-product-dev/ }).click();
  await chooser.getByRole('button', { name: /\bOpen playhouse$/ }).click();
  await expect(card(page, 'design-system')).toContainText('Idle stop off');
});

test('tells a room stopped for being idle from a manual stop', async ({ page }) => {
  const idleStopped = card(page, 'review-payments');
  await expect(idleStopped).toContainText('Stopped (idle)');
  const statusChip = idleStopped.getByText('Stopped (idle)');
  await statusChip.scrollIntoViewIfNeeded();
  await statusChip.hover();
  await expect(page.getByRole('tooltip')).toContainText(/Stopped for being idle at \d\d:\d\d/);

  await card(page, 'api-development')
    .getByRole('button', { name: /^Stop playroom/ })
    .click();
  await expect(card(page, 'api-development')).toContainText('Stopped');
  await expect(card(page, 'api-development')).not.toContainText('Stopped (idle)');
});

test('shows an Idle stop section in the room details', async ({ page }) => {
  await card(page, 'frontend-redesign').locator('.card-name').click();
  const section = page.locator('.list-section').filter({
    has: page.getByRole('heading', { name: 'Idle stop', exact: true }),
  });
  await expect(section.getByText('Stops after 2h without activity')).toBeVisible();
  await expect(section.getByText(/\d+m ago, SSH/)).toBeVisible();
  await expect(section.getByText(/\d\d:\d\d/)).toBeVisible();
});

test('shows when a room was stopped for being idle in its details', async ({ page }) => {
  await card(page, 'review-payments').locator('.card-name').click();
  const section = page.locator('.list-section').filter({
    has: page.getByRole('heading', { name: 'Idle stop', exact: true }),
  });
  await expect(section.getByText('Stopped for being idle')).toBeVisible();
  await expect(page.getByText('Stopped (idle)')).toBeVisible();
});
