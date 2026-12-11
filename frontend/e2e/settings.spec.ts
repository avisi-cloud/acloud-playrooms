import { expect, test } from '@playwright/test';

test('searches settings across categories and opens the focused setting', async ({ page }) => {
  await page.goto('/settings/general');
  const search = page.getByRole('searchbox', { name: 'Search settings' });
  const results = page.getByRole('list', { name: 'Settings search results' });
  const defaults = page.getByRole('region', { name: 'Defaults', exact: true });

  await search.fill('storage');
  await expect(
    results.getByRole('button', { name: 'Storage Playrooms', exact: true }),
  ).toBeVisible();
  await expect(results.getByRole('button', { name: 'Credential storage acloud' })).toBeVisible();
  await results.getByRole('button', { name: 'Storage Playrooms', exact: true }).click();
  await expect(page).toHaveURL('/settings/playrooms#default-storage');
  await expect(defaults.getByText('Storage', { exact: true })).toBeFocused();
  await expect(search).toHaveValue('');

  await search.fill('privileged mode');
  await search.press('Tab');
  await expect(results.getByRole('button', { name: 'Privileged mode Playrooms' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(defaults.getByText('Privileged mode', { exact: true })).toBeFocused();
  await expect(defaults.getByText('Privileged mode', { exact: true })).toBeInViewport();

  await search.fill('zzz-no-match');
  await expect(page.getByText('No matching settings.')).toBeVisible();
  await expect(results).toHaveCount(0);
  await search.fill('');
  await expect(page.getByRole('heading', { name: 'Defaults', exact: true })).toBeVisible();

  await search.fill('desktop notifications');
  await search.press('Enter');
  await expect(page).toHaveURL('/settings/notifications#desktop-notifications');
  await expect(page.getByRole('switch', { name: 'Desktop notifications' })).toBeFocused();
});

test('opens Defaults in two clicks from the sidebar Settings button', async ({ page }) => {
  await page.goto('/rooms');
  await expect(page.getByRole('navigation', { name: 'Preferences' })).toHaveCount(0);

  const settings = page.getByRole('button', { name: 'Settings', exact: true });
  await settings.click();
  await expect(page).toHaveURL('/settings/general');
  await expect(settings).toHaveAttribute('aria-current', 'location');

  await page
    .getByRole('navigation', { name: 'Settings categories' })
    .getByRole('link', { name: 'Playrooms', exact: true })
    .click();
  await expect(page).toHaveURL('/settings/playrooms');
  await expect(page.getByRole('region', { name: 'Defaults', exact: true })).toBeVisible();
});

test('opens Settings with Command-comma', async ({ page }) => {
  await page.goto('/rooms');
  await page.getByRole('button', { name: 'Settings', exact: true }).press('Meta+,');
  await expect(page).toHaveURL('/settings/general');
});

test('opens each Settings category from its navigation and supports Back', async ({ page }) => {
  await page.goto('/settings');
  await expect(page).toHaveURL('/settings/general');
  const categories = page.getByRole('navigation', { name: 'Settings categories' });

  for (const [label, path, heading] of [
    ['General', 'general', 'Appearance'],
    ['Notifications & schedule', 'notifications', 'Evening stop'],
    ['Playrooms', 'playrooms', 'Defaults'],
    ['Tools & environment', 'tools', 'Tool paths'],
    ['acloud', 'acloud', 'Ephemeral shell'],
    ['About', 'about', 'Settings file'],
  ]) {
    const link = categories.getByRole('link', { name: label, exact: true });
    await link.click();
    await expect(link).toHaveAttribute('aria-current', 'location');
    await expect(page).toHaveURL(`/settings/${path}`);
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
  }

  await page.goBack();
  await expect(categories.getByRole('link', { name: 'acloud', exact: true })).toHaveAttribute(
    'aria-current',
    'location',
  );
  await expect(page.getByRole('heading', { name: 'Ephemeral shell' })).toBeFocused();
});

test('opens the local tool status from the sidebar warning', async ({ page }) => {
  await page.goto('/settings/general');
  await expect(page.getByRole('button', { name: 'Local tools' })).toHaveCount(0);
  await page.getByRole('link', { name: '1 tool missing', exact: true }).click();

  await expect(page).toHaveURL('/settings/tools');
  const tools = page.getByRole('region', { name: 'Local tools' });
  const missingTool = tools.getByRole('listitem').filter({ hasText: 'VS Code' });
  await expect(missingTool.getByText('Missing', { exact: true })).toBeVisible();
  await expect(missingTool.getByText('Simulated missing tool')).toBeVisible();
  const installedTool = tools.getByRole('listitem').filter({ hasText: 'Tailscale' });
  await expect(installedTool.getByText('Installed', { exact: true })).toBeVisible();
  await expect(installedTool.getByText('Simulated installed tool')).toBeVisible();
});

test('shows no sidebar tool warning when every tool is installed', async ({ page }) => {
  await page.goto('/settings/tools?local-tools=installed');
  const tools = page.getByRole('region', { name: 'Local tools' });
  await expect(tools.getByRole('listitem').filter({ hasText: 'VS Code' })).toContainText(
    'Installed',
  );
  await expect(page.getByRole('link', { name: /tools? missing|tool status unknown/i })).toHaveCount(
    0,
  );
});

test('keeps old Settings URLs working and preserves drafts between categories', async ({
  page,
}) => {
  await page.goto('/settings/health');
  await expect(page).toHaveURL('/settings/tools/health');
  await expect(page.getByRole('heading', { name: 'Health check' })).toBeVisible();

  await page.goto('/defaults');
  await expect(page).toHaveURL('/settings/playrooms');
  const defaults = page.getByRole('region', { name: 'Defaults' });
  const slider = defaults.getByRole('slider', { name: 'Storage', exact: true });
  await slider.press('ArrowRight');
  await expect(defaults.getByText('1 unsaved', { exact: true })).toBeVisible();

  const categories = page.getByRole('navigation', { name: 'Settings categories' });
  await categories.getByRole('link', { name: 'General' }).click();
  await categories.getByRole('link', { name: 'Playrooms' }).click();
  await expect(defaults.getByText('1 unsaved', { exact: true })).toBeVisible();
  await defaults.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(defaults.getByText('1 unsaved', { exact: true })).toHaveCount(0);
});
