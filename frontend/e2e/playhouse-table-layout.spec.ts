import { expect, test } from '@playwright/test';

test('keeps the Kubernetes version, status and room count on one line at 1280px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/playhouse');
  await expect(page.locator('.ph-table tbody tr').first()).toBeVisible();

  const lines = await page.locator('.ph-table').evaluate((table) => {
    const values = table.querySelectorAll(
      'tbody td.col-version .kubernetes-version, tbody td.col-version .p-tag, tbody td .status-cell .p-tag, tbody td.col-rooms .rooms-count',
    );
    return [...values].map((element) => {
      const text = document.createRange();
      text.selectNodeContents(element);
      const lineTops = new Set([...text.getClientRects()].map((box) => Math.round(box.top)));
      return { text: element.textContent?.trim(), lineCount: lineTops.size };
    });
  });

  expect(lines.length).toBeGreaterThan(0);
  expect(lines.filter((value) => value.lineCount !== 1)).toEqual([]);
});

test('wraps a long playhouse name and puts the actions last in the row', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('/playhouse');
  const row = page.getByRole('row').filter({ hasText: 'experiments-with-a-long-name' });
  await expect(row).toBeVisible();
  await expect(row.getByRole('button', { name: /^Use playhouse / })).toBeVisible();
  const fits = await page
    .locator('.ph-table-wrap')
    .evaluate((wrap) => wrap.scrollWidth <= wrap.clientWidth);
  expect(fits).toBe(true);
  const order = await row.locator('td').evaluateAll((cells) => cells.map((cell) => cell.className));
  expect(order.at(-1)).toContain('actions-col');
});
