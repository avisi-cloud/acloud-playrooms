import { expect, test } from '@playwright/test';
import { chooseLayout, openViewMenu, startSelecting } from './overview';

test.beforeEach(async ({ page }) => {
  await page.goto('/rooms');
  await expect(
    page.getByRole('link', { name: 'Open playroom api-development', exact: true }),
  ).toBeVisible();
  await chooseLayout(page, 'List');
});

test('shows your rooms as dense rows, colleagues as a list, and remembers both on reload', async ({
  page,
}) => {
  const table = page.getByRole('table', { name: 'Yours', exact: true });
  await expect(table.getByRole('columnheader')).toHaveText(['Name', 'Status', 'Size', 'Actions']);
  await expect(table.locator('tbody tr')).toHaveCount(4);
  const colleagues = page.getByRole('list', { name: 'Colleagues’ playrooms' });
  await expect(colleagues.getByRole('listitem')).toHaveCount(2);
  const toggle = page.getByRole('button', { name: /^Colleagues\s*2$/ });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(colleagues).toBeHidden();
  await page.reload();
  await expect(page.getByRole('button', { name: /^Colleagues\s*2$/ })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  const menu = await openViewMenu(page);
  await expect(menu.getByRole('radio', { name: 'List', exact: true })).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(table.locator('tbody tr')).toHaveCount(4);
  await page.getByRole('button', { name: /^Colleagues\s*2$/ }).click();
  await expect(colleagues).toBeVisible();
});

test('combines search, status, pins and selection across views', async ({ page }) => {
  await page.getByRole('button', { name: 'Pin playroom frontend-redesign', exact: true }).click();
  const table = page.getByRole('table', { name: 'Yours', exact: true });
  await expect(table.locator('tbody tr').first()).toContainText('frontend-redesign');
  await page.getByRole('button', { name: 'Ready 3', exact: true }).click();
  await page.getByRole('textbox', { name: 'Search playrooms' }).fill('claude-code');
  await expect(table.locator('tbody tr')).toHaveCount(1);
  await startSelecting(page);
  await page
    .getByRole('checkbox', { name: 'Select playroom frontend-redesign', exact: true })
    .check();
  await chooseLayout(page, 'Grid');
  await expect(
    page.getByRole('checkbox', { name: 'Select playroom frontend-redesign', exact: true }),
  ).toBeChecked();
  await expect(
    page.getByRole('button', { name: 'Unpin playroom frontend-redesign', exact: true }),
  ).toBeVisible();
  await chooseLayout(page, 'List');
  await expect(
    page.getByRole('checkbox', { name: 'Select playroom frontend-redesign', exact: true }),
  ).toBeChecked();
});

test('reaches the shared action host and room details from a row', async ({ page }) => {
  await page.getByRole('button', { name: /More actions for playroom api-development$/ }).click();
  await expect(page.getByRole('menuitem', { name: /Copy SSH command/ })).toContainText(
    'ssh playroom-api-development',
  );
  await expect(page.getByRole('menuitem', { name: /Connect with other options/ })).toContainText(
    'User, terminal, route, ports',
  );
  await page.getByRole('menuitem', { name: /Connect with other options/ }).click();
  const connect = page.getByRole('dialog', { name: 'Connect to api-development', exact: true });
  await expect(connect).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /More actions for playroom api-development$/ }).click();
  await page.getByRole('menuitem', { name: /Open details$/ }).click();
  await expect(page).toHaveURL('/rooms/api-development');
  await page.getByRole('button', { name: /\bPlayrooms$/ }).click();
  const layout = await openViewMenu(page);
  await expect(layout.getByRole('radio', { name: 'List', exact: true })).toBeChecked();
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Open playroom frontend-redesign', exact: true }).click();
  await expect(page).toHaveURL('/rooms/frontend-redesign');
});

for (const width of [1280, 900]) {
  test(`keeps the table and every row action inside the page at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const table = page.getByRole('table', { name: 'Yours', exact: true });
    await expect
      .poll(() => table.evaluate((element) => element.scrollWidth <= element.clientWidth + 1))
      .toBe(true);
    const tableBox = await table.boundingBox();
    expect(tableBox).not.toBeNull();
    expect(tableBox!.x + tableBox!.width).toBeLessThanOrEqual(width);
    const row = table.locator('tbody tr').filter({ hasText: 'api-development' });
    // Every row in Yours is yours, and the ports are in the room details.
    await expect(row.locator('td')).toHaveCount(4);
    const buttons = row.locator('td').last().getByRole('button');
    await expect(buttons).toHaveCount(4);
    for (const button of await buttons.all()) {
      const box = await button.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(tableBox!.x);
      expect(box!.x + box!.width).toBeLessThanOrEqual(tableBox!.x + tableBox!.width);
    }
    if (width === 900)
      await expect(table.getByRole('columnheader', { name: 'Size', exact: true })).toBeHidden();
    await expect(
      row.getByRole('button', { name: /Connect to playroom api-development$/ }),
    ).toBeVisible();
  });
}

test('keeps status chips and action buttons whole and aligned at 1280px', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const table = page.getByRole('table', { name: 'Yours', exact: true });
  const row = table.locator('tbody tr').filter({ hasText: 'frontend-redesign' });
  const outdated = row.locator('.row-outdated');
  await expect(outdated).toHaveText('Update available');
  const outdatedBox = await outdated.boundingBox();
  expect(outdatedBox!.height).toBeLessThan(24);
  const heights = new Set<number>();
  for (const button of await row.locator('td').last().getByRole('button').all()) {
    heights.add(Math.round((await button.boundingBox())!.height));
  }
  expect(heights.size).toBe(1);
  const actionsHeader = await table.getByRole('columnheader', { name: 'Actions' }).boundingBox();
  const lastButton = await row.locator('td').last().getByRole('button').last().boundingBox();
  expect(
    Math.abs(actionsHeader!.x + actionsHeader!.width - (lastButton!.x + lastButton!.width)),
  ).toBeLessThanOrEqual(8);
  const disposable = table
    .locator('tbody tr')
    .filter({ hasText: 'integration-tests' })
    .locator('.row-sub .row-tag');
  await expect(disposable).toHaveText('Disposable');
});
