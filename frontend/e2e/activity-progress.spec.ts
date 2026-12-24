import { expect, test } from '@playwright/test';

test('shows the proxy wait during playroom creation and keeps one output line', async ({
  page,
}) => {
  const start = new Date('2026-11-23T12:00:00Z');
  await page.clock.install({ time: start });
  await page.clock.pauseAt(new Date(start.getTime() + 1000));
  await page.goto('/rooms');
  await page.clock.runFor(5500);
  // The first route waits for acloud's default playhouse, which may start after the clock ran.
  const create = page.getByRole('button', { name: /\bCreate playroom$/ });
  await expect(async () => {
    await page.clock.runFor(200);
    await expect(create).toBeVisible({ timeout: 100 });
  }).toPass();
  await create.click();
  await page.clock.runFor(350);
  const drawer = page.getByRole('dialog', { name: 'Create playroom', exact: true });
  await drawer.getByRole('textbox', { name: 'Name', exact: true }).fill('proxy-wait-demo');
  await drawer.getByRole('button', { name: /\bCreate playroom$/ }).click();
  await page.clock.runFor(250);
  await page.getByRole('button', { name: 'Activity: 1 running', exact: true }).click();
  await page.clock.runFor(600);

  const activity = page.getByRole('region', { name: 'Activity log' });
  const step = activity.getByText('Waiting for the HTTP proxy (may start a new node)');
  const output = activity.getByText(/Waiting for the HTTP proxy of playroom "proxy-wait-demo"/);
  await expect(step).toBeVisible();
  await expect(activity.getByRole('button', { name: 'Cancel', exact: true })).toBeVisible();
  await expect(output).toHaveCount(1);

  await page.clock.runFor(1100);
  await expect(step).toBeVisible();
  await expect(output).toHaveCount(1);
  await expect(output).toHaveText(/\(timeout 6m0s\)\.\s*$/);

  await page.clock.runFor(1200);
  await expect(activity.getByText('OK', { exact: true })).toBeVisible();
  await expect(step).toHaveCount(0);
  await expect(output).toHaveCount(1);
  await expect(output).toContainText('(timeout 6m0s)..');
});
