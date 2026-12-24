import { expect, test, type Locator } from '@playwright/test';

function verticalCenter(locator: Locator) {
  return locator.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    return bounds.top + bounds.height / 2;
  });
}

for (const width of [760, 1024, 1280, 1440]) {
  test(`aligns the header controls and body panels at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/rooms/api-development');
    await expect(page.locator('.actions-row')).toBeVisible();
    const edges = await page.evaluate(() => {
      const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      return {
        headerLeft: rect('.page-header-left').left,
        headerRight: rect('.page-header-right').right,
        bodyLeft: rect('.actions-row').left,
        bodyRight: rect('.actions-row').right,
      };
    });
    expect(Math.abs(edges.headerLeft - edges.bodyLeft)).toBeLessThanOrEqual(1);
    expect(Math.abs(edges.headerRight - edges.bodyRight)).toBeLessThanOrEqual(1);

    const header = page.locator('header');
    const titleCenter = await verticalCenter(header.locator('.page-header-stack'));
    for (const control of [
      header.getByRole('button', { name: /\bPlayrooms$/ }),
      header.getByRole('button', { name: 'Refresh playroom api-development', exact: true }),
      header.getByRole('button', { name: /^(Pin|Unpin) playroom api-development$/ }),
      header.getByText('Ready', { exact: true }),
    ]) {
      expect(Math.abs((await verticalCenter(control)) - titleCenter)).toBeLessThanOrEqual(1);
    }
  });
}

test('keeps the SSH connection label on one line at 760px', async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 800 });
  await page.goto('/rooms/api-development');

  const reachPanel = page.getByRole('region', { name: 'How to reach it' });
  const label = reachPanel.getByText('Tailscale', { exact: true });
  await expect(label).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const renderedLines = await label.evaluate((element) => {
    const text = document.createRange();
    text.selectNodeContents(element);
    return text.getClientRects().length;
  });
  expect(renderedLines).toBe(1);
});

test('keeps the Keep running switch inside the action bar of an own room', async ({ page }) => {
  await page.goto('/rooms/api-development');
  const actions = page.locator('.actions-row');
  await expect(actions.getByRole('switch', { name: 'Keep running' })).toBeVisible();
  await expect(actions).toContainText('Skip evening stops for this playroom on this Mac');
});

test('stacks the panels in two columns without a large gap at 1280px', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/rooms/api-development');
  const panel = (title: string) =>
    page.locator('.list-section').filter({ has: page.getByRole('heading', { name: title }) });
  await expect(panel('Resources')).toBeVisible();
  await expect(panel('Idle stop')).toBeVisible();
  const [connection, resources, storage, idleStop, metadata] = await Promise.all(
    ['Connection', 'Resources', 'Storage & security', 'Idle stop', 'Metadata'].map((title) =>
      panel(title).evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        return { top: bounds.top, bottom: bounds.bottom };
      }),
    ),
  );
  expect(resources.top - connection.bottom).toBeLessThanOrEqual(16);
  expect(idleStop.top - storage.bottom).toBeLessThanOrEqual(16);
  expect(metadata.top - idleStop.bottom).toBeLessThanOrEqual(16);

  const resourcesPanel = panel('Resources');
  await expect(resourcesPanel).not.toContainText('opencode');
  await expect(panel('Metadata')).toContainText('opencode');
  await expect(panel('Storage & security')).not.toContainText('Home folder');
});
