import { expect, type Page, test } from '@playwright/test';

const roomCount = 6;
const gridGap = 16;

function roomCards(page: Page) {
  return page.locator('.room-grid .playroom-card');
}

async function expectAlignedCards(page: Page) {
  const cards = await roomCards(page).evaluateAll((elements) =>
    elements.map((card) => {
      const bounds = card.getBoundingClientRect();
      const actions = card.querySelector('.card-actions')!.getBoundingClientRect();
      const overflow = Math.max(
        ...[...card.querySelectorAll('*')].map((element) => {
          const child = element.getBoundingClientRect();
          if (!child.width && !child.height) return 0;
          return Math.max(
            bounds.left - child.left,
            child.right - bounds.right,
            bounds.top - child.top,
            child.bottom - bounds.bottom,
          );
        }),
      );
      return {
        name: card.getAttribute('aria-label'),
        top: bounds.top,
        left: bounds.left,
        right: bounds.right,
        bottom: bounds.bottom,
        actionsBottom: actions.bottom,
        overflow,
      };
    }),
  );

  for (const card of cards) {
    expect(card.overflow, `${card.name} overflows its card`).toBeLessThanOrEqual(1);
    const sameRow = cards.filter((other) => Math.abs(other.top - card.top) < 1);
    for (const other of sameRow) {
      expect(other.bottom).toBeCloseTo(card.bottom, 0);
      expect(other.actionsBottom).toBeCloseTo(card.actionsBottom, 0);
    }
  }
  return cards;
}

for (const [width, height, columns] of [
  [760, 800, 1],
  [1024, 768, 2],
  [1280, 800, 2],
  [1440, 900, 2],
  [1920, 1080, 3],
]) {
  test(`fills the available width with ${columns} card columns at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/rooms');
    await expect(roomCards(page)).toHaveCount(roomCount);

    const cards = await expectAlignedCards(page);
    const firstRow = cards.filter((card) => Math.abs(card.top - cards[0].top) < 1);
    expect(firstRow).toHaveLength(columns);
    const toolbar = (await page.locator('.page-header-actions').boundingBox())!;
    expect(Math.abs(firstRow.at(-1)!.right - (toolbar.x + toolbar.width))).toBeLessThanOrEqual(
      gridGap,
    );
  });
}

test('shows at least two full rows at 1280×800 and scrolls to the remaining rooms', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/rooms');
  const cards = roomCards(page);
  await expect(cards).toHaveCount(roomCount);

  for (const card of (await cards.all()).slice(0, 4)) {
    await expect(card).toBeInViewport({ ratio: 1 });
  }
  // The next row peeks in but is cut off, which shows there is more to scroll to.
  await expect(cards.nth(4)).not.toBeInViewport({ ratio: 1 });

  const readyCard = page.getByRole('link', { name: 'Open playroom api-development', exact: true });
  await expect(
    readyCard.getByRole('button', { name: 'Copy SSH host for api-development' }),
  ).toBeVisible();
  await expect(readyCard).not.toContainText('api-development.example.ts.net');
  await expect(readyCard.getByRole('meter')).toHaveCount(3);
  const clippedFact = await readyCard
    .locator('.card-sub-text, .card-usage-value')
    .evaluateAll((values) => values.some((value) => value.scrollWidth > value.clientWidth));
  expect(clippedFact).toBe(false);

  await cards.last().scrollIntoViewIfNeeded();
  // Scroll positions are whole pixels, so a fractional layout above can clip a fraction of one.
  await expect(cards.last()).toBeInViewport({ ratio: 0.99 });
});

test('keeps the same card width for owner groups and a single filtered room', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/rooms');
  const cards = roomCards(page);
  await expect(cards).toHaveCount(roomCount);
  const fullGridWidth = (await cards.first().boundingBox())!.width;

  const groupByOwner = page.getByRole('checkbox', { name: 'Group by owner', exact: true });
  await groupByOwner.check();
  await expect(page.locator('.owner-label')).toHaveCount(3);
  for (const card of await expectAlignedCards(page)) {
    expect(card.right - card.left).toBeCloseTo(fullGridWidth, 0);
  }

  await groupByOwner.uncheck();
  await page.getByRole('button', { name: 'Failed 1', exact: true }).click();
  await expect(cards).toHaveCount(1);
  const [filtered] = await expectAlignedCards(page);
  expect(filtered.right - filtered.left).toBeCloseTo(fullGridWidth, 0);
});

test('puts the header rows and the status badges at the same place on every card', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/rooms');
  await expect(roomCards(page)).toHaveCount(roomCount);

  const cards = await roomCards(page).evaluateAll((elements) =>
    elements.map((card) => {
      const cardBox = card.getBoundingClientRect();
      const place = (selector: string) => {
        const box = card.querySelector(selector)?.getBoundingClientRect();
        return box ? { x: box.left - cardBox.left, height: box.height } : null;
      };
      const sub = card.querySelector('.card-sub')!.getBoundingClientRect();
      const head = card.querySelector('.card-head')!.getBoundingClientRect();
      const chip = card.querySelector('app-playroom-status-chip')!.getBoundingClientRect();
      const update = card.querySelector('.card-outdated')?.getBoundingClientRect();
      return {
        headHeight: head.height,
        name: place('.card-name'),
        sub: place('.card-sub'),
        pin: place('.card-pin'),
        chipHeight: chip.height,
        updateHeight: update?.height ?? null,
        updateInSub: update ? update.top >= sub.top - 1 && update.bottom <= sub.bottom + 1 : null,
      };
    }),
  );

  for (const card of cards) {
    expect(card.headHeight).toBeCloseTo(cards[0].headHeight, 0);
    expect(card.headHeight).toBeLessThanOrEqual(80);
    expect(card.name!.x).toBeCloseTo(cards[0].name!.x, 0);
    expect(card.sub!.x).toBeCloseTo(cards[0].sub!.x, 0);
    expect(card.pin!.x).toBeCloseTo(cards[0].pin!.x, 0);
    if (card.updateHeight !== null) {
      expect(card.updateHeight).toBeCloseTo(card.chipHeight, 0);
      expect(card.updateInSub).toBe(true);
    }
  }
});
