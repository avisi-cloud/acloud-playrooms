import { expect, test, type Page } from '@playwright/test';

const roomName = 'api-development';

async function openRoom(page: Page, query = '') {
  await page.goto('/rooms' + query);
  await page
    .getByRole('link', { name: 'Open playroom ' + roomName, exact: true })
    .locator('.card-name')
    .click();
}

async function editRoom(page: Page) {
  await page.getByRole('button', { name: /\bEdit$/ }).click();
  return page.getByRole('dialog', { name: 'Update playroom', exact: true });
}

test('sets, changes and removes an HTTP proxy from the edit drawer', async ({ page }) => {
  await openRoom(page);
  const drawer = await editRoom(page);
  await drawer.getByRole('button', { name: /^Safety/ }).click();
  await drawer.getByText('HTTP proxy', { exact: true }).click();
  const image = drawer.getByRole('group', { name: 'Proxy image action' });
  await expect(image.getByRole('button', { name: 'Keep as is' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await image.getByRole('button', { name: 'Set or change' }).click();
  await drawer
    .getByRole('textbox', { name: 'Proxy image', exact: true })
    .fill('registry.example.test/proxy:2');

  const namespace = drawer.getByRole('switch', {
    name: 'Give the agent its own Kubernetes namespace',
  });
  await expect(namespace).not.toBeChecked();
  await expect(namespace).toBeDisabled();
  await expect(drawer.getByText(/deletes .* everything in it/)).toBeVisible();
  const updateAndDelete = drawer.getByRole('button', { name: 'Update and delete namespace' });
  await expect(updateAndDelete).toBeDisabled();
  await drawer.getByRole('switch', { name: 'I understand the namespace is deleted' }).click();
  await expect(drawer.getByText(/restarts the playroom and its HTTP proxy/)).toBeVisible();
  await drawer.getByRole('button', { name: 'Show command' }).click();
  const command = drawer.locator('app-command-preview');
  await expect(command).toContainText('--workspace-namespace=false');
  await expect(command).toContainText('--http-proxy-image registry.example.test/proxy:2');
  await updateAndDelete.click();
  await expect(drawer).toBeHidden();

  await editRoom(page);
  await drawer.getByRole('button', { name: /^Safety/ }).click();
  await drawer.getByText('HTTP proxy', { exact: true }).click();
  const env = drawer.getByRole('group', { name: 'Proxy environment variables action' });
  await env.getByRole('button', { name: 'Replace', exact: true }).click();
  await drawer.getByLabel('proxy environment variable 1', { exact: true }).fill('UPSTREAM=sample');
  await drawer
    .getByRole('group', { name: 'Proxy files action' })
    .getByRole('button', { name: 'Remove all' })
    .click();
  await expect(drawer.getByText(/restart only the HTTP proxy/)).toBeVisible();
  await drawer.getByRole('button', { name: 'Show command' }).click();
  await expect(command).toContainText('--http-proxy-env');
  await expect(command).toContainText('UPSTREAM=<redacted>');
  await expect(command).toContainText('--http-proxy-file none');
  await expect(command).not.toContainText('--http-proxy-image');
  await drawer.getByRole('button', { name: 'Update', exact: true }).click();
  await expect(drawer).toBeHidden();

  await editRoom(page);
  await drawer.getByRole('button', { name: /^Safety/ }).click();
  await drawer.getByText('HTTP proxy', { exact: true }).click();
  await image.getByRole('button', { name: 'Remove proxy' }).click();
  await expect(drawer.getByText(/restores direct internet access/)).toBeVisible();
  await drawer.getByRole('button', { name: 'Show command' }).click();
  await expect(command).toContainText('--http-proxy-image none');
  await expect(command).not.toContainText('--http-proxy-env');
  await drawer.getByRole('button', { name: 'Update', exact: true }).click();
  await expect(drawer).toBeHidden();
  await expect(page.getByText('Updated "api-development"', { exact: true }).first()).toBeVisible();
});

test('directs a missing-config retry to the two replacement sets', async ({ page }) => {
  await openRoom(page, '?failure=proxy-config');
  const drawer = await editRoom(page);
  await drawer.getByRole('button', { name: 'Update', exact: true }).click();
  await expect(drawer).toBeHidden();
  await expect(
    page.getByText('The configuration of this playroom’s HTTP proxy is missing.', { exact: true }),
  ).toBeVisible();

  await editRoom(page);
  await expect(drawer.getByText(/Specify the full sets of variables and files/)).toBeVisible();
  const update = drawer.getByRole('button', { name: 'Update', exact: true });
  await expect(update).toBeDisabled();
  await drawer
    .getByRole('group', { name: 'Proxy environment variables action' })
    .getByRole('button', { name: 'Remove all' })
    .click();
  await drawer
    .getByRole('group', { name: 'Proxy files action' })
    .getByRole('button', { name: 'Remove all' })
    .click();
  await drawer.getByRole('button', { name: 'Generate new CA' }).click();
  await drawer.getByRole('textbox', { name: 'CA directory in the proxy' }).fill('/etc/proxy/ca');
  await expect(update).toBeEnabled();
  await update.click();
  await expect(drawer).toBeHidden();
  await expect(page.getByText('Updated "api-development"', { exact: true }).first()).toBeVisible();
});
