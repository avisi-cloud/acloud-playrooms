import { expect, test } from '@playwright/test';

test('create playhouse: Easy has what a playhouse needs and Create works without Advanced', async ({
  page,
}) => {
  await page.goto('/playhouse');
  await page
    .getByRole('button', { name: /Create playhouse$/ })
    .first()
    .click();
  const drawer = page.getByRole('dialog', { name: 'Create playhouse' });

  // The name is typed after a fixed prefix, and an empty one never looks filled in.
  const name = drawer.getByLabel('Playhouse name', { exact: true });
  await expect(name).toHaveAttribute('placeholder', 'e.g. demo');
  await expect(name).toHaveValue('');
  await expect(drawer.getByText('playhouse-', { exact: true })).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'About Playhouse name' })).toBeVisible();
  await expect(drawer.getByText('--no-default')).toHaveCount(0);
  await expect(drawer.getByText('--default-via')).toHaveCount(0);
  await expect(
    drawer.getByText('Region, version and machine types use the defaults.'),
  ).toBeVisible();

  const create = drawer.getByRole('button', { name: /Create playhouse$/ });
  await expect(create).toBeDisabled();
  await name.fill('demo');
  await drawer
    .locator('p-select')
    .filter({ has: page.getByRole('textbox', { name: 'Cloud account' }) })
    .locator('.p-select-dropdown')
    .click();
  await page.getByRole('option').first().click();
  // Tailscale is the default, so its credentials come before Create.
  await expect(create).toBeDisabled();
  await drawer.getByLabel('OAuth client ID', { exact: true }).fill('client-id');
  await drawer.getByLabel('OAuth client secret', { exact: true }).fill('client-secret');
  await expect(create).toBeEnabled();

  // The command keeps the secret out of sight.
  await drawer.getByRole('button', { name: 'Show command' }).click();
  await expect(drawer.getByText('playhouse create')).toBeVisible();
  await expect(drawer.getByText('client-secret')).toHaveCount(0);

  await create.click();
  await expect(drawer).toBeHidden();
});

test('create playhouse: Advanced tabs never block, and Create says what is missing', async ({
  page,
}) => {
  await page.goto('/playhouse');
  await page
    .getByRole('button', { name: /Create playhouse$/ })
    .first()
    .click();
  const drawer = page.getByRole('dialog', { name: 'Create playhouse' });
  await drawer.getByRole('button', { name: 'Advanced', exact: true }).click();

  // An empty name does not lock the tabs, and the tabs have no numbers.
  for (const tab of ['Connection', 'Placement', 'Capacity', 'Review']) {
    await drawer.getByRole('button', { name: tab, exact: true }).click();
  }
  await expect(drawer.getByRole('button', { name: /Create playhouse$/ })).toBeDisabled();
  await expect(
    drawer.getByRole('alert').filter({ hasText: 'Playhouse name is required.' }),
  ).toBeVisible();
  await drawer.getByRole('button', { name: 'Fix in Placement' }).first().click();
  await drawer.getByLabel('Playhouse name', { exact: true }).fill('demo');
  await drawer.getByRole('button', { name: 'Review', exact: true }).click();
  await expect(drawer.getByText('Playhouse name is required.')).toHaveCount(0);
  await expect(drawer.getByRole('heading', { name: 'playhouse-demo' })).toBeVisible();
});

test('create playhouse: NodePort without your IP address warns that the rooms cannot be reached', async ({
  page,
}) => {
  await page.goto('/playhouse');
  await page
    .getByRole('button', { name: /Create playhouse$/ })
    .first()
    .click();
  const drawer = page.getByRole('dialog', { name: 'Create playhouse' });
  await drawer.getByRole('button', { name: 'NodePort', exact: true }).click();
  // Your current IP is added for you, so there is nothing to warn about yet.
  await expect(drawer.getByText(/cannot reach these playrooms/)).toHaveCount(0);

  await drawer.getByRole('button', { name: 'Advanced', exact: true }).click();
  await drawer.getByRole('switch', { name: 'Add my current public IP' }).click();
  await expect(drawer.getByText(/cannot reach these playrooms/)).toBeVisible();
});

test('edit playhouse: plain labels with tips, and the footer of Create playhouse', async ({
  page,
}) => {
  await page.goto('/playhouse');
  await page.getByRole('button', { name: 'Edit playhouse playhouse-platform-dev' }).click();
  const drawer = page.getByRole('dialog', { name: 'Edit playhouse' });

  await expect(drawer.getByText('Default connection path')).toBeVisible();
  await expect(drawer.getByText('How playrooms are reached')).toBeVisible();
  await expect(drawer.getByText('--default-via')).toHaveCount(0);
  await expect(drawer.getByText('--allow-current-ip')).toHaveCount(0);
  await expect(drawer.getByText('--reset-allowlist')).toHaveCount(0);
  await expect(drawer.getByRole('button', { name: 'About IP allowlist' })).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'About Default connection path' })).toBeVisible();

  // Same footer: Copy command with its arrow, ⋯, and the one action.
  await expect(drawer.getByRole('button', { name: 'Copy command' })).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'Show command' })).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'More actions' })).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'Apply' })).toBeDisabled();
  await expect(drawer.getByRole('button', { name: 'Cancel' })).toHaveCount(0);

  await drawer.getByLabel('Playroom machines, at most').fill('5');
  await expect(drawer.getByText('1 change', { exact: true })).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'Apply' })).toBeEnabled();
  await drawer.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'Clear changes' }).click();
  await expect(drawer.getByText('0 changes', { exact: true })).toBeVisible();
});
