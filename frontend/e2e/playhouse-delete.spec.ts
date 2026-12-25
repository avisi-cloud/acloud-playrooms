import { expect, test } from '@playwright/test';

test('explains why a protected playhouse cannot be deleted from its menu', async ({ page }) => {
  await page.goto('/playhouse');
  await page
    .getByRole('button', { name: 'More actions for playhouse playhouse-platform-dev' })
    .click();
  const menu = page.getByRole('menu');
  const deleteItem = menu.getByRole('menuitem', { name: 'Delete playhouse' });
  await expect(deleteItem).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByText('Delete protection is on for this playhouse')).toBeVisible();
  await deleteItem.click({ force: true });
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.keyboard.press('Escape');

  await page
    .getByRole('button', { name: 'More actions for playhouse playhouse-platform-shared' })
    .click();
  const open = page.getByRole('menu').getByRole('menuitem', { name: 'Delete playhouse' });
  await expect(open).not.toHaveAttribute('aria-disabled', 'true');
  await open.click();
  await expect(
    page.getByRole('dialog', { name: 'Delete playhouse-platform-shared' }),
  ).toBeVisible();
});
