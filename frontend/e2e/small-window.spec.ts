import { expect, test } from '@playwright/test';
import { chooseLayout } from './overview';

const DUMMY_NAMES = [
  'api-development',
  'failed-image-build',
  'frontend-redesign',
  'integration-tests',
  'review-payments',
  'workspace-with-a-long-name-for-layout-experiments',
];

async function open(page: import('@playwright/test').Page, width: number, height = 650) {
  await page.setViewportSize({ width, height });
  await page.goto('/rooms');
  await expect(page.getByRole('heading', { name: /Playrooms/ })).toBeVisible();
}

test('keeps the full sidebar from 1100px and makes it a 64px strip below', async ({ page }) => {
  await open(page, 1100, 800);
  const sidebar = page.locator('aside.sidebar');
  await expect(sidebar).toBeVisible();
  expect((await sidebar.boundingBox())!.width).toBe(248);
  await expect(page.getByText('Working in', { exact: true })).toBeVisible();
  await expect(page.getByText('Avisi Playground.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Choose playhouse:/ })).toHaveCount(0);

  await page.setViewportSize({ width: 1099, height: 800 });
  await expect.poll(async () => (await sidebar.boundingBox())!.width).toBe(64);
  // Read out but not drawn: one pixel, so the button keeps its name.
  expect((await page.getByText('Working in', { exact: true }).boundingBox())!.width).toBeLessThan(
    2,
  );
  await expect(page.getByText('Avisi Playground.')).toBeHidden();
});

test('gives every icon in the strip an accessible name and a tooltip', async ({ page }) => {
  await open(page, 900);
  const sidebar = page.locator('aside.sidebar');
  await expect(sidebar.getByRole('img', { name: 'Avisi' })).toBeVisible();
  const named = [
    sidebar.getByRole('button', { name: /^Playhouse playhouse-platform-dev/ }),
    sidebar.getByRole('link', { name: /^Playrooms/ }),
    sidebar.getByRole('link', { name: /tool missing/ }),
    sidebar.getByRole('button', { name: /^Activity:/ }),
    sidebar.getByRole('button', { name: /^Notifications:/ }),
    sidebar.getByRole('button', { name: 'Settings', exact: true }),
    sidebar.getByRole('button', { name: /^Account:/ }),
  ];
  for (const control of named) {
    await expect(control).toBeVisible();
    const box = (await control.boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(64);
    expect(box.x + box.width).toBeLessThanOrEqual(70);
  }
  await named[1].hover();
  await expect(page.getByRole('tooltip', { name: 'Playrooms' })).toBeVisible();
  await named[0].hover();
  await expect(page.getByRole('tooltip')).toContainText('playhouse-platform-dev');
});

test('reaches every control in the strip with the keyboard', async ({ page }) => {
  await open(page, 900);
  const sidebar = page.locator('aside.sidebar');
  const controls = sidebar.locator('button:visible, a[href]:visible');
  const count = await controls.count();
  expect(count).toBeGreaterThanOrEqual(7);
  const reached = new Set<string>();
  await page.locator('a.skip-link').focus();
  for (let step = 0; step < count + 2; step += 1) {
    await page.keyboard.press('Tab');
    const inside = await page.evaluate(() => !!document.activeElement?.closest('aside.sidebar'));
    if (!inside) break;
    reached.add(
      await page.evaluate(
        () =>
          document.activeElement?.getAttribute('aria-label') ||
          document.activeElement?.textContent?.trim() ||
          '',
      ),
    );
  }
  expect(reached.size).toBe(count);
});

test('names the playhouse in the page header and opens the chooser from it', async ({ page }) => {
  await open(page, 900);
  const opener = page.getByRole('button', { name: 'Choose playhouse: playhouse-platform-dev' });
  await expect(opener).toBeVisible();
  await expect(opener).toContainText('playhouse-platform-dev');
  await opener.focus();
  await page.keyboard.press('Enter');
  const chooser = page.getByRole('dialog', { name: 'Choose a playhouse', exact: true });
  await expect(chooser).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(chooser).toBeHidden();
  await expect(opener).toBeFocused();
});

for (const width of [760, 900, 1024]) {
  test(`reads every name in the list without scrolling sideways at ${width}px`, async ({
    page,
  }) => {
    await open(page, width, 650);
    await chooseLayout(page, 'List');
    const table = page.getByRole('table', { name: 'Yours', exact: true });
    await expect(table.getByRole('columnheader', { name: 'Image' })).toHaveCount(0);
    await expect(table.getByRole('columnheader', { name: 'Age' })).toHaveCount(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await expect
      .poll(() =>
        page
          .locator('.room-table-scroll')
          .evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
      )
      .toBe(true);
    for (const name of DUMMY_NAMES.slice(0, 4)) {
      const label = table.getByRole('link', { name: `Open playroom ${name}`, exact: true });
      const fits = await label.evaluate(
        (element) =>
          element.scrollWidth <= element.clientWidth &&
          element.scrollHeight <= element.clientHeight + 1,
      );
      expect(fits, `${name} is cut short`).toBe(true);
    }
    const row = table.locator('tbody tr').filter({ hasText: 'api-development' });
    await expect(row.locator('.row-sub')).toContainText('opencode');
    await expect(row.locator('.row-sub')).toContainText('3h');
    await expect(row.getByRole('group', { name: 'Live usage' }).getByRole('meter')).toHaveCount(3);
  });
}

test('keeps the colleagues’ long name inside the page at 900px', async ({ page }) => {
  await open(page, 900, 650);
  const colleagues = page.getByRole('list', { name: 'Colleagues’ playrooms' });
  await colleagues.scrollIntoViewIfNeeded();
  for (const name of DUMMY_NAMES.slice(4)) {
    const label = colleagues.getByRole('link', { name: `Open playroom ${name}` });
    await expect(label).toBeVisible();
    // Wrapped onto a second line, not cut: nothing is hidden past the box.
    const whole = await label.evaluate(
      (element) => element.scrollHeight <= element.clientHeight + 1,
    );
    expect(whole, `${name} is cut short`).toBe(true);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});
