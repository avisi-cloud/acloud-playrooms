import { expect, test } from '@playwright/test';

test('keeps region cells and version chips on one line at 1280px', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/playhouse');
  await expect(page.locator('.ph-table tbody tr').first()).toBeVisible();

  const lines = await page.locator('.ph-table').evaluate((table) => {
    const values = table.querySelectorAll(
      'tbody td.col-region, tbody .col-version .p-tag, tbody .col-version .layout-version, tbody .col-version .kubernetes-version',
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
