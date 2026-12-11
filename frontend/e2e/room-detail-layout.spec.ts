import { expect, test } from '@playwright/test';

for (const width of [1024, 1280, 1440]) {
  test(`lines up the room header with the body panels at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/rooms/api-development');
    await expect(page.locator('.actions-row')).toBeVisible();
    const edges = await page.evaluate(() => {
      const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      const header = document.querySelector('.page-header')!;
      return {
        headerLeft: header.querySelector('.page-header-left')!.getBoundingClientRect().left,
        headerRight: header.querySelector('.page-header-right')!.getBoundingClientRect().right,
        bodyLeft: rect('.actions-row').left,
        bodyRight: rect('.actions-row').right,
      };
    });
    expect(Math.abs(edges.headerLeft - edges.bodyLeft)).toBeLessThanOrEqual(1);
    expect(Math.abs(edges.headerRight - edges.bodyRight)).toBeLessThanOrEqual(1);
  });
}

test('keeps the Keep running switch inside the action bar of an own room', async ({ page }) => {
  await page.goto('/rooms/api-development');
  const actions = page.locator('.actions-row');
  await expect(actions.getByRole('switch', { name: 'Keep running' })).toBeVisible();
  await expect(actions).toContainText('Skip evening stops for this playroom on this Mac');
});
