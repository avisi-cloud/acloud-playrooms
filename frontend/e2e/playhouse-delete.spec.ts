import { expect, test } from '@playwright/test';

test('explains protected playhouse deletion on hover and keyboard focus', async ({ page }) => {
  await page.goto('/playhouse');
  const protectedName = 'Delete playhouse playhouse-platform-dev';
  const protectedDelete = page.getByRole('button', { name: protectedName, exact: true });
  const protectedHint = page.getByRole('group', { name: protectedName, exact: true });
  const tooltip = page
    .getByRole('tooltip')
    .filter({ hasText: 'Delete protection is on for this playhouse' });
  await expect(protectedDelete).toHaveAttribute('disabled', '');
  await expect(protectedDelete).toHaveAttribute('aria-disabled', 'true');
  await expect(protectedHint).toHaveAccessibleDescription(
    'Delete protection is on for this playhouse',
  );
  await protectedHint.hover();
  await expect(tooltip).toBeVisible();
  await protectedHint.click();
  await expect(page.getByRole('dialog')).toBeHidden();

  await page.getByRole('button', { name: 'Edit playhouse playhouse-platform-dev' }).focus();
  await page.keyboard.press('Tab');
  await expect(protectedHint).toBeFocused();
  await expect(tooltip).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeHidden();

  await page.getByRole('button', { name: 'Delete playhouse playhouse-platform-shared' }).click();
  await expect(
    page.getByRole('dialog', { name: 'Delete playhouse-platform-shared' }),
  ).toBeVisible();
});
