import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { chooseLayout, openViewMenu } from './overview';

async function expectNoAxeViolations(page: Page) {
  // Axe must not measure colours mid-animation (a fading drawer blends them).
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
      .every((animation) => animation.playState !== 'running'),
  );
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(
    results.violations.map((violation) => ({
      rule: violation.id,
      targets: violation.nodes.map((node) => node.target.join(' ')),
      summary: violation.nodes.map((node) => node.any[0]?.message ?? node.failureSummary),
    })),
  ).toEqual([]);
}

async function expectFocusInside(overlay: Locator) {
  await expect
    .poll(() => overlay.evaluate((element) => element.contains(document.activeElement)))
    .toBe(true);
}

for (const theme of ['light', 'dark']) {
  test.describe(`${theme} accessibility`, () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript((lastTheme) => {
        localStorage.setItem('acloud-playroom-gui-dummy-cache', JSON.stringify({ lastTheme }));
      }, theme);
    });

    for (const route of [
      '/rooms',
      '/rooms/api-development',
      '/playhouse',
      '/settings/general',
      '/settings/notifications',
      '/settings/playrooms',
      '/settings/tools',
      '/settings/tools/health',
      '/settings/acloud',
      '/settings/about',
      '/setup',
    ]) {
      test(`checks ${route} with axe`, async ({ page }) => {
        await page.goto(route);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.getByRole('main')).toHaveAttribute('aria-busy', 'false');
        await expectNoAxeViolations(page);
      });
    }

    test('checks the list view with Yours and Colleagues', async ({ page }) => {
      await page.goto('/rooms');
      await chooseLayout(page, 'List');
      await expect(page.getByRole('table', { name: 'Yours', exact: true })).toBeVisible();
      await expect(page.getByRole('list', { name: 'Colleagues’ playrooms' })).toBeVisible();
      await expectNoAxeViolations(page);
    });

    test('checks the icon strip and the list at 900px', async ({ page }) => {
      await page.setViewportSize({ width: 900, height: 650 });
      await page.goto('/rooms');
      await chooseLayout(page, 'List');
      await expect(page.getByRole('table', { name: 'Yours', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: /Choose playhouse:/ })).toBeVisible();
      await expectNoAxeViolations(page);
    });

    test('checks the View menu', async ({ page }) => {
      await page.goto('/rooms');
      await openViewMenu(page);
      await expectNoAxeViolations(page);
    });

    test('checks the empty state of a filter that matches nothing', async ({ page }) => {
      await page.goto('/rooms');
      await page.getByRole('textbox', { name: 'Search playrooms' }).fill('no-such-playroom');
      await expect(page.getByRole('heading', { name: 'No playrooms match' })).toBeVisible();
      await expectNoAxeViolations(page);
    });

    test('checks the details of a failed room', async ({ page }) => {
      await page.goto('/rooms/failed-image-build');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByRole('main')).toHaveAttribute('aria-busy', 'false');
      await expectNoAxeViolations(page);
    });

    test('checks room details with the folded rows shown', async ({ page }) => {
      await page.goto('/rooms/failed-image-build');
      await expect(page.getByRole('main')).toHaveAttribute('aria-busy', 'false');
      const toggle = page.locator('button[aria-controls="room-detail-list"]');
      await expect(toggle).toHaveText(/^Show \d+ more details?$/);
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await expectNoAxeViolations(page);
    });

    test('checks the playhouse details', async ({ page }) => {
      await page.goto('/playhouse/demo-playhouse-platform-dev');
      await expect(page.getByRole('heading', { name: 'playhouse-platform-dev.' })).toBeVisible();
      await expect(page.getByRole('main')).toHaveAttribute('aria-busy', 'false');
      await expectNoAxeViolations(page);
    });

    test('checks the delete confirmation of a playroom', async ({ page }) => {
      await page.goto('/rooms/api-development');
      await page
        .getByRole('button', { name: 'More actions for playroom api-development', exact: true })
        .click();
      await page.getByRole('menuitem', { name: 'Delete playroom', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Delete api-development', exact: true });
      await expect(dialog).toBeVisible();
      await expectFocusInside(dialog);
      await expectNoAxeViolations(page);
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
    });

    test('returns focus from a dialog opened from a menu item to the menu button', async ({
      page,
    }) => {
      await page.goto('/rooms/api-development');
      const trigger = page.getByRole('button', {
        name: 'More actions for playroom api-development',
        exact: true,
      });
      await trigger.click();
      await page.getByRole('menuitem', { name: 'Delete playroom', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Delete api-development', exact: true });
      await expect(dialog).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(trigger).toBeFocused();
    });

    test('returns focus from the delete confirmation to its opener', async ({ page }) => {
      await page.goto('/playhouse');
      const opener = page.getByRole('button', {
        name: 'More actions for playhouse playhouse-platform-shared',
      });
      await opener.click();
      await page.getByRole('menuitem', { name: 'Delete playhouse', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Delete playhouse-platform-shared' });
      await expect(dialog).toBeVisible();
      await expectFocusInside(dialog);
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(opener).toBeFocused();
    });

    test('checks the connect dialog and returns focus to its opener', async ({ page }) => {
      await page.goto('/rooms/api-development');
      const opener = page.getByRole('button', { name: 'More ways to connect', exact: true });
      await opener.click();
      await page.getByRole('menuitem', { name: /Connect with other options/ }).click();
      const dialog = page.getByRole('dialog', { name: 'Connect to api-development', exact: true });
      await expect(dialog).toBeVisible();
      await expectFocusInside(dialog);
      await expectNoAxeViolations(page);
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(opener).toBeFocused();
    });

    test('checks the command palette and returns focus to the page', async ({ page }) => {
      await page.goto('/rooms');
      const opener = page.getByRole('button', { name: /Create playroom$/ });
      await expect(opener).toBeEnabled();
      await opener.focus();
      await page.keyboard.press('Meta+k');
      const palette = page.getByRole('dialog', { name: 'Command palette', exact: true });
      await expect(palette).toBeVisible();
      await expectFocusInside(palette);
      await expectNoAxeViolations(page);
      await page.keyboard.press('Escape');
      await expect(palette).toBeHidden();
      await expect(opener).toBeFocused();
    });

    test('checks the activity console and returns focus to its opener', async ({ page }) => {
      await page.goto('/rooms');
      // The first route waits for acloud's default playhouse; its heading takes focus once it renders.
      await expect(page.locator('[apppageheading]').first()).toBeFocused();
      const opener = page.getByRole('button', { name: /^Activity:/ });
      await opener.click();
      const console = page.getByRole('region', { name: 'Activity log' });
      await expect(console).toBeVisible();
      await expectFocusInside(console);
      await expectNoAxeViolations(page);
      await page.keyboard.press('Escape');
      await expect(console).toBeHidden();
      await expect(opener).toBeFocused();
    });

    test('checks the update drawer and returns focus to its opener', async ({ page }) => {
      await page.goto('/settings/about?updates=available');
      const opener = page.getByRole('button', { name: 'Update 0.30.0 available', exact: true });
      await opener.click();
      const drawer = page.getByRole('dialog', { name: 'Available updates', exact: true });
      await expect(drawer).toBeVisible();
      await expectFocusInside(drawer);
      await expectNoAxeViolations(page);
      await page.keyboard.press('Escape');
      await expect(drawer).toBeHidden();
      await expect(opener).toBeFocused();
    });

    test('checks the idle stop warning', async ({ page }) => {
      await page.goto('/rooms?idle=warning');
      await expect(page.getByRole('status', { name: /Playroom notice/ })).toBeVisible();
      await expectNoAxeViolations(page);
    });

    test('checks the create form and its stable image name', async ({ page }) => {
      await page.goto('/rooms');
      await page.getByRole('button', { name: /Create playroom$/ }).click();
      const dialog = page.getByRole('dialog', { name: 'Create playroom', exact: true });
      await expect(dialog).toBeVisible();
      await expect(
        dialog.getByRole('radiogroup', { name: 'Coding tool', exact: true }),
      ).toBeVisible();
      await expectNoAxeViolations(page);
    });

    test('checks the create form with a tooltip, the command and the more actions menu open', async ({
      page,
    }) => {
      await page.goto('/rooms');
      await page.getByRole('button', { name: /Create playroom$/ }).click();
      const drawer = page.getByRole('dialog', { name: 'Create playroom', exact: true });
      await drawer.getByRole('button', { name: 'Advanced', exact: true }).click();
      await drawer
        .getByRole('button', { name: 'About Environment variables', exact: true })
        .focus();
      await expect(page.getByRole('tooltip')).toBeVisible();
      await drawer.getByRole('button', { name: 'Show command', exact: true }).click();
      await expectNoAxeViolations(page);
      await drawer.getByRole('button', { name: 'More actions', exact: true }).click();
      await expect(page.getByRole('menuitem', { name: 'Save as template…' })).toBeVisible();
      await expectNoAxeViolations(page);
    });

    test('checks the inline repository search and keeps the drawer open after Escape', async ({
      page,
    }) => {
      await page.goto('/rooms');
      await page.getByRole('button', { name: /Create playroom$/ }).click();
      const drawer = page.getByRole('dialog', { name: 'Create playroom', exact: true });
      await drawer.getByRole('button', { name: 'Advanced', exact: true }).click();
      await expect(
        drawer.getByRole('navigation', { name: 'Create playroom settings' }),
      ).toBeVisible();
      await drawer.getByRole('textbox', { name: 'Name', exact: true }).fill('picker-room');
      const search = drawer.getByRole('combobox', { name: 'Add a repository' });
      await search.fill('console');
      const results = drawer.getByRole('listbox', { name: 'Repositories' });
      await expect(results.getByRole('option', { name: /platform\/console/ })).toBeVisible();
      await search.press('ArrowDown');
      await expect(search).toHaveAttribute('aria-activedescendant', /option/);
      await expectNoAxeViolations(page);
      await search.press('Escape');
      await expect(results).toBeHidden();
      await expect(search).toBeFocused();
      await expect(drawer).toBeVisible();
      await search.press('ArrowDown');
      await expect(results).toBeVisible();
      await search.press('Enter');
      await expect(drawer.getByRole('button', { name: 'Remove platform/console' })).toBeVisible();
    });

    test('names card actions and announces a reported status change', async ({ page }) => {
      await page.goto('/rooms');
      const card = page.getByRole('link', { name: 'Open playroom api-development', exact: true });
      await expect(
        card.getByRole('button', { name: 'Connect to playroom api-development', exact: true }),
      ).toBeVisible();
      await card
        .getByRole('button', { name: 'Stop playroom api-development', exact: true })
        .click();
      await expect(page.locator('[aria-live="polite"][aria-atomic="true"]')).toHaveText(
        'api-development is stopped',
      );
    });

    test('focuses the destination heading and exposes tooltips on focus', async ({ page }) => {
      await page.goto('/rooms');
      await page
        .getByRole('link', { name: 'Open playroom api-development', exact: true })
        .locator('.card-name')
        .click();
      await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
      await page.goto('/rooms');
      const refresh = page.getByRole('button', { name: 'Refresh', exact: true });
      await expect(refresh).toBeEnabled();
      await refresh.focus();
      await expect(page.getByRole('tooltip')).toHaveText('Refresh (⌘R)');
    });
  });
}
