import { expect, test } from '@playwright/test';

test('opens cluster and node pool details from Playhouses and reloads the detail URL', async ({
  page,
}) => {
  await page.goto('/playhouse');
  await page.getByRole('link', { name: 'View details for playhouse-platform-dev' }).click();
  await expect(page).toHaveURL('/playhouse/demo-playhouse-platform-dev');
  await expect(page.getByRole('heading', { name: 'playhouse-platform-dev.' })).toBeVisible();
  await expect(page.locator('header').getByRole('status')).toHaveText('Running');
  await expect(page.getByRole('region', { name: 'Overview' })).toContainText('8 cores');
  await expect(page.getByRole('region', { name: 'Security' })).toContainText('baseline');
  await expect(page.getByRole('region', { name: 'Node pools' })).toContainText('Scales to zero');
  await expect(page.getByRole('region', { name: 'Node pools' })).toContainText('Not reported');

  await page.reload();
  await expect(page.getByRole('heading', { name: 'playhouse-platform-dev.' })).toBeVisible();
});

test('shows provisioning in the Playhouses table and detail header', async ({ page }) => {
  await page.goto('/playhouse');
  const detailsLink = page.getByRole('link', {
    name: 'View details for playhouse-platform-shared',
  });
  const row = page.getByRole('row').filter({ has: detailsLink });
  await expect(row.getByRole('cell', { name: 'Provisioning', exact: true })).toBeVisible();

  await detailsLink.click();
  await expect(page.locator('header').getByRole('status')).toHaveText('Provisioning');
});

test('opens details from the chooser and a native link without selecting the playhouse', async ({
  page,
}) => {
  await page.goto('/rooms');
  const current = page.getByRole('button', { name: /Playhouse playhouse-platform-dev/ });
  await current.click();
  const chooser = page.getByRole('dialog', { name: 'Choose a playhouse', exact: true });
  await chooser.getByRole('option', { name: /playhouse-platform-shared/ }).click();
  await chooser.getByRole('button', { name: 'View details' }).click();
  await expect(page.getByRole('heading', { name: 'playhouse-platform-shared.' })).toBeVisible();
  await expect(chooser).toBeHidden();
  await expect(current).toBeVisible();

  await expect
    .poll(() =>
      page.evaluate(() =>
        window.dispatchEvent(
          new CustomEvent('dummy:deep-link', {
            detail: 'acloud-playrooms://playhouse/demo-playhouse-platform-dev',
            cancelable: true,
          }),
        ),
      ),
    )
    .toBe(false);
  await expect(page.getByRole('heading', { name: 'playhouse-platform-dev.' })).toBeVisible();
  await expect(current).toBeVisible();
});
