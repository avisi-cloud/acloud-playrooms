import { expect, type Locator, type Page, test } from '@playwright/test';

const card = (page: Page, name: string): Locator =>
  page.getByRole('link', { name: `Open playroom ${name}`, exact: true });

const notice = (page: Page): Locator => page.getByRole('status', { name: /Playroom notice/ });

test('warns before a room stops for being idle, and Keep running holds it', async ({ page }) => {
  await page.goto('/rooms?idle=warning');
  await expect(notice(page)).toContainText(/api-development stops at \d\d:\d\d if it stays idle/);
  await expect(card(page, 'api-development')).toContainText(/Stops in \d+m if idle/);

  await notice(page).getByRole('button', { name: 'Keep running 2 hours', exact: true }).click();
  await expect(page.getByText(/Holding "api-development" until/)).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
  await expect(card(page, 'api-development')).toContainText(/Kept running until \d\d:\d\d/);
});

test('warns only once for the same stop and not without the warning', async ({ page }) => {
  await page.goto('/rooms?idle=warning');
  await notice(page).getByRole('button', { name: 'Dismiss', exact: true }).click();
  await expect(notice(page)).toHaveCount(0);
  await page.getByRole('button', { name: /\bRefresh$/ }).click();
  await expect(notice(page)).toHaveCount(0);
});

test('shows no warning when no room is about to stop', async ({ page }) => {
  await page.goto('/rooms');
  await expect(card(page, 'api-development')).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
});

test('says when a room was stopped for being idle, and offers Start and Connect', async ({
  page,
}) => {
  await page.goto('/rooms?idle=stopped');
  await expect(card(page, 'api-development')).toContainText('Ready');
  await notice(page).getByRole('button', { name: 'Dismiss', exact: true }).click();
  await page.waitForTimeout(3200);
  await page.getByRole('button', { name: /\bRefresh$/ }).click();
  await expect(notice(page).filter({ hasText: 'was stopped for being idle' })).toContainText(
    /api-development was stopped for being idle at \d\d:\d\d/,
  );
  await expect(card(page, 'api-development')).toContainText('Stopped (idle)');
  await notice(page).getByRole('button', { name: 'Start', exact: true }).click();
  await expect(notice(page)).toHaveCount(0);
  await expect(card(page, 'api-development')).toContainText('Ready');
});

test('turns the warning off in Settings → Notifications', async ({ page }) => {
  await page.goto('/settings/notifications');
  const warn = page.locator('#warn-before-idle-stop');
  await expect(warn).toBeChecked();
  await warn.uncheck();
  await page.goto('/rooms?idle=warning');
  await expect(card(page, 'api-development')).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
});
