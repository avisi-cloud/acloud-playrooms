import { expect, test } from '@playwright/test';
import { chooseLayout } from './overview';

const card = (page: import('@playwright/test').Page, name: string) =>
  page.getByRole('link', { name: 'Open playroom ' + name, exact: true });

test('names the image of a room that cannot pull it, and offers Choose another image', async ({
  page,
}) => {
  await page.goto('/rooms');
  const failed = card(page, 'failed-image-build');
  await expect(failed).toContainText('The image custom-image:missing can’t be pulled.');
  await expect(failed.locator('code')).toHaveText('ImagePullBackOff');
  await failed
    .getByRole('button', { name: 'Choose another image for playroom failed-image-build' })
    .click();
  await expect(page.getByRole('dialog', { name: 'Edit playroom', exact: true })).toBeVisible();
});

test('shows Create similar on a failed room instead of in its menu', async ({ page }) => {
  await page.goto('/rooms');
  const failed = card(page, 'failed-image-build');
  await failed
    .getByRole('button', { name: 'Create a playroom similar to failed-image-build' })
    .click();
  const drawer = page.getByRole('dialog', { name: 'Create playroom', exact: true });
  await expect(drawer.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue(
    /^[a-z]+-[a-z]+$/,
  );

  await page.keyboard.press('Escape');
  await page.getByLabel('More actions for playroom failed-image-build', { exact: true }).click();
  await expect(page.getByRole('menuitem', { name: 'Open details' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Create similar' })).toHaveCount(0);
});

test('offers Resize on an almost full room you own and opens Edit on Tool and size', async ({
  page,
}) => {
  await page.goto('/rooms');
  await expect(card(page, 'frontend-redesign').getByText('Almost full').first()).toBeVisible();
  await card(page, 'frontend-redesign')
    .getByRole('button', { name: 'Resize playroom frontend-redesign' })
    .click();
  const drawer = page.getByRole('dialog', { name: 'Edit playroom', exact: true });
  await expect(drawer.getByRole('heading', { name: 'Guaranteed and maximum' })).toBeVisible();
  await expect(card(page, 'api-development').getByRole('button', { name: /^Resize/ })).toHaveCount(
    0,
  );
});

test('says Change image in the list and keeps the details screen in step', async ({ page }) => {
  await page.goto('/rooms');
  await chooseLayout(page, 'List');
  await expect(
    page.getByRole('button', { name: 'Change image of playroom failed-image-build' }),
  ).toBeVisible();

  await page.goto('/rooms/failed-image-build');
  const banner = page.getByRole('status').filter({ hasText: 'can’t be pulled' });
  await expect(banner).toContainText('The image custom-image:missing can’t be pulled.');
  await expect(banner.locator('code')).toHaveText('ImagePullBackOff');
  await expect(page.getByRole('button', { name: /\bChoose another image$/ })).toBeVisible();
  await page.getByRole('button', { name: /\bCreate similar$/ }).click();
  await expect(page.getByRole('dialog', { name: 'Create playroom', exact: true })).toBeVisible();
});
