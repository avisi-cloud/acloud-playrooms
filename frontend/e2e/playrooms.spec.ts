import { expect, type Page, test } from '@playwright/test';
import { chooseSort, roomOf, startSelecting } from './overview';

// Icon glyphs are included in accessible names, so match action text at the end.

// Click the room name: the middle of a card can hold one of its action buttons.
async function openRoom(page: Page, name: string) {
  const link = page.getByRole('link', { name: `Open playroom ${name}`, exact: true });
  // A colleague's room is a row whose own name is the link.
  const cardName = link.locator('.card-name');
  await ((await cardName.count()) ? cardName : link).click();
  await expect(page).toHaveURL(new RegExp(`/rooms/.+`));
}

test.beforeEach(async ({ page }) => {
  await page.goto('/rooms');
  await expect(
    page.getByRole('link', { name: 'Open playroom api-development', exact: true }),
  ).toBeVisible();
});

for (const [width, height] of [
  [1024, 768],
  [1280, 800],
]) {
  test(`keeps title, search, View and Create on one line and the status chips on the next at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const search = page.getByRole('textbox', { name: 'Search playrooms' });
    const title = page.getByRole('heading', { level: 1, name: 'Playrooms.' });
    const view = page.getByRole('button', { name: /\bView$/ });
    const create = page.getByRole('button', { name: /\bCreate playroom$/ });
    const searchBounds = (await search.boundingBox())!;
    const rowCenter = searchBounds.y + searchBounds.height / 2;
    for (const control of [title, search, view, create]) {
      await expect(control).toBeInViewport({ ratio: 1 });
      const bounds = (await control.boundingBox())!;
      expect(Math.abs(bounds.y + bounds.height / 2 - rowCenter)).toBeLessThanOrEqual(3);
    }
    const chips = page.getByRole('group', { name: 'Filter by status' });
    const chipsBounds = (await chips.boundingBox())!;
    expect(chipsBounds.y).toBeGreaterThanOrEqual(searchBounds.y + searchBounds.height);
    await expect(page.getByRole('button', { name: 'Refresh', exact: false })).toBeVisible();
    await expect(page.getByText(/^Updated /)).toBeVisible();
    // The shortcuts sit on their controls; the legend and the breadcrumb are gone.
    await expect(page.locator('.shortcut-hint')).toHaveCount(0);
    await expect(search).toHaveAttribute('aria-keyshortcuts', '/');
    await expect(create).toHaveAttribute('aria-keyshortcuts', 'c');
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Requested resources' })).toHaveCount(0);
  });
}

test('starts the first card at most 180px from the top at 1280×800', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const top = await page
    .locator('app-playroom-card')
    .first()
    .evaluate((element) => {
      return element.getBoundingClientRect().top;
    });
  expect(top).toBeLessThanOrEqual(180);
});

test('explains a possible node scale-up on the pending room card and in its details', async ({
  page,
}) => {
  const hint = 'Starting a node can take a few minutes.';
  const pending = page.getByRole('link', { name: 'Open playroom integration-tests' });
  await expect(pending.getByText(hint)).toBeVisible();
  await expect(pending).toHaveAccessibleDescription(hint);
  await expect(page.getByRole('link', { name: 'Open playroom api-development' })).not.toContainText(
    hint,
  );
  await openRoom(page, 'integration-tests');
  await expect(page.getByRole('status').filter({ hasText: hint })).toBeVisible();
});

test('shows fixture statuses and narrows playrooms by search and status', async ({ page }) => {
  const rooms = page.getByRole('region', { name: 'Playrooms', exact: true });
  await expect(rooms.getByRole('link')).toHaveCount(6);
  for (const [name, status] of [
    ['api-development', 'Ready'],
    ['frontend-redesign', 'Ready'],
    ['review-payments', 'Stopped'],
    ['integration-tests', 'Creating'],
    ['failed-image-build', 'Failed'],
    ['workspace-with-a-long-name-for-layout-experiments', 'Ready'],
  ]) {
    await expect(roomOf(page, name)).toContainText(status);
  }

  await page.getByRole('textbox', { name: 'Search playrooms' }).fill('review');
  await expect(rooms.getByRole('link')).toHaveCount(1);
  await expect(
    rooms.getByRole('link', { name: 'Open playroom review-payments', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Stopped 1', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ready 3', exact: true })).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Search playrooms' }).clear();
  await page.getByRole('button', { name: 'Ready 3', exact: true }).click();
  await page.getByRole('textbox', { name: 'Search playrooms' }).fill('review');
  await expect(rooms.getByRole('link')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'No playrooms match' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Search playrooms' }).clear();
  await expect(rooms.getByRole('link')).toHaveCount(3);
  await page.getByRole('button', { name: 'Stopped 1', exact: true }).click();
  await expect(rooms.getByRole('link')).toHaveCount(1);
  await expect(
    rooms.getByRole('link', { name: 'Open playroom review-payments', exact: true }),
  ).toBeVisible();
});

test('searches images and both forwarded port numbers', async ({ page }) => {
  const rooms = page.getByRole('region', { name: 'Playrooms', exact: true });
  const search = page.getByRole('textbox', { name: 'Search playrooms' });
  await search.fill('custom-image:missing');
  await expect(rooms.getByRole('link')).toHaveCount(1);
  await expect(rooms.getByRole('link').first()).toHaveAttribute(
    'aria-label',
    'Open playroom failed-image-build',
  );
  for (const port of ['8080', '3000']) {
    await search.fill(port);
    await expect(rooms.getByRole('link')).toHaveCount(5);
    await expect(
      rooms.getByRole('link', { name: 'Open playroom review-payments', exact: true }),
    ).toHaveCount(0);
  }
});

test('keeps card widths and icon actions when filtering at 760px', async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 800 });
  const card = page.getByRole('link', { name: 'Open playroom api-development', exact: true });
  const rooms = page.getByRole('region', { name: 'Playrooms', exact: true });
  const open = card.getByRole('button', { name: 'Open playroom api-development in editor' });
  const stop = card.getByRole('button', { name: 'Stop playroom api-development' });
  await expect(open).toBeVisible();
  const cardWidth = (await card.boundingBox())!.width;
  await page.getByRole('button', { name: 'Ready 3', exact: true }).click();
  await expect(rooms.getByRole('link')).toHaveCount(3);
  await expect(open).toBeVisible();
  await expect(stop).toBeVisible();
  await expect(
    card.getByRole('button', { name: 'Copy SSH host for api-development' }),
  ).toBeVisible();
  await expect(card.getByRole('group', { name: 'Live usage' })).toBeVisible();
  const bounds = (await card.boundingBox())!;
  expect(bounds.width).toBeCloseTo(cardWidth, 0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(760);
  for (const button of await card.getByRole('button').all()) {
    const buttonBounds = (await button.boundingBox())!;
    expect(buttonBounds.x + buttonBounds.width).toBeLessThanOrEqual(bounds.x + bounds.width);
    expect(buttonBounds.y + buttonBounds.height).toBeLessThanOrEqual(bounds.y + bounds.height);
  }
  await page.getByRole('textbox', { name: 'Search playrooms' }).fill('api-development');
  await expect(rooms.getByRole('link')).toHaveCount(1);
  await expect(open).toBeVisible();
});

test('opens a room and returns to the overview', async ({ page }) => {
  await openRoom(page, 'api-development');
  await expect(page).toHaveURL('/rooms/api-development');
  await expect(page.getByRole('heading', { level: 1, name: 'api-development.' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'In your browser', exact: true })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'From your own terminal', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: /\bPlayrooms$/ }).click();
  await expect(page).toHaveURL('/rooms');
  await expect(
    page.getByRole('region', { name: 'Playrooms', exact: true }).getByRole('link'),
  ).toHaveCount(6);
});

test('creates a simulated playroom in Easy mode', async ({ page }) => {
  await page.getByRole('button', { name: /\bCreate playroom$/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Create playroom', exact: true });
  await expect(drawer.getByRole('button', { name: 'Advanced', exact: true })).toBeVisible();
  await drawer.getByRole('textbox', { name: 'Name', exact: true }).fill('browser-test-room');
  await drawer.getByRole('button', { name: /\bCreate playroom$/ }).click();
  await expect(drawer).toBeHidden();
  const room = page.getByRole('link', { name: 'Open playroom browser-test-room', exact: true });
  await expect(room).toBeVisible();
  await expect(room).toContainText('Ready');
  await page.getByRole('button', { name: /\bRefresh$/ }).click();
  await expect(room).toBeVisible();
});

test('chooses a size preset and adjusts supported resources', async ({ page }) => {
  await page.getByRole('button', { name: /\bCreate playroom$/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Create playroom', exact: true });
  const sizes = drawer.getByRole('radiogroup', { name: 'Size', exact: true });
  await sizes.getByRole('radio', { name: /^Medium/ }).click();
  await expect(sizes.getByRole('radio', { name: /^Medium/, checked: true })).toBeVisible();

  await sizes.getByRole('radio', { name: /^Custom/ }).click();
  await drawer.getByRole('button', { name: 'Decrease CPU maximum', exact: true }).click();
  await expect(drawer.getByRole('slider', { name: 'CPU maximum', exact: true })).toHaveAttribute(
    'aria-valuetext',
    '2 CPU',
  );
  await drawer.getByRole('button', { name: 'Increase Disk', exact: true }).click();
  await expect(drawer.getByRole('slider', { name: 'Disk', exact: true })).toHaveAttribute(
    'aria-valuetext',
    '50 GiB',
  );

  await drawer.getByRole('button', { name: 'Advanced', exact: true }).click();
  await drawer.getByRole('button', { name: /\bNext: / }).click();
  const maximum = drawer.getByRole('slider', { name: 'CPU maximum', exact: true });
  const guaranteed = drawer.getByRole('slider', { name: 'CPU guaranteed', exact: true });
  await expect(maximum).toHaveAttribute('aria-valuetext', '2 CPU');
  await maximum.press('Home');
  await guaranteed.press('Home');
  await expect(maximum).toHaveAttribute('aria-valuetext', 'None');
  await expect(guaranteed).toHaveAttribute('aria-valuetext', 'None');
});

test('puts the coding tool and the repositories first in Easy mode and suggests a name', async ({
  page,
}) => {
  await page.getByRole('button', { name: /\bCreate playroom$/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Create playroom', exact: true });
  const tool = drawer.getByRole('heading', { name: 'Coding tool', exact: true });
  const inside = drawer.getByRole('heading', { name: 'Repositories', exact: true });
  const name = drawer.getByRole('textbox', { name: 'Name', exact: true });
  const nameSource = drawer.locator('#create-name-source');
  await expect(inside).toBeVisible();
  await expect(drawer.getByRole('heading', { name: 'Name, image and size' })).toHaveCount(0);
  const toolBox = await tool.boundingBox();
  const insideBox = await inside.boundingBox();
  const sizeBox = await drawer.getByText('Size', { exact: true }).first().boundingBox();
  const nameBox = await name.boundingBox();
  expect(toolBox!.y).toBeLessThan(insideBox!.y);
  expect(insideBox!.y).toBeLessThan(sizeBox!.y);
  expect(sizeBox!.y).toBeLessThan(nameBox!.y);

  await expect(name).toHaveValue(/^[a-z]+-[a-z]+$/);
  await expect(nameSource).toHaveText('random');
  await drawer.getByRole('button', { name: 'Pick a random name', exact: true }).click();
  await expect(name).toHaveValue(/^[a-z]+-[a-z]+$/);

  const search = drawer.getByRole('combobox', { name: 'Add a repository' });
  await search.fill('state-api');
  await drawer
    .getByRole('listbox', { name: 'Repositories' })
    .getByRole('option', { name: /platform\/state-api/ })
    .click();
  await expect(name).toHaveValue('state-api');
  await expect(nameSource).toHaveText('from first repo');

  await name.fill('my-own-room');
  await expect(nameSource).toHaveCount(0);
  await drawer.getByRole('button', { name: 'Remove platform/state-api' }).click();
  await expect(name).toHaveValue('my-own-room');
});

test('shows what Easy create does with the API key of a Claude Code image', async ({ page }) => {
  await page.getByRole('button', { name: /\bCreate playroom$/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Create playroom', exact: true });
  const keyLine = drawer.locator('.key-line');
  await expect(keyLine).toHaveCount(0);
  const tools = drawer.getByRole('radiogroup', { name: 'Coding tool', exact: true });
  await tools.getByRole('radio', { name: /^claude-code(?!-)/ }).click();
  await expect(keyLine).toContainText('ANTHROPIC_API_KEY is not passed');
  await drawer.getByRole('button', { name: 'Pass it from your Mac', exact: true }).click();
  await expect(keyLine).toContainText('ANTHROPIC_API_KEY passed from your Mac');
  await tools.getByRole('radio', { name: /^opencode/ }).click();
  await expect(keyLine).toHaveCount(0);
});

test('shows the tools and the sizes as tiles that can be compared without clicking', async ({
  page,
}) => {
  await page.getByRole('button', { name: /\bCreate playroom$/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Create playroom', exact: true });
  const tools = drawer.getByRole('radiogroup', { name: 'Coding tool', exact: true });
  await expect(tools.getByRole('radio', { name: /^opencode.*Your default/ })).toBeChecked();
  await expect(
    tools.getByRole('radio', { name: /^claude-code-dind.*Needs privileged/ }),
  ).toBeVisible();
  const sizes = drawer.getByRole('radiogroup', { name: 'Size', exact: true });
  await expect(
    sizes.getByRole('radio', { name: /^Small.*0\.25–2 CPU.*2 GiB memory/ }),
  ).toBeVisible();
  await expect(sizes.getByRole('radio', { name: /^Max.*Whole machine/ })).toBeVisible();
  // The line about the machine is behind the ⓘ next to Size, not a fixed line under the tiles.
  await expect(drawer.locator('.size-meta')).toHaveCount(0);
  await expect(drawer.getByRole('button', { name: 'About size', exact: true })).toBeVisible();
});

test('moves between tiles with the arrow keys like a radio group', async ({ page }) => {
  await page.getByRole('button', { name: /\bCreate playroom$/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Create playroom', exact: true });
  const sizes = drawer.getByRole('radiogroup', { name: 'Size', exact: true });
  await sizes.getByRole('radio', { name: /^Your default/ }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(sizes.getByRole('radio', { name: /^Small/ })).toBeFocused();
  await expect(sizes.getByRole('radio', { name: /^Small/ })).toBeChecked();
  await page.keyboard.press('End');
  await expect(sizes.getByRole('radio', { name: /^Custom/ })).toBeChecked();
  await page.keyboard.press('ArrowRight');
  await expect(sizes.getByRole('radio', { name: /^Your default/ })).toBeChecked();
});

test('still creates with an image outside the catalog through Other image', async ({ page }) => {
  await page.getByRole('button', { name: /\bCreate playroom$/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Create playroom', exact: true });
  const tools = drawer.getByRole('radiogroup', { name: 'Coding tool', exact: true });
  await tools.getByRole('radio', { name: /^Other image/ }).click();
  await drawer.getByRole('textbox', { name: 'Image', exact: true }).fill('ghcr.io/example/tool:1');
  await expect(
    tools.getByRole('radio', { name: /^Other image.*ghcr\.io\/example\/tool:1/ }),
  ).toBeChecked();
  await tools.getByRole('radio', { name: /^opencode/ }).click();
  await expect(drawer.getByRole('textbox', { name: 'Image', exact: true })).toHaveCount(0);
});

test('opens Advanced on Review from the defaults line in Easy', async ({ page }) => {
  await page.getByRole('button', { name: /\bCreate playroom$/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Create playroom', exact: true });
  await expect(drawer.getByText('Network, safety and the rest use your defaults.')).toBeVisible();
  await drawer.getByRole('button', { name: 'Show them', exact: true }).click();
  await expect(drawer.getByRole('button', { name: 'Advanced', pressed: true })).toBeVisible();
  await expect(
    drawer
      .getByRole('navigation', { name: 'Create playroom settings' })
      .getByRole('button', { name: /Review/ }),
  ).toHaveAttribute('aria-current', 'step');
});

async function startFromMenu(page: Page, name: string) {
  await page.getByLabel(`More actions for playroom ${name}`, { exact: true }).click();
  await page.getByRole('menuitem', { name: 'Start', exact: true }).click();
}

test('stops and starts a playroom', async ({ page }) => {
  await openRoom(page, 'api-development');
  await page.getByRole('button', { name: /\bStop$/ }).click();
  await expect(page.getByRole('button', { name: /\bStart and connect$/ })).toBeVisible();
  await page.getByRole('button', { name: /\bPlayrooms$/ }).click();
  await expect(
    page.getByRole('link', { name: 'Open playroom api-development', exact: true }),
  ).toContainText('Stopped');
  await openRoom(page, 'api-development');
  await startFromMenu(page, 'api-development');
  await expect(page.getByRole('button', { name: /\bStop$/ })).toBeVisible();
  await page.getByRole('button', { name: /\bPlayrooms$/ }).click();
  await expect(
    page.getByRole('link', { name: 'Open playroom api-development', exact: true }),
  ).toContainText('Ready');
});

test('requires the matching name before deleting a playroom', async ({ page }) => {
  await openRoom(page, 'api-development');
  await page.getByLabel('More actions for playroom api-development', { exact: true }).click();
  await page.getByRole('menuitem', { name: 'Delete playroom', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete api-development', exact: true });
  const deleteButton = dialog.getByRole('button', { name: /\bDelete$/ });
  const removed = dialog.getByRole('list', { name: 'What deleting removes', exact: true });
  await expect(removed.getByRole('listitem')).toHaveText([
    'The home folder /home/playroom (20Gi) and everything in it',
    'Its persistent storage, which cannot be recovered',
  ]);
  await expect(deleteButton).toBeDisabled();
  await dialog.getByRole('textbox', { name: 'Confirm name' }).fill('wrong-name');
  await expect(deleteButton).toBeDisabled();
  await dialog.getByRole('textbox', { name: 'Confirm name' }).fill('api-development');
  await expect(deleteButton).toBeEnabled();
  await deleteButton.click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL('/rooms');
  await page.getByRole('button', { name: /\bRefresh$/ }).click();
  const rooms = page.getByRole('region', { name: 'Playrooms', exact: true });
  await expect(rooms.getByRole('link')).toHaveCount(5);
  await expect(
    rooms.getByRole('link', { name: 'Open playroom api-development', exact: true }),
  ).toHaveCount(0);
});

test('switches playhouse through the chooser', async ({ page }) => {
  await page.getByRole('button', { name: /Playhouse playhouse-platform-dev/ }).click();
  const chooser = page.getByRole('dialog', { name: 'Choose a playhouse', exact: true });
  await chooser.getByRole('radio', { name: /playhouse-platform-shared/ }).click();
  await chooser.getByRole('button', { name: /\bOpen playhouse$/ }).click();
  await expect(chooser).toBeHidden();
  await expect(
    page.getByRole('button', { name: /Playhouse playhouse-platform-shared/ }),
  ).toBeVisible();
  const rooms = page.getByRole('region', { name: 'Playrooms', exact: true });
  await expect(rooms.getByRole('link')).toHaveCount(1);
  await expect(
    rooms.getByRole('link', { name: 'Open playroom shared-tooling', exact: true }),
  ).toBeVisible();
});

test('offers Easy create as the first step in an empty playhouse', async ({ page }) => {
  await page.getByRole('button', { name: /\bCreate playroom$/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Create playroom', exact: true });
  await drawer.getByRole('button', { name: 'Advanced', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();

  await page.getByRole('button', { name: /Playhouse playhouse-platform-dev/ }).click();
  const chooser = page.getByRole('dialog', { name: 'Choose a playhouse', exact: true });
  await chooser.getByRole('radio', { name: /playhouse-platform-infrastructure/ }).click();
  await chooser.getByRole('button', { name: /\bOpen playhouse$/ }).click();
  await expect(chooser).toBeHidden();
  await expect(page.getByRole('heading', { name: 'No playrooms yet', exact: true })).toBeVisible();

  await page.getByRole('button', { name: /\bCreate your first playroom$/ }).click();
  await expect(drawer.getByRole('button', { name: 'Advanced', exact: true })).toBeVisible();
});

test('explains an organisation without playhouses and offers a way out', async ({ page }) => {
  await page.getByRole('button', { name: /Playhouse playhouse-platform-dev/ }).click();
  const chooser = page.getByRole('dialog', { name: 'Choose a playhouse', exact: true });
  await chooser.getByRole('option', { name: /New team \(empty\)/ }).click();
  await expect(page).toHaveURL(/\/playhouse$/);
  await chooser.getByRole('button', { name: 'Close chooser', exact: true }).click();
  await expect(chooser).toBeHidden();

  await expect(
    page.getByRole('heading', { name: 'No playhouses in new-team', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /\bCreate a playhouse$/ })).toBeVisible();
  await page.getByRole('button', { name: /\bSwitch organisation$/ }).click();
  await expect(chooser).toBeVisible();
  await expect(chooser.getByRole('listbox', { name: 'Organisations' })).toBeFocused();
  await chooser.getByRole('button', { name: 'Close chooser', exact: true }).click();
  await expect(chooser).toBeHidden();
  await page.getByRole('button', { name: /\bSwitch context$/ }).click();
  await expect(chooser).toBeVisible();
  await expect(chooser.locator('#chooser-context')).toBeFocused();
});

test('links the missing-playhouse hint to the switchers', async ({ page }) => {
  await page.goto('/playhouse');
  const hint = page.locator('.select-footer-hint');
  await expect(hint).toContainText(
    'Don’t see your playhouse? It may be in another organisation or context.',
  );
  await expect(page.getByText('context list')).toHaveCount(0);
  const chooser = page.getByRole('dialog', { name: 'Choose a playhouse', exact: true });

  await hint.getByRole('button', { name: 'Switch organisation', exact: true }).click();
  await expect(chooser.getByRole('listbox', { name: 'Organisations' })).toBeFocused();
  await chooser.getByRole('button', { name: 'Close chooser', exact: true }).click();
  await expect(chooser).toBeHidden();

  await hint.getByRole('button', { name: 'Switch context', exact: true }).click();
  await expect(chooser.locator('#chooser-context')).toBeFocused();
});

test('closes the chooser with Escape and returns focus to the button that opened it', async ({
  page,
}) => {
  const chooser = page.getByRole('dialog', { name: 'Choose a playhouse', exact: true });

  const sidebarOpener = page.getByRole('button', { name: /Playhouse playhouse-platform-dev/ });
  await sidebarOpener.click();
  await expect(chooser).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(chooser).toBeHidden();
  await expect(sidebarOpener).toBeFocused();

  await page.goto('/playhouse');
  const hint = page.locator('.select-footer-hint');
  for (const name of ['Switch organisation', 'Switch context']) {
    const opener = hint.getByRole('button', { name, exact: true });
    await opener.click();
    await expect(chooser).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(chooser).toBeHidden();
    await expect(opener).toBeFocused();
  }
});

test('remembers the Appearance theme after a reload', async ({ page }) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const appearance = page.getByRole('region', { name: 'Appearance', exact: true });
  await appearance.getByRole('radio', { name: 'Light', exact: true }).check();
  await page.reload();
  await expect(appearance.getByRole('radio', { name: 'Light', exact: true })).toBeChecked();
  await appearance.getByRole('radio', { name: 'Dark', exact: true }).check();
  await page.reload();
  await expect(appearance.getByRole('radio', { name: 'Dark', exact: true })).toBeChecked();
});

test('remembers keeping the app running in the menu bar after a reload', async ({ page }) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const menuBar = page.getByRole('region', { name: 'Menu bar', exact: true });
  const keepRunning = menuBar.getByRole('switch', { name: 'Keep running in the menu bar' });
  await expect(keepRunning).not.toBeChecked();
  await keepRunning.check();
  await page.reload();
  await expect(keepRunning).toBeChecked();
});

test('offers a session fix on the room error panel', async ({ page }) => {
  await page.goto('/rooms?failure=session');
  const failure = page.locator('.read-failure');
  await expect(failure).toContainText('session not active');
  await failure
    .getByRole('button', { name: 'Sign in to the playhouse again', exact: true })
    .click();
  await expect(failure).toBeHidden();
  await expect(
    page.getByRole('link', { name: 'Open playroom api-development', exact: true }),
  ).toBeVisible();
});

test('confirms the NodePort allowlist command and offers another connection', async ({ page }) => {
  await openRoom(page, 'api-development');
  await page.getByRole('button', { name: 'More ways to connect', exact: true }).click();
  await page.getByRole('menuitem', { name: /Connect with other options/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Connect to api-development', exact: true });
  await dialog.locator('#connect-via').click();
  await page.getByRole('option', { name: 'NodePort', exact: true }).click();
  await dialog
    .getByRole('button', { name: 'Add my current IP to the allowlist', exact: true })
    .click();
  await expect(dialog).toContainText('--allow-current-ip');
  await dialog.getByRole('button', { name: 'Confirm adding my IP', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Connect again', exact: true })).toBeEnabled();
  await expect(dialog).toContainText('Your IP was added.');
});

test('returns a failed create to Safety with its draft', async ({ page }) => {
  await page.goto('/rooms?failure=privileged');
  await page.getByRole('button', { name: /\bCreate playroom$/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Create playroom', exact: true });
  await drawer.getByRole('textbox', { name: 'Name', exact: true }).fill('fix-options-demo');
  await drawer.getByRole('button', { name: /\bCreate playroom$/, exact: false }).click();
  await page.getByRole('button', { name: 'Go to Safety', exact: true }).click();
  await expect(drawer).toBeVisible();
  await expect(drawer.locator('#create-privileged')).toBeVisible();
  await expect(drawer.locator('#create-privileged')).not.toBeChecked();
});

test('offers an update after a recognised room failure', async ({ page }) => {
  await page.goto('/rooms?failure=outdated');
  await openRoom(page, 'review-payments');
  await startFromMenu(page, 'review-payments');
  await page.getByRole('button', { name: 'Update playroom', exact: true }).click();
  await expect(
    page.locator('.toast-detail').filter({ hasText: 'Updated "review-payments"' }),
  ).toBeVisible();
});

test('checks taken names and applies a cleaned name while typing', async ({ page }) => {
  await page.getByRole('button', { name: /\bCreate playroom$/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Create playroom', exact: true });
  const name = drawer.getByRole('textbox', { name: 'Name', exact: true });
  await name.fill('api-development');
  await expect(drawer.getByText('Already used in this playhouse', { exact: true })).toBeVisible();
  await expect(drawer.getByRole('button', { name: /\bCreate playroom$/ })).toBeDisabled();
  await name.fill('My_API Room!');
  await drawer.getByRole('button', { name: 'Use my-api-room', exact: true }).click();
  await expect(name).toHaveValue('my-api-room');
  await expect(drawer.getByRole('button', { name: /\bCreate playroom$/ })).toBeEnabled();
});

for (const entry of ['card', 'details'] as const) {
  test(`creates a similar playroom from ${entry} with reported settings`, async ({ page }) => {
    if (entry === 'details') await openRoom(page, 'api-development');
    await page.getByLabel('More actions for playroom api-development', { exact: true }).click();
    await page.getByRole('menuitem', { name: 'Create similar', exact: true }).click();
    const drawer = page.getByRole('dialog', { name: 'Create playroom', exact: true });
    await expect(
      drawer.getByRole('navigation', { name: 'Create playroom settings' }),
    ).toBeVisible();
    // A copy has no name of its own, so the drawer suggests a random one.
    await expect(drawer.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue(
      /^[a-z]+-[a-z]+$/,
    );
    await expect(drawer.getByText(/Not copied:/)).toBeVisible();
    await expect(drawer.getByRole('radio', { name: /^opencode/, checked: true })).toBeVisible();
    await drawer.getByRole('textbox', { name: 'Name', exact: true }).fill(`similar-${entry}`);
    await drawer.getByRole('button', { name: /\bNext: / }).click();
    await expect(
      drawer.getByRole('slider', { name: 'CPU guaranteed', exact: true }),
    ).toHaveAttribute('aria-valuetext', '0.5 CPU');
    await expect(drawer.getByRole('slider', { name: 'Disk', exact: true })).toHaveAttribute(
      'aria-valuetext',
      '20 GiB',
    );
    await drawer.getByRole('button', { name: /\bNext: / }).click();
    // Ports are chips; each one has its own Remove button.
    await expect(
      drawer.getByRole('button', { name: 'Remove port 3000', exact: true }),
    ).toBeVisible();
    await expect(
      drawer.getByRole('button', { name: 'Remove port 8080:80', exact: true }),
    ).toBeVisible();
    await drawer.getByRole('button', { name: /\bNext: / }).click();
    await drawer.getByRole('button', { name: /\bNext: / }).click();
    await drawer.getByRole('button', { name: /\bCreate playroom$/ }).click();
    await expect(drawer).toBeHidden();
    if (entry === 'details') await page.getByRole('button', { name: /\bPlayrooms$/ }).click();
    const room = page.getByRole('link', { name: `Open playroom similar-${entry}`, exact: true });
    await expect(room).toBeVisible();
    await expect(room).toContainText('opencode');
  });
}

test('pins a room from its card and unpins it from details', async ({ page }) => {
  const rooms = page.getByRole('region', { name: 'Playrooms', exact: true });
  await page.getByRole('button', { name: 'Pin playroom integration-tests', exact: true }).click();
  await expect(rooms.getByRole('link').first()).toHaveAttribute(
    'aria-label',
    'Open playroom integration-tests',
  );
  await chooseSort(page, 'Status');
  await expect(rooms.getByRole('link').first()).toHaveAttribute(
    'aria-label',
    'Open playroom integration-tests',
  );
  await page.reload();
  await expect(rooms.getByRole('link').first()).toHaveAttribute(
    'aria-label',
    'Open playroom integration-tests',
  );
  await openRoom(page, 'integration-tests');
  await page.getByRole('button', { name: 'Unpin playroom integration-tests', exact: true }).click();
  await page.getByRole('button', { name: /\bPlayrooms$/ }).click();
  await expect(
    page.getByRole('button', { name: 'Pin playroom integration-tests', exact: true }),
  ).toBeVisible();
  await expect(rooms.getByRole('link').first()).toHaveAttribute(
    'aria-label',
    'Open playroom api-development',
  );
});

test('runs the health check from Settings and copies the results', async ({ page }) => {
  await page.goto('/settings/tools');
  await page.getByRole('link', { name: 'Run health check', exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/tools\/health$/);
  await expect(page.getByRole('heading', { name: 'Health check', exact: true })).toBeVisible();
  const editor = page.getByRole('region', { name: 'Editor', exact: true });
  await expect(editor).toContainText('Remote - SSH extension is not');
  await expect(editor).toContainText('code --install-extension ms-vscode-remote.remote-ssh');
  await expect(page.getByRole('region', { name: 'Tailscale', exact: true })).toContainText(
    'logged in',
  );
  await expect(page.getByRole('status').filter({ hasText: 'need' })).toHaveText(
    '1 check needs attention.',
  );
  await page.getByRole('button', { name: /Run again$/ }).click();
  await expect(editor).toBeVisible();
  await page.getByRole('button', { name: /Copy results$/ }).click();
  await expect(
    page.locator('.toast-detail').filter({ hasText: 'Copied the health check results' }),
  ).toBeVisible();
});

test('offers the health check after a failed open in the editor', async ({ page }) => {
  await openRoom(page, 'api-development');
  await page.getByRole('button', { name: /Open in editor$/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Connect to api-development', exact: true });
  await dialog.getByRole('button', { name: /Open$/ }).click();
  await page.getByRole('button', { name: 'Run health check', exact: true }).first().click();
  await expect(page).toHaveURL(/\/settings\/tools\/health$/);
  await expect(page.getByRole('region', { name: 'SSH public key', exact: true })).toContainText(
    'id_ed25519.pub',
  );
});

test('splits pasted git repositories, offers HTTPS, and lists used repositories', async ({
  page,
}) => {
  await page.getByRole('button', { name: /\bCreate playroom$/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Create playroom', exact: true });
  await drawer.getByRole('button', { name: 'Advanced', exact: true }).click();
  // Advanced replaces the Easy fields on the next render; typing before that lands in a field about to be removed.
  await expect(drawer.getByRole('navigation', { name: 'Create playroom settings' })).toBeVisible();
  await drawer.getByRole('textbox', { name: 'Name', exact: true }).fill('git-paste-room');
  await drawer.getByRole('combobox', { name: 'Add a repository' }).evaluate((input) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData(
      'text/plain',
      'https://gitlab.example.com/team/api.git@main\ngit@github.com:team/web.git\n',
    );
    input.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
    );
  });
  await drawer.getByRole('button', { name: 'Show command', exact: true }).click();
  const command = drawer.locator('app-command-preview');
  await expect(command).toContainText('https://gitlab.example.com/team/api.git@main');
  await expect(drawer.getByText(/acloud skips SSH remotes/)).toBeVisible();
  await expect(drawer.getByText(/forward GITLAB_TOKEN under Environment variables/)).toBeVisible();
  await drawer.getByRole('button', { name: 'Use HTTPS instead' }).click();
  await expect(drawer.getByText(/acloud skips SSH remotes/)).toBeHidden();
  await expect(command).toContainText('https://github.com/team/web.git');
  await drawer.getByRole('button', { name: 'Remove team/web' }).click();
  await drawer.getByRole('button', { name: /\bCreate playroom$/ }).click();
  await expect(drawer).toBeHidden();
  await expect(
    page.getByRole('link', { name: 'Open playroom git-paste-room', exact: true }),
  ).toContainText('Ready');

  await page.getByRole('button', { name: /\bCreate playroom$/ }).click();
  await drawer.getByRole('textbox', { name: 'Name', exact: true }).fill('git-suggest-room');
  await drawer.getByRole('combobox', { name: 'Add a repository' }).click();
  const recent = drawer.getByRole('group', { name: 'Recent', exact: true });
  await expect(recent.getByRole('option').first()).toHaveText('team/api');
});

test('reads the list again by itself and says when it was last read', async ({ page }) => {
  await page.clock.install();
  await page.goto('/rooms');
  const header = page.locator('.status-bar');
  const updated = header.getByText(/^Updated /);
  await expect(updated).toHaveText('Updated just now');
  await page.clock.runFor(7_000);
  await expect(updated).toHaveText(/^Updated [5-8]s ago$/);
  // integration-tests is still creating, so the list reads itself within ten seconds.
  await page.clock.runFor(4_000);
  await expect(updated).toHaveText('Updated just now');
  await page.clock.runFor(7_000);
  await expect(updated).toHaveText(/^Updated [5-8]s ago$/);
  await header.getByRole('button', { name: /Refresh$/ }).click();
  await expect(updated).toHaveText('Updated just now');
});

test('runs bulk actions only on selected owned playrooms with one delete confirmation', async ({
  page,
}) => {
  await startSelecting(page);
  // A colleague's rooms cannot be selected, so they have no checkbox.
  await expect(
    page.getByRole('checkbox', { name: 'Select playroom review-payments', exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole('checkbox', { name: 'Select playroom api-development', exact: true })
    .check();
  await page
    .getByRole('checkbox', { name: 'Select playroom frontend-redesign', exact: true })
    .check();
  const actions = page.getByRole('group', { name: 'Selection actions' });
  await expect(actions).toContainText('2 selected');
  await actions.getByRole('button', { name: 'Update outdated', exact: true }).click();
  const progress = page.getByRole('list', { name: 'Progress per playroom' });
  await expect(progress).toContainText('frontend-redesign: succeeded');
  await actions.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(progress).toContainText('api-development: succeeded');
  await expect(progress).toContainText('frontend-redesign: succeeded');
  await actions.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Commands finished: 2 succeeded' }),
  ).toBeVisible();
  await actions.getByRole('button', { name: 'Delete selected', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeVisible();
  await expect(dialog).toContainText('api-development');
  await expect(dialog).toContainText('frontend-redesign');
  await expect(dialog.getByRole('button', { name: /Delete selected playrooms$/ })).toBeDisabled();
  await dialog.getByLabel('Type delete to confirm', { exact: true }).fill('delete');
  await dialog.getByRole('button', { name: /Delete selected playrooms$/ }).click();
  await expect(
    page.getByRole('checkbox', { name: 'Select playroom api-development', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('checkbox', { name: 'Select playroom frontend-redesign', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('link', { name: 'Open playroom review-payments', exact: true }),
  ).toBeVisible();
});

test('selects cards with Command-click and Shift-click without navigating', async ({ page }) => {
  await page
    .getByRole('link', { name: 'Open playroom api-development', exact: true })
    .locator('.card-name')
    .click({ modifiers: ['Meta'] });
  await expect(
    page.getByRole('checkbox', { name: 'Select playroom api-development', exact: true }),
  ).toBeChecked();
  await page
    .getByRole('group', { name: 'Select playroom frontend-redesign', exact: true })
    .locator('.card-name')
    .click({ modifiers: ['Shift'] });
  await expect(
    page.getByRole('checkbox', { name: 'Select playroom frontend-redesign', exact: true }),
  ).toBeChecked();
  await expect(
    page.getByRole('checkbox', { name: 'Select playroom failed-image-build', exact: true }),
  ).toBeChecked();
  await expect(page).toHaveURL(/\/rooms$/);
});

test('deep links open room details and confirmation surfaces within the current scope', async ({
  page,
}) => {
  const sendLink = async (url: string) => {
    await expect
      .poll(() =>
        page.evaluate(
          (detail) =>
            window.dispatchEvent(new CustomEvent('dummy:deep-link', { detail, cancelable: true })),
          url,
        ),
      )
      .toBe(false);
  };
  const playhouse = 'playhouse-platform-dev';
  await sendLink(`acloud-playrooms://rooms/${playhouse}/api-development`);
  await expect(page).toHaveURL('/rooms/api-development');
  await expect(page.getByRole('heading', { level: 1, name: 'api-development.' })).toBeVisible();
  await page.getByLabel('More actions for playroom api-development', { exact: true }).click();
  await page.getByRole('menuitem', { name: 'Copy link', exact: true }).click();
  await expect(
    page.locator('.toast-detail').filter({ hasText: 'Copied the link to api-development' }),
  ).toBeVisible();
  await sendLink(`acloud-playrooms://connect/${playhouse}/api-development`);
  const connect = page.getByRole('dialog', { name: 'Connect to api-development', exact: true });
  await expect(connect).toBeVisible();
  await expect(connect.getByRole('button', { name: /\bConnect$/, exact: false })).toBeVisible();
  await connect.getByRole('button', { name: /\bCancel$/ }).click();
  await expect(connect).toBeHidden();
  await sendLink(`acloud-playrooms://create?playhouse=${playhouse}`);
  const create = page.getByRole('dialog', { name: 'Create playroom', exact: true });
  await expect(create).toBeVisible();
  await page.getByRole('button', { name: 'Close create playroom', exact: true }).click();
  await expect(create).toBeHidden();
  await sendLink(`acloud-playrooms://create?playhouse=${playhouse}`);
  await expect(create).toBeVisible();
  await page.getByRole('button', { name: 'Close create playroom', exact: true }).click();
  await sendLink('acloud-playrooms://rooms/playhouse-product-dev/api-development');
  await expect(page.getByRole('alert').filter({ hasText: 'Could not open link' })).toContainText(
    'current context and organisation',
  );
  await expect(page).toHaveURL('/rooms');
});

test('searches GitHub next to GitLab in the repo picker and remembers the last source', async ({
  page,
}) => {
  await page.getByRole('button', { name: /\bCreate playroom$/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Create playroom', exact: true });
  await drawer.getByRole('button', { name: 'Advanced', exact: true }).click();
  await expect(drawer.getByRole('navigation', { name: 'Create playroom settings' })).toBeVisible();
  await drawer.getByRole('textbox', { name: 'Name', exact: true }).fill('github-picker-room');
  const search = drawer.getByRole('combobox', { name: 'Add a repository' });
  const gitHub = drawer.getByRole('tab', { name: 'GitHub' });
  await search.focus();
  const gitLab = drawer.getByRole('tab', { name: 'GitLab' });
  await expect(gitLab).toBeVisible();
  await search.press('Tab');
  await expect(gitLab).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(gitHub).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(gitHub).toHaveAttribute('aria-selected', 'true');
  await search.fill('terraform');
  const results = drawer.getByRole('listbox', { name: 'Repositories' });
  await expect(
    results.getByRole('option', { name: /avisi-cloud\/terraform-provider-acloud/ }),
  ).toBeVisible();
  await search.press('ArrowDown');
  await search.press('Enter');
  await expect(results).toBeHidden();
  await expect(
    drawer.getByRole('button', { name: 'Remove avisi-cloud/terraform-provider-acloud' }),
  ).toBeVisible();

  await drawer.getByRole('button', { name: /\bNext: / }).click();
  await drawer.getByRole('button', { name: /\bBack$/ }).click();
  await search.click();
  await expect(gitHub).toHaveAttribute('aria-selected', 'true');
});

test('names the Advanced tabs without numbers and keeps the home folder under Size and files', async ({
  page,
}) => {
  await page.getByRole('button', { name: /\bCreate playroom$/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Create playroom', exact: true });
  await drawer.getByRole('button', { name: 'Advanced', exact: true }).click();
  const tabs = drawer.getByRole('navigation', { name: 'Create playroom settings' });
  await expect(tabs.getByRole('button')).toHaveText([
    /^Inside$/,
    /^Size and files$/,
    /^Access$/,
    /^Safety$/,
    /^Review$/,
  ]);

  await tabs.getByRole('button', { name: 'Size and files' }).click();
  const home = drawer.getByRole('switch', { name: 'Disposable home folder', exact: true });
  await expect(home).toBeVisible();
  await expect(tabs.getByRole('button', { name: /\(changed from your defaults\)/ })).toHaveCount(0);
  await home.click();
  await expect(
    tabs.getByRole('button', { name: /Size and files.*\(changed from your defaults\)/ }),
  ).toBeVisible();
  await expect(tabs.getByRole('button', { name: /Safety.*\(changed/ })).toHaveCount(0);

  await tabs.getByRole('button', { name: 'Safety' }).click();
  await expect(drawer.getByRole('switch', { name: 'Disposable home folder' })).toHaveCount(0);
  await expect(drawer.getByText('When creating', { exact: true })).toHaveCount(0);
});

test('chooses how long to wait in one select under When creating in Review', async ({ page }) => {
  await page.getByRole('button', { name: /\bCreate playroom$/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Create playroom', exact: true });
  await drawer.getByRole('button', { name: 'Advanced', exact: true }).click();
  await drawer
    .getByRole('navigation', { name: 'Create playroom settings' })
    .getByRole('button', { name: 'Review' })
    .click();
  await expect(drawer.getByText('When creating', { exact: true })).toBeVisible();
  await expect(drawer.getByRole('switch', { name: "Don't wait" })).toHaveCount(0);

  const wait = drawer.getByRole('combobox', { name: "Wait until it's ready", exact: true });
  await expect(wait).toHaveText('Up to 10 min');
  await drawer.getByRole('button', { name: 'Show command', exact: true }).click();
  const command = drawer.locator('app-command-preview');
  await wait.click();
  await expect(page.getByRole('listbox').getByRole('option')).toHaveText([
    "Don't wait",
    'Up to 5 min',
    'Up to 10 min',
    'Up to 20 min',
    'Up to 30 min',
  ]);
  await page.getByRole('option', { name: 'Up to 30 min', exact: true }).click();
  await expect(command).toContainText('--wait-timeout 30m');
  await wait.click();
  await page.getByRole('option', { name: "Don't wait", exact: true }).click();
  await expect(command).toContainText('--no-wait');
});
