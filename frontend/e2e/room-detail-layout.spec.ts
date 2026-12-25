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
    const nameCenter = await verticalCenter(header.getByRole('heading', { level: 1 }));
    for (const control of [
      header.getByRole('button', { name: 'Refresh playroom api-development', exact: true }),
      header.getByRole('button', { name: /^(Pin|Unpin) playroom api-development$/ }),
      header.getByRole('button', { name: 'More actions for playroom api-development' }),
    ]) {
      const controlCenter = await verticalCenter(control);
      expect(
        Math.abs(controlCenter - (await verticalCenter(header.locator('.page-header-stack')))),
      ).toBeLessThanOrEqual(20);
    }
    // The status sits next to the name, on its line.
    expect(
      Math.abs((await verticalCenter(header.getByText('Ready', { exact: true }))) - nameCenter),
    ).toBeLessThanOrEqual(2);
  });
}

test('keeps the actions and all three usage tiles in view without scrolling at 1280×800', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/rooms/api-development');
  const tiles = page.getByRole('list', { name: 'Resource usage' }).getByRole('listitem');
  await expect(tiles).toHaveCount(3);
  for (const target of [
    page.getByRole('button', { name: 'Connect', exact: true }),
    page.getByRole('button', { name: 'Open in editor' }),
    page.getByRole('button', { name: /\bEdit$/ }),
    page.getByRole('button', { name: /\bStop$/ }),
    page.getByRole('button', { name: /Keep running…$/ }),
    tiles.nth(0),
    tiles.nth(1),
    tiles.nth(2),
  ]) {
    await expect(target).toBeInViewport({ ratio: 1 });
  }
});

test('shows each way to connect once, in this order', async ({ page }) => {
  await page.goto('/rooms/api-development');
  const terminal = page.getByRole('region', { name: 'From your own terminal' });
  await expect(terminal.getByText('ssh playroom-api-development', { exact: true })).toHaveCount(1);
  await expect(terminal.getByText('api-development.example.ts.net', { exact: true })).toHaveCount(
    1,
  );
  await expect(terminal).toContainText('Works after the first Connect or Open.');
  await expect(page.getByRole('region', { name: 'In your browser' })).toContainText(
    'Open port 3000',
  );
  await expect(page.locator('body')).not.toContainText('How to reach it');
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toHaveCount(0);
  // The "none" note stays away while nothing is none.
  await expect(page.getByText('“none” means')).toHaveCount(0);
});

test('keeps the SSH host label on one line at 760px', async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 800 });
  await page.goto('/rooms/api-development');

  const terminal = page.getByRole('region', { name: 'From your own terminal' });
  const label = terminal.getByText('Tailscale', { exact: true });
  await expect(label).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const renderedLines = await label.evaluate((element) => {
    const text = document.createRange();
    text.selectNodeContents(element);
    return text.getClientRects().length;
  });
  expect(renderedLines).toBe(1);
});

test('stacks the panels in two columns without a large gap at 1280px', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/rooms/api-development');
  const panel = (title: string) => page.getByRole('region', { name: title, exact: true });
  await expect(panel('About')).toBeVisible();
  await expect(panel('Idle stop')).toBeVisible();
  const [browser, terminal, about, idleStop] = await Promise.all(
    ['In your browser', 'From your own terminal', 'About', 'Idle stop'].map((title) =>
      panel(title).evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        return { top: bounds.top, bottom: bounds.bottom, left: bounds.left };
      }),
    ),
  );
  expect(terminal.top - browser.bottom).toBeLessThanOrEqual(16);
  expect(idleStop.top - about.bottom).toBeLessThanOrEqual(16);
  expect(about.left).toBeGreaterThan(terminal.left);

  await expect(panel('About')).toContainText('opencode');
  await expect(page.getByRole('list', { name: 'Resource usage' })).not.toContainText('opencode');
  await expect(panel('About')).not.toContainText('Home folder');
});

for (const room of ['review-payments', 'failed-image-build', 'integration-tests']) {
  test(`shows ${room} without a hold, and without ports or SSH when it failed`, async ({
    page,
  }) => {
    await page.goto(`/rooms/${room}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(room);
    await expect(page.getByRole('button', { name: /Keep running…$/ })).toHaveCount(0);
    const failed = room === 'failed-image-build';
    await expect(page.getByRole('region', { name: 'In your browser' })).toHaveCount(failed ? 0 : 1);
    await expect(page.getByRole('region', { name: 'From your own terminal' })).toHaveCount(
      failed ? 0 : 1,
    );
    await expect(page.getByRole('region', { name: 'About', exact: true })).toBeVisible();
  });
}

test("offers Start, not Start and connect, on a colleague's stopped room", async ({ page }) => {
  await page.goto('/rooms/review-payments');
  await expect(page.getByRole('button', { name: /\bStart$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Start and connect/ })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'About', exact: true })).toContainText(
    'sam@example.test',
  );
});
