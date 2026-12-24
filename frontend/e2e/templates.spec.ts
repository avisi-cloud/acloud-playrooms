import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('saves, manages, shares and starts from a playroom template', async ({ page }) => {
  await page.goto('/rooms');
  await page.getByRole('button', { name: /\bCreate playroom$/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Create playroom', exact: true });
  await drawer.getByRole('button', { name: 'Web development', exact: true }).click();
  await drawer.getByLabel('Name', { exact: true }).fill('template-room');
  await drawer.getByRole('button', { name: 'More actions', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Save as template…', exact: true }).click();
  const saveTemplate = page.getByRole('dialog', { name: 'Save as template', exact: true });
  await saveTemplate.getByLabel('Template name', { exact: true }).fill('Reusable room');
  await saveTemplate.getByRole('button', { name: 'Save template', exact: true }).click();
  await expect(page.getByText('Template saved.', { exact: true })).toBeVisible();
  await drawer.getByRole('button', { name: 'Close create playroom', exact: true }).click();

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page
    .getByRole('navigation', { name: 'Settings categories' })
    .getByRole('link', { name: 'Playrooms', exact: true })
    .click();
  const settings = page.getByRole('region', { name: 'Playroom templates', exact: true });
  const row = settings.getByRole('group', { name: 'Template Reusable room', exact: true });
  await expect(row.getByRole('textbox')).toHaveCount(0);
  await row.getByRole('button', { name: 'Rename', exact: true }).click();
  await row.getByRole('textbox', { name: 'Template name', exact: true }).fill('Cancelled name');
  await row.getByRole('textbox', { name: 'Template name', exact: true }).press('Escape');
  await expect(row.getByRole('textbox')).toHaveCount(0);
  await expect(row.getByText('Reusable room', { exact: true })).toBeVisible();
  await row.getByRole('button', { name: 'Rename', exact: true }).click();
  await row.getByRole('textbox', { name: 'Template name', exact: true }).fill('Shared room');
  await row.getByRole('textbox', { name: 'Template name', exact: true }).press('Enter');
  const shared = settings.getByRole('group', { name: 'Template Shared room', exact: true });
  await expect(shared).toBeVisible();
  const downloadEvent = page.waitForEvent('download');
  await shared.getByRole('button', { name: 'Export', exact: true }).click();
  const download = await downloadEvent;
  const path = await download.path();
  const file = JSON.parse(await readFile(path!, 'utf8'));
  expect(file.version).toBe(1);
  expect(file.templates[0].options.ports).toEqual(['8080:8080']);
  expect(file.templates[0].options).not.toHaveProperty('name');
  await shared.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(shared).toHaveCount(0);
  const chooserEvent = page.waitForEvent('filechooser');
  await settings.getByRole('button', { name: 'Import templates', exact: true }).click();
  await (await chooserEvent).setFiles(path!);
  await expect(settings.getByText('Shared room', { exact: true })).toBeVisible();

  await page
    .getByRole('navigation', { name: 'Workspace', exact: true })
    .getByRole('link', { name: /Playrooms\b/ })
    .click();
  await page.getByRole('button', { name: /\bCreate playroom$/ }).click();
  await drawer.getByRole('button', { name: 'Shared room', exact: true }).click();
  await drawer.getByLabel('Name', { exact: true }).fill('from-template');
  await drawer.getByRole('button', { name: /\bCreate playroom$/, exact: false }).click();
  await expect(
    page.getByRole('link', { name: 'Open playroom from-template', exact: true }),
  ).toBeVisible();
});

test('refuses unknown fields on import without changing saved templates', async ({ page }) => {
  await page.goto('/settings/playrooms');
  const settings = page.getByRole('region', { name: 'Playroom templates', exact: true });
  await expect(
    settings.getByRole('button', { name: 'Import templates', exact: true }),
  ).toBeEnabled();
  const chooserEvent = page.waitForEvent('filechooser');
  await settings.getByRole('button', { name: 'Import templates', exact: true }).click();
  await (
    await chooserEvent
  ).setFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"version":1,"templates":[],"unknown":true}'),
  });
  await expect(settings.getByRole('alert')).toContainText('Unknown');
  await expect(settings.getByText('Web development', { exact: true })).toBeVisible();
});

test('applies a template from a chip, undoes it from the toast and offers Last used', async ({
  page,
}) => {
  await page.goto('/rooms');
  await page.getByRole('button', { name: /\bCreate playroom$/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Create playroom', exact: true });
  await drawer.getByLabel('Name', { exact: true }).fill('undo-room');
  const chip = drawer.getByRole('button', { name: 'Web development', exact: true });
  await expect(chip).toHaveAttribute('aria-pressed', 'false');
  await expect(drawer.getByRole('button', { name: 'Last used' })).toHaveCount(0);

  await chip.click();
  await expect(
    page.getByText('Applied “Web development”. Your previous repositories and size were replaced.'),
  ).toBeVisible();
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await expect(drawer.getByLabel('Name', { exact: true })).toHaveValue('undo-room');

  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(chip).toHaveAttribute('aria-pressed', 'false');

  await drawer.getByRole('button', { name: /\bCreate playroom$/ }).click();
  await expect(drawer).toBeHidden();
  await page.getByRole('button', { name: /\bCreate playroom$/ }).click();
  await expect(drawer.getByRole('button', { name: 'Last used', exact: true })).toBeVisible();
});
