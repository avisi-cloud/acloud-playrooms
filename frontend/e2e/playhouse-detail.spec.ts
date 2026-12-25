import { expect, test } from '@playwright/test';

test('opens cluster and node pool details from Playhouses and reloads the detail URL', async ({
  page,
}) => {
  await page.goto('/playhouse');
  await page.getByRole('link', { name: 'View details for playhouse-platform-dev' }).click();
  await expect(page).toHaveURL('/playhouse/demo-playhouse-platform-dev');
  await expect(page.getByRole('heading', { name: 'playhouse-platform-dev.' })).toBeVisible();
  await expect(page.locator('header').getByRole('status')).toHaveText('Running');
  await expect(page.getByRole('region', { name: 'Capacity' })).toContainText('8 cores, 16 GiB');
  await expect(page.getByRole('region', { name: 'Where it runs' })).toContainText('Environment');
  await expect(page.getByRole('region', { name: 'Where it runs' })).toContainText('Cloud account');
  await expect(page.getByRole('region', { name: 'Version' })).toContainText('Update channel');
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
  await expect(row.getByText(/^development · /)).toBeVisible();
  await expect(row.getByRole('cell', { name: '1', exact: true })).toBeVisible();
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

test('names the HTTP proxy benefit in the layout line under the row, the details and the update drawer', async ({
  page,
}) => {
  await page.goto('/playhouse');
  const detailsLink = page.getByRole('link', {
    name: 'View details for playhouse-platform-shared',
  });
  const row = page.getByRole('row').filter({ has: detailsLink });
  const layoutLine = page.getByRole('row').filter({ hasText: 'Layout update available.' });
  await expect(layoutLine).toHaveCount(1);
  await expect(
    layoutLine.getByText('Needed for HTTP proxies on playrooms. Layout 6 adds the idle reaper.'),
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
  const note = page.getByRole('note').filter({ hasText: 'Layout update available.' });
  await expect(note).toContainText('Layout 6 adds the idle reaper');
  await expect(page.getByRole('region', { name: 'Version' })).toContainText('Layoutv4');

  await note.getByRole('button', { name: 'Bring up to date' }).click();
  await expect(page.getByRole('dialog', { name: 'Edit playhouse', exact: true })).toBeVisible();
});

test('shows no layout explanation on a playhouse with the idle reaper', async ({ page }) => {
  await page.goto('/playhouse/demo-playhouse-platform-dev');
  await expect(page.getByRole('region', { name: 'Where it runs' })).toContainText('Environment');
  await expect(page.getByRole('note')).toHaveCount(0);
  await expect(page.getByText('idle reaper')).toHaveCount(0);
});

test('has no panels below the Playhouses table that repeat it', async ({ page }) => {
  await page.goto('/playhouse');
  await expect(page.getByRole('table')).toBeVisible();
  await expect(page.getByText('Current playhouse', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Create flow', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Start create' })).toHaveCount(0);
});

test('uses a playhouse from its details', async ({ page }) => {
  await page.goto('/playhouse/demo-playhouse-platform-dev');
  const header = page.locator('header');
  await header.getByRole('button', { name: 'Use this playhouse' }).click();
  await expect(page).toHaveURL('/rooms');
  await expect(
    page.getByRole('button', { name: /Playhouse playhouse-platform-dev/ }),
  ).toBeVisible();
});

test('edits a playhouse from its details and offers no update on an up-to-date layout', async ({
  page,
}) => {
  await page.goto('/playhouse/demo-playhouse-platform-dev');
  const header = page.locator('header');
  await expect(page.getByRole('button', { name: /Bring up to date$/ })).toHaveCount(0);
  await header.getByRole('button', { name: /\bEdit$/ }).click();
  await expect(page.getByRole('dialog', { name: 'Edit playhouse' })).toBeVisible();
});

test('brings an outdated playhouse up to date from its details', async ({ page }) => {
  await page.goto('/playhouse/demo-playhouse-platform-shared');
  await page
    .getByRole('note')
    .getByRole('button', { name: /Bring up to date$/ })
    .click();
  const drawer = page.getByRole('dialog', { name: 'Edit playhouse' });
  await expect(drawer).toContainText('Needed for HTTP proxies on playrooms');
  await drawer.getByRole('button', { name: /Bring up to date$/ }).click();
  await expect(drawer).toBeHidden();
  await expect(page.getByText('Playhouse updated', { exact: true })).toBeVisible();
});
