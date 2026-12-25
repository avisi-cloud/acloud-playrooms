import { expect, test, type Locator, type Page } from '@playwright/test';

async function openStep(drawer: Locator, step: RegExp) {
  await drawer
    .getByRole('navigation', { name: 'Create playroom settings' })
    .getByRole('button', { name: step })
    .click();
}

async function openCreateSafety(page: Page, name: string) {
  await page.getByRole('button', { name: /\bCreate playroom$/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Create playroom', exact: true });
  await drawer.getByRole('button', { name: 'Advanced', exact: true }).click();
  await drawer.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
  await drawer
    .getByRole('navigation', { name: 'Create playroom settings' })
    .getByRole('button', { name: /Safety/ })
    .click();
  return drawer;
}

test('saves the idle stop default, uses it for create and sends a custom override', async ({
  page,
}) => {
  await page.goto('/settings/playrooms');
  const defaults = page.getByRole('region', { name: 'Defaults', exact: true });
  const defaultIdleStop = defaults.getByRole('combobox', { name: 'Idle stop', exact: true });
  await expect(defaultIdleStop).toHaveText('1 hour');
  await defaultIdleStop.click();
  await page.getByRole('option', { name: '4 hours', exact: true }).click();
  await defaults.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Defaults saved', { exact: true })).toBeVisible();

  await page
    .getByRole('navigation', { name: 'Workspace', exact: true })
    .getByRole('link', { name: /Playrooms/ })
    .click();
  const drawer = await openCreateSafety(page, 'custom-idle-room');
  const idleStop = drawer.getByRole('combobox', { name: 'Idle stop', exact: true });
  await expect(idleStop).toHaveText('4 hours');
  await drawer.getByRole('button', { name: 'Show command', exact: true }).click();
  const command = drawer.locator('app-command-preview');
  await expect(command).toContainText('dummy-preview');
  await expect(command).not.toContainText('--idle-timeout');

  await idleStop.click();
  await page.getByRole('option', { name: 'Custom', exact: true }).click();
  const custom = drawer.getByRole('textbox', { name: 'Custom idle timeout', exact: true });
  await custom.fill('10m');
  await expect(drawer.getByText('Choose at least 15 minutes, or choose Never.')).toBeVisible();
  const create = drawer.getByRole('button', { name: /\bCreate playroom$/ });
  await expect(create).toBeDisabled();
  await custom.fill('90m');
  await expect(command).toContainText('--idle-timeout 90m');
  await create.click();
  await expect(drawer).toBeHidden();
  await expect(
    page.getByRole('link', { name: 'Open playroom custom-idle-room', exact: true }),
  ).toBeVisible();
});

test('hides idle stop for ephemeral rooms and preserves the Never choice', async ({ page }) => {
  await page.goto('/rooms');
  const drawer = await openCreateSafety(page, 'never-idle-room');
  const idleStop = drawer.getByRole('combobox', { name: 'Idle stop', exact: true });
  await idleStop.click();
  await page.getByRole('option', { name: 'Never', exact: true }).click();
  await drawer.getByRole('button', { name: 'Show command', exact: true }).click();
  const command = drawer.locator('app-command-preview');
  await expect(command).toContainText('--idle-timeout off');

  // The disposable home folder is about your files, so it sits under Size and files.
  await openStep(drawer, /Size and files/);
  const ephemeral = drawer.getByRole('switch', { name: 'Disposable home folder', exact: true });
  await ephemeral.click();
  await openStep(drawer, /Safety/);
  await expect(idleStop).toHaveCount(0);
  await expect(drawer.getByText(/An ephemeral playroom never stops by itself/)).toBeVisible();
  await expect(command).not.toContainText('--idle-timeout');
  await openStep(drawer, /Size and files/);
  await ephemeral.click();
  await openStep(drawer, /Safety/);
  await expect(idleStop).toHaveText('Never');

  await drawer.getByRole('button', { name: /\bCreate playroom$/ }).click();
  await expect(drawer).toBeHidden();
  await expect(
    page.getByRole('link', { name: 'Open playroom never-idle-room', exact: true }),
  ).toBeVisible();
});

test('disables the idle stop setting on older acloud versions', async ({ page }) => {
  await page.goto('/settings/playrooms?compatibility=before-042');
  const defaults = page.getByRole('region', { name: 'Defaults', exact: true });
  await expect(defaults.getByRole('combobox', { name: 'Idle stop', exact: true })).toBeDisabled();
  await expect(defaults.getByText(/0\.42\.0-beta\.3/)).toBeVisible();
});

test('explains that idle stop needs a playhouse update and opens it from the create drawer', async ({
  page,
}) => {
  await page.goto('/rooms');
  await page.locator('#main-content').focus();
  await page.keyboard.press('Meta+k');
  const palette = page.getByRole('dialog', { name: 'Command palette', exact: true });
  const search = palette.getByRole('combobox', {
    name: 'Search playrooms, playhouses and actions',
  });
  await search.fill('Switch playhouse: playhouse-platform-shared');
  // The playhouses are read after the palette opens; Enter on an empty list does nothing.
  await expect(
    palette.getByRole('option', {
      name: /Switch playhouse: playhouse-platform-shared/,
      selected: true,
    }),
  ).toBeVisible();
  await search.press('Enter');
  await expect(palette).toBeHidden();
  const drawer = await openCreateSafety(page, 'old-layout-room');
  await expect(drawer.getByRole('combobox', { name: 'Idle stop', exact: true })).toBeVisible();
  await expect(drawer.getByText('Idle stop works after the playhouse is updated.')).toBeVisible();

  await drawer.getByRole('link', { name: 'Update playhouse playhouse-platform-shared' }).click();
  await expect(page.getByRole('dialog', { name: 'Edit playhouse', exact: true })).toBeVisible();
  await expect(page).toHaveURL('/playhouse');
});

test('shows no layout hint for a playhouse that stops idle playrooms', async ({ page }) => {
  await page.goto('/rooms');
  const drawer = await openCreateSafety(page, 'current-layout-room');
  await expect(drawer.getByRole('combobox', { name: 'Idle stop', exact: true })).toBeVisible();
  await expect(drawer.getByText('Idle stop works after the playhouse is updated.')).toHaveCount(0);
});
