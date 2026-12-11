import { expect, type Page, test } from '@playwright/test';

const roomNameCount = 6;

async function expectEveryCardToHoldItsContent(page: Page) {
  const cardBoxes = await page.locator('.room-grid > *').evaluateAll((cards) =>
    cards.map((card) => {
      const cardBox = card.getBoundingClientRect();
      const lowestDescendantBottom = Math.max(
        ...[...card.querySelectorAll('*')].map((element) => element.getBoundingClientRect().bottom),
      );
      return {
        name: card.querySelector('.card-name')?.textContent?.trim() ?? '',
        top: cardBox.top,
        height: cardBox.height,
        overflowBelow: lowestDescendantBottom - cardBox.bottom,
      };
    }),
  );
  for (const card of cardBoxes) {
    expect(card.overflowBelow, `${card.name} overflows its card`).toBeLessThanOrEqual(1);
  }
  return cardBoxes;
}

function expectCardsInOneRowToShareHeight(cards: { top: number; height: number }[]) {
  for (const card of cards) {
    const sameRow = cards.filter((other) => Math.abs(other.top - card.top) < 1);
    for (const other of sameRow) {
      expect(other.height).toBeCloseTo(card.height, 0);
    }
  }
}

for (const width of [1024, 1280, 1440]) {
  test(`keeps the whole action row inside every playroom card at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/rooms');
    await expect(page.locator('.room-grid > *')).toHaveCount(roomNameCount);

    const cards = await expectEveryCardToHoldItsContent(page);
    expectCardsInOneRowToShareHeight(cards);

    const stop = page.getByRole('button', { name: 'Stop playroom api-development' });
    const card = page.getByRole('link', { name: 'Open playroom api-development', exact: true });
    const stopBox = (await stop.boundingBox())!;
    const cardBox = (await card.boundingBox())!;
    expect(stopBox.y + stopBox.height).toBeLessThanOrEqual(cardBox.y + cardBox.height);
  });
}

test('keeps the action row inside the cards of the large grid and of grouped owners', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/rooms');
  await expect(page.locator('.room-grid > *')).toHaveCount(roomNameCount);

  await page.getByRole('checkbox', { name: 'Group by owner', exact: true }).check();
  await expect(page.locator('.owner-label')).toHaveCount(3);
  expectCardsInOneRowToShareHeight(await expectEveryCardToHoldItsContent(page));

  await page.getByRole('checkbox', { name: 'Group by owner', exact: true }).uncheck();
  await page.getByRole('button', { name: 'Ready 3', exact: true }).click();
  await expect(page.locator('.room-grid-large')).toBeVisible();
  expectCardsInOneRowToShareHeight(await expectEveryCardToHoldItsContent(page));
});
