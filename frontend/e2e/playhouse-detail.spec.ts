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
  await expect(page.getByRole('region', { name: 'Overview' })).toContainText('Environment');
  await expect(page.getByRole('region', { name: 'Overview' })).toContainText('Cloud account');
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
  await expect(row.getByText('development', { exact: true })).toBeVisible();
  await expect(row.getByText('1 playroom', { exact: true })).toBeVisible();
  await expect(
    row.getByText('AME v1.35.0 available', { exact: true }).filter({ visible: true }),
  ).toBeVisible();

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
  const shared = chooser.getByRole('radio', {
    name: /playhouse-platform-shared.*Provisioning.*development.*Kubernetes v1.34.1.*1 playroom.*AME v1.35.0 available/,
  });
  await expect(shared).toBeVisible();
  await expect(shared).not.toBeChecked();
  const details = chooser.getByRole('link', { name: 'View details for playhouse-platform-shared' });
  await expect(details).toHaveAttribute('href', '/playhouse/demo-playhouse-platform-shared');
  await details.focus();
  await page.keyboard.press('Enter');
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

test('names the HTTP proxy benefit where an outdated layout is shown, and in the update drawer', async ({
  page,
}) => {
  await page.goto('/playhouse');
  const detailsLink = page.getByRole('link', {
    name: 'View details for playhouse-platform-shared',
  });
  const row = page.getByRole('row').filter({ has: detailsLink });
  await expect(row.getByText('Layout v4', { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(
    row
      .getByText('Needed for HTTP proxies on playrooms. Layout 6 adds the idle reaper', {
        exact: true,
      })
      .filter({ visible: true }),
  ).toBeVisible();

  const current = page.getByRole('row').filter({
    has: page.getByRole('link', { name: 'View details for playhouse-platform-dev' }),
  });
  await expect(current.getByText('Needed for HTTP proxies on playrooms')).toHaveCount(0);

  await row.getByRole('button', { name: 'Edit playhouse playhouse-platform-shared' }).click();
  await expect(page.getByRole('dialog')).toContainText('Needed for HTTP proxies on playrooms');
});

test('shows the environment and cloud account of each playhouse in the chooser and the table', async ({
  page,
}) => {
  await page.goto('/rooms');
  await page.getByRole('button', { name: /Playhouse playhouse-platform-dev/ }).click();
  const chooser = page.getByRole('dialog', { name: 'Choose a playhouse', exact: true });
  await expect(
    chooser.getByRole('radio', {
      name: /playhouse-platform-dev.*development.*Demo AWS account \(aws\)/,
    }),
  ).toBeVisible();
  await chooser.getByRole('button', { name: 'Close chooser', exact: true }).click();

  await page.goto('/playhouse');
  const row = page.getByRole('row').filter({
    has: page.getByRole('link', { name: 'View details for playhouse-platform-dev' }),
  });
  await expect(row).toContainText('development · Demo AWS account (aws)');
});

test('explains what layout 6 adds and offers the update on an older playhouse', async ({
  page,
}) => {
  await page.goto('/playhouse/demo-playhouse-platform-shared');
  const overview = page.getByRole('region', { name: 'Overview' });
  await expect(overview).toContainText('Layout 6 adds the idle reaper');
  await expect(overview).toContainText('Idle stop works after the playhouse is updated.');

  await overview.getByRole('link', { name: 'Update playhouse playhouse-platform-shared' }).click();
  await expect(page.getByRole('dialog', { name: 'Edit playhouse', exact: true })).toBeVisible();
  await expect(page).toHaveURL('/playhouse');
});

test('shows no layout explanation on a playhouse with the idle reaper', async ({ page }) => {
  await page.goto('/playhouse/demo-playhouse-platform-dev');
  const overview = page.getByRole('region', { name: 'Overview' });
  await expect(overview).toContainText('Environment');
  await expect(overview).not.toContainText('idle reaper');
});
