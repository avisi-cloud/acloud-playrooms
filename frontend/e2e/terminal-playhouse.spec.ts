import { expect, test } from '@playwright/test';

// The dummy keeps the default playhouse of acloud in this local storage key.
const terminalPlayhouseKey = 'acloud-playroom-gui-dummy-terminal-playhouse';
const readTerminalPlayhouse = (page: import('@playwright/test').Page) =>
  page.evaluate((key) => localStorage.getItem(key), terminalPlayhouseKey);

test('picking a playhouse sets the default playhouse of the terminal', async ({ page }) => {
  await page.goto('/playhouse');
  await page.getByRole('button', { name: 'Use playhouse playhouse-platform-shared' }).click();
  await expect(page).toHaveURL('/rooms');
  await expect.poll(() => readTerminalPlayhouse(page)).toBe('playhouse-platform-shared');
});

test('opens on the playhouse chosen in the terminal', async ({ page }) => {
  await page.goto('/settings/acloud');
  await page.evaluate(
    (key) => localStorage.setItem(key, 'playhouse-platform-shared'),
    terminalPlayhouseKey,
  );
  await page.goto('/rooms');
  await expect(
    page.getByRole('button', { name: /Playhouse playhouse-platform-shared/ }),
  ).toBeVisible();
});

test('leaves the terminal default alone when the setting is off', async ({ page }) => {
  await page.goto('/settings/acloud');
  const setting = page.getByRole('switch', { name: 'Use the same playhouse as the terminal' });
  await expect(setting).toBeChecked();
  await setting.click();
  await expect(setting).not.toBeChecked();

  await page.goto('/playhouse');
  await page.getByRole('button', { name: 'Use playhouse playhouse-platform-shared' }).click();
  await expect(page).toHaveURL('/rooms');
  expect(await readTerminalPlayhouse(page)).toBeNull();
});
