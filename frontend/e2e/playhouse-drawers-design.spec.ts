import { expect, test } from '@playwright/test';

test('create playhouse: placeholder name, free steps, and Create says what is missing', async ({
  page,
}) => {
  await page.goto('/playhouse');
  await page.getByRole('button', { name: 'Create Playhouse' }).first().click();
  const drawer = page.getByRole('dialog', { name: 'Create playhouse' });

  await expect(drawer.getByText('Guided wrapper')).toHaveCount(0);
  await expect(drawer.getByText('--no-default')).toHaveCount(0);
  const name = drawer.getByLabel('Playhouse name', { exact: true });
  await expect(name).toHaveAttribute('placeholder', 'e.g. demo');
  await expect(name).toHaveValue('');
  await expect(drawer.getByRole('button', { name: 'About Playhouse name' })).toBeVisible();

  // An empty name does not lock the step list.
  await drawer.locator('.wizard-step', { hasText: 'Connection' }).click();
  await expect(drawer.getByText('Default connection path')).toBeVisible();

  // The visited Basics step has a problem, so it warns instead of ticking; unvisited steps stay neutral.
  const basics = drawer.getByRole('button', { name: 'Basics, needs attention' });
  await expect(basics).toBeVisible();
  await expect(basics.locator('.pi-exclamation-triangle')).toBeVisible();
  await expect(basics.locator('.pi-check')).toHaveCount(0);
  await expect(
    drawer.locator('.wizard-step', { hasText: 'Capacity' }).locator('.pi-check'),
  ).toHaveCount(0);
  await expect(drawer.getByText('--default-via')).toHaveCount(0);
  await expect(drawer.getByText('--allow-current-ip')).toHaveCount(0);
  await drawer.locator('.wizard-step', { hasText: 'Review' }).click();

  // The final Create stays blocked, with the validation message and the way back.
  await expect(drawer.getByRole('button', { name: 'Create playhouse' })).toBeDisabled();
  await expect(
    drawer.getByRole('alert').filter({ hasText: 'Playhouse name is required.' }),
  ).toBeVisible();
  await drawer.getByRole('button', { name: 'Fix in Basics' }).click();
  await drawer.getByLabel('Playhouse name', { exact: true }).fill('demo');
  await drawer.locator('.wizard-step', { hasText: 'Review' }).click();
  await expect(drawer.getByText('Playhouse name is required.')).toHaveCount(0);
  await expect(drawer.getByRole('button', { name: 'Basics, needs attention' })).toHaveCount(0);
  await expect(
    drawer.locator('.wizard-step', { hasText: 'Basics' }).locator('.pi-check'),
  ).toBeVisible();
});

test('edit playhouse: plain labels with tips instead of flags and hint lines', async ({ page }) => {
  await page.goto('/playhouse');
  await page.getByRole('button', { name: 'Edit playhouse playhouse-platform-dev' }).click();
  const drawer = page.getByRole('dialog', { name: 'Edit playhouse' });

  await expect(drawer.getByText('Default connection path')).toBeVisible();
  await expect(drawer.getByText('--default-via')).toHaveCount(0);
  await expect(drawer.getByText('--allow-current-ip')).toHaveCount(0);
  await expect(drawer.getByText('--reset-allowlist')).toHaveCount(0);
  await expect(drawer.getByRole('button', { name: 'About IP allowlist' })).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'About Default connection path' })).toBeVisible();
});
