import { expect, type Locator, type Page } from '@playwright/test';

/** The View menu on the playroom overview holds sort, layout and Select playrooms. */
export async function openViewMenu(page: Page) {
  // Icon glyphs are included in accessible names, so match the text at the end.
  await page.getByRole('button', { name: /\bView$/ }).click();
  const menu = page.getByRole('dialog', { name: 'View options', exact: true });
  await expect(menu).toBeVisible();
  return menu;
}

async function chooseFromViewMenu(page: Page, group: 'Sort by' | 'Layout', option: string) {
  const menu = await openViewMenu(page);
  await menu.getByRole('group', { name: group, exact: true }).getByLabel(option).check();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
}

export const chooseLayout = (page: Page, layout: 'Grid' | 'List') =>
  chooseFromViewMenu(page, 'Layout', layout);

export const chooseSort = (page: Page, sort: 'Name' | 'Newest first' | 'Status') =>
  chooseFromViewMenu(page, 'Sort by', sort);

export async function startSelecting(page: Page) {
  const menu = await openViewMenu(page);
  await menu.getByRole('button', { name: 'Select playrooms', exact: true }).click();
  await expect(menu).toBeHidden();
}

/** A playroom is a card, or one line in the Colleagues list when it belongs to a colleague. */
export const roomOf = (page: Page, name: string): Locator =>
  page
    .locator('app-playroom-card, li[app-playroom-colleague-row]')
    .filter({ has: page.getByRole('link', { name: `Open playroom ${name}`, exact: true }) });
