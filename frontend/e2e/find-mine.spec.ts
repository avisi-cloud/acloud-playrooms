import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/rooms');
  await expect(
    page.getByRole('link', { name: 'Open playroom api-development', exact: true }),
  ).toBeVisible();
});

test('reads nothing in other playhouses until Find mine is clicked, then lists your rooms per playhouse', async ({
  page,
}) => {
  await expect(page.getByRole('region', { name: 'Yours in other playhouses' })).toHaveCount(0);
  await expect(page.getByText('load-experiment')).toHaveCount(0);

  await page.getByRole('button', { name: 'Find mine in all playhouses' }).click();
  const results = page.getByRole('region', { name: 'Yours in other playhouses' });
  await expect(results).toBeVisible();

  const experiments = results.getByRole('region', { name: 'playhouse-platform-sandbox' });
  await expect(experiments.getByRole('button', { name: /^Open playroom / })).toHaveCount(2);
  await expect(experiments).toContainText('load-experiment');
  await expect(experiments).toContainText('Ready');
  await expect(experiments).toContainText('terraform-spike');
  await expect(experiments).toContainText('Stopped');
  await expect(experiments).toContainText('3h');
  // Someone else's room in the same playhouse is not yours.
  await expect(results).not.toContainText('colleague-sandbox');

  // A playhouse that cannot be read is named, and does not hide the others.
  const unreachable = results.getByRole('region', {
    name: 'playhouse-platform-infrastructure-experiments-with-a-long-name',
  });
  await expect(unreachable).toContainText('Could not read this playhouse');
  await expect(unreachable).toContainText('i/o timeout');
  await expect(results.getByRole('status')).toContainText('1 could not be read');
});

test('opens a found room in its own playhouse, by keyboard', async ({ page }) => {
  await page.getByRole('button', { name: 'Find mine in all playhouses' }).focus();
  await page.keyboard.press('Enter');
  const open = page.getByRole('button', {
    name: 'Open playroom load-experiment in playhouse playhouse-platform-sandbox',
  });
  await open.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/rooms/load-experiment');
  await expect(page.getByRole('heading', { name: 'load-experiment', level: 1 })).toBeVisible();
  await expect(
    page.getByRole('button', {
      name: /Playhouse playhouse-platform-sandbox/,
    }),
  ).toBeVisible();
});

test('hides the results and returns focus to the link', async ({ page }) => {
  const find = page.getByRole('button', { name: 'Find mine in all playhouses' });
  await find.click();
  const results = page.getByRole('region', { name: 'Yours in other playhouses' });
  await expect(results).toBeVisible();
  await results.getByRole('button', { name: 'Hide' }).click();
  await expect(results).toHaveCount(0);
  await expect(find).toBeFocused();
});

for (const width of [760, 1024, 1280]) {
  test(`keeps the results inside the page at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.getByRole('button', { name: 'Find mine in all playhouses' }).click();
    const results = page.getByRole('region', { name: 'Yours in other playhouses' });
    await expect(results.getByText('load-experiment')).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    const box = (await results.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(width);
  });
}
