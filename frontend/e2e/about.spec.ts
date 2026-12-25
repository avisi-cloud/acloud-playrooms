import { expect, test } from '@playwright/test';

test('finds installed versions, the release stage and feedback from the sidebar badge', async ({
  page,
}) => {
  await page.goto('/rooms');
  await expect(page.getByRole('link', { name: 'acloud compatibility warning' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Alpha', exact: true }).click();
  await expect(page).toHaveURL('/settings/about');

  const versions = page.getByRole('region', { name: 'Version information' });
  await expect(versions.getByText('0.29.1+dummy', { exact: true })).toBeVisible();
  await expect(versions.getByText('0.41.0', { exact: true })).toBeVisible();
  await expect(versions.getByText('/dummy/bin/acloud', { exact: true })).toBeVisible();
  await expect(versions.getByText(/This app is in alpha/)).toBeVisible();
  await expect(
    versions.getByRole('link', { name: 'Report a problem or idea on GitHub' }),
  ).toHaveAttribute('href', 'https://github.com/avisi-cloud/acloud-playrooms/issues');
});

test('stays quiet on acloud 0.41 when the config has no credential store items', async ({
  page,
}) => {
  await page.goto('/rooms?compatibility=before-042');
  await expect(page.getByRole('link', { name: 'acloud compatibility warning' })).toHaveCount(0);
});

for (const [scenario, explanation] of [
  ['older', 'This interface needs acloud 0.40.0 or later'],
  ['newer', 'This interface was checked against acloud 0.42.0'],
  ['mixed', 'Your acloud config keeps credentials in the system credential store'],
]) {
  test(`explains the ${scenario} acloud compatibility warning in About`, async ({ page }) => {
    await page.goto(`/rooms?compatibility=${scenario}`);
    // Startup is done once the list says when it was read; the tooltip can close while it still loads.
    await expect(page.getByText(/^Updated /).first()).toBeVisible();
    const warning = page.getByRole('link', { name: 'acloud compatibility warning' });
    await expect(async () => {
      await warning.blur();
      await warning.focus();
      await expect(page.getByRole('tooltip')).toContainText(explanation, { timeout: 1000 });
    }).toPass();
    await warning.press('Enter');
    await expect(page).toHaveURL('/settings/about');
    await expect(page.getByRole('heading', { name: 'Version information' })).toBeFocused();
    await expect(page.getByRole('region', { name: 'Version information' })).toContainText(
      explanation,
    );
  });
}
