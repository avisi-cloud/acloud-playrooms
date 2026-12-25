import { expect, test } from '@playwright/test';

test('shows how to use a playroom in T3 Code and copies its SSH alias', async ({
  context,
  page,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/rooms/api-development');

  const reach = page.getByRole('region', { name: 'From your own terminal' });
  await expect(reach.getByText('playroom-api-development', { exact: true })).toBeVisible();
  const help = reach.getByRole('button', { name: 'Use in T3 Code' });
  await help.press('Enter');
  const instructions = page.getByRole('dialog', { name: 'Use in T3 Code' });
  await expect(instructions.getByRole('listitem')).toHaveCount(3);
  await expect(instructions).toContainText('Settings → Environments → Add environment → SSH');
  await expect(instructions).toContainText('PATH for non-interactive SSH');
  await expect(instructions).toContainText('idle while T3 Code is connected');
  await page.keyboard.press('Escape');
  await expect(instructions).toBeHidden();
  await expect(help).toBeFocused();

  await reach.getByRole('button', { name: 'Copy T3 Code SSH alias' }).click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe('playroom-api-development');
});

test('hides the T3 Code row when T3 Code is unavailable', async ({ page }) => {
  await page.goto('/rooms/api-development?t3-code=missing');
  const reach = page.getByRole('region', { name: 'From your own terminal' });
  await expect(reach.getByText('ssh playroom-api-development', { exact: true })).toBeVisible();
  await expect(reach.getByRole('button', { name: 'Copy T3 Code SSH alias' })).toHaveCount(0);
});
