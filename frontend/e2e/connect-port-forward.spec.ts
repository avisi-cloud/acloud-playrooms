import { expect, type Page, test } from '@playwright/test';

async function openRoom(page: Page, name: string) {
  await page
    .getByRole('link', { name: `Open playroom ${name}`, exact: true })
    .locator('.card-name')
    .click();
  await expect(page).toHaveURL(/\/rooms\/.+/);
}

const connectDialog = (page: Page, name: string) =>
  page.getByRole('dialog', { name: `Connect to ${name}`, exact: true });

test.beforeEach(async ({ page }) => {
  await page.goto('/rooms');
  await expect(
    page.getByRole('link', { name: 'Open playroom api-development', exact: true }),
  ).toBeVisible();
});

test('brings a reported port to this Mac and remembers it for the session', async ({ page }) => {
  await openRoom(page, 'frontend-redesign');
  await page.getByRole('button', { name: 'More ways to connect', exact: true }).click();
  await page.getByRole('menuitem', { name: /Connect with other options/ }).click();
  const dialog = connectDialog(page, 'frontend-redesign');

  const ports = dialog.getByRole('group', { name: 'Bring ports to this Mac' });
  await expect(ports.getByText('localhost:3000')).toBeVisible();
  await expect(ports).toContainText('to 3000 inside');
  await expect(ports).toContainText('to 80 inside');
  await expect(dialog).toContainText('Works while this connection stays open.');

  // Every switch starts off, so the command carries no forward yet.
  const switches = ports.getByRole('switch');
  await expect(switches).toHaveCount(2);
  await expect(switches.nth(0)).not.toBeChecked();
  await expect(switches.nth(1)).not.toBeChecked();
  await expect(switches.nth(0)).toHaveAccessibleName('localhost:3000 to 3000 inside');
  await expect(switches.nth(1)).toHaveAccessibleName('localhost:8080 to 80 inside');
  await expect(dialog).not.toContainText('-- -L');

  await switches.nth(0).click();
  await expect(dialog).toContainText('-- -L 3000:localhost:3000');
  await switches.nth(1).click();
  await expect(dialog).toContainText('-- -L 3000:localhost:3000 -L 8080:localhost:80');

  // The dummy backend reports 8080 as busy: a warning, and Connect stays possible.
  await expect(dialog.getByRole('status')).toContainText(
    'Port 8080 is already in use on this Mac.',
  );
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole('button', { name: 'More ways to connect', exact: true }).click();
  await page.getByRole('menuitem', { name: /Connect with other options/ }).click();
  const again = connectDialog(page, 'frontend-redesign')
    .getByRole('group', { name: 'Bring ports to this Mac' })
    .getByRole('switch');
  await expect(again.nth(0)).toBeChecked();
  await expect(again.nth(1)).toBeChecked();
});

test('toggles a port with the keyboard and warns only about a busy port that is on', async ({
  page,
}) => {
  await openRoom(page, 'frontend-redesign');
  await page.getByRole('button', { name: 'More ways to connect', exact: true }).click();
  await page.getByRole('menuitem', { name: /Connect with other options/ }).click();
  const dialog = connectDialog(page, 'frontend-redesign');
  await expect(dialog.getByRole('status')).toHaveCount(0);

  const busy = dialog.getByRole('switch', { name: 'localhost:8080 to 80 inside' });
  await busy.focus();
  await page.keyboard.press('Space');
  await expect(busy).toBeChecked();
  await expect(dialog.getByRole('status')).toContainText('Port 8080 is already in use');
  await page.keyboard.press('Space');
  await expect(dialog.getByRole('status')).toHaveCount(0);
});

test('shows no port section on the open tab', async ({ page }) => {
  await openRoom(page, 'frontend-redesign');
  await page.getByRole('button', { name: 'More ways to connect', exact: true }).click();
  await page.getByRole('menuitem', { name: /Connect with other options/ }).click();
  const dialog = connectDialog(page, 'frontend-redesign');
  await dialog.getByRole('tab', { name: 'Open' }).click();
  await expect(dialog.getByText('Bring ports to this Mac')).toHaveCount(0);
});

test('leaves the section out for a room that reports no ports', async ({ page }) => {
  // review-payments is stopped and reports no ports; the link opens Connect like the app's own.
  await page.goto('/rooms/review-payments?connect=1');
  const dialog = connectDialog(page, 'review-payments');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Bring ports to this Mac')).toHaveCount(0);
});

test("does not offer to start a colleague's stopped room", async ({ page }) => {
  // review-payments belongs to sam, and acloud only starts a room for its owner.
  await page.goto('/rooms/review-payments?connect=1');
  const dialog = connectDialog(page, 'review-payments');
  await expect(dialog).toContainText('Stopped. Only sam can start it.');
  await expect(dialog.getByRole('status')).toContainText('Ask sam to start it');
  await expect(dialog.getByRole('button', { name: /Start and/ })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Connect', exact: true })).toHaveCount(0);
});

test('says Start and connect for your own stopped room', async ({ page }) => {
  await page.goto('/rooms?rooms=10');
  await page
    .getByRole('link', { name: 'Open playroom database-migration', exact: true })
    .getByRole('button', { name: 'More ways to connect to playroom database-migration' })
    .click();
  await page.getByRole('menuitem', { name: /Connect with other options/ }).click();
  const dialog = connectDialog(page, 'database-migration');
  await expect(dialog).toContainText('Stopped. Connecting starts it first.');
  await expect(
    dialog.getByRole('button', { name: 'Start and connect', exact: true }),
  ).toBeVisible();
});
