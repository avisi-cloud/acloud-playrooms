import { expect, test, type Page } from '@playwright/test';

async function openSafety(page: Page, query = '') {
  await page.goto('/rooms' + query);
  await page.getByRole('button', { name: /Create Playroom$/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Create playroom', exact: true });
  await drawer.getByRole('button', { name: 'Advanced', exact: true }).click();
  // Advanced re-renders the name field, so type again until the form keeps the name.
  const name = drawer.getByRole('textbox', { name: 'Name', exact: true });
  await expect(async () => {
    await name.fill('test-http-proxy');
    await expect(name).toHaveValue('test-http-proxy', { timeout: 300 });
  }).toPass();
  await drawer.getByRole('button', { name: /^Safety/ }).click();
  await drawer.getByText('HTTP proxy', { exact: true }).click();
  return drawer;
}

for (const mode of ['None', 'Generate a CA', 'Use my CA certificate']) {
  test(`creates an HTTP proxy with HTTPS inspection set to ${mode}`, async ({ page }) => {
    const drawer = await openSafety(page);
    const namespace = drawer.getByRole('switch', {
      name: 'Give the agent its own Kubernetes namespace',
    });
    await namespace.click();
    await expect(namespace).toBeChecked();
    await drawer.getByRole('switch', { name: 'Use an HTTP proxy' }).click();
    await expect(namespace).not.toBeChecked();
    await expect(namespace).toBeDisabled();

    await drawer
      .getByRole('textbox', { name: 'Proxy image' })
      .fill('registry.example.test/proxy:1');
    const variable = drawer.getByLabel('proxy environment variable 1', { exact: true });
    await variable.fill('UPSTREAM_PASSWORD=sample-only');
    await expect(variable).toHaveAttribute('type', 'password');
    const file = page.waitForEvent('filechooser');
    await drawer.getByRole('button', { name: 'Add proxy file' }).click();
    await (
      await file
    ).setFiles({ name: 'proxy.conf', mimeType: 'text/plain', buffer: Buffer.from('config') });
    await drawer
      .getByRole('textbox', { name: 'Path in the proxy for file 1' })
      .fill('/etc/proxy/proxy.conf');
    await expect(drawer.getByText('6 bytes / 1 MiB')).toBeVisible();

    await drawer.getByRole('button', { name: mode, exact: true }).click();
    if (mode === 'Generate a CA') {
      await drawer
        .getByRole('textbox', { name: 'CA directory in the proxy' })
        .fill('/etc/proxy/ca');
    } else if (mode === 'Use my CA certificate') {
      const certificate = page.waitForEvent('filechooser');
      await drawer.getByRole('button', { name: 'Choose PEM file' }).click();
      await (
        await certificate
      ).setFiles({
        name: 'test.pem',
        mimeType: 'text/plain',
        buffer: Buffer.from('certificate fixture'),
      });
    }

    await drawer.getByRole('button', { name: 'Show command' }).click();
    const command = drawer.locator('app-command-preview');
    await expect(command).toContainText('--http-proxy-image');
    await expect(command).toContainText('--workspace-namespace=false');
    await expect(command).toContainText('UPSTREAM_PASSWORD=<redacted>');
    await expect(command).not.toContainText('sample-only');
    await expect(command).toContainText('--http-proxy-file');
    await expect(command).toContainText('/demo/proxy.conf:/etc/proxy/proxy.conf');
    if (mode === 'Generate a CA') await expect(command).toContainText(/--http-proxy-generate-ca\s/);
    else await expect(command).not.toContainText(/--http-proxy-generate-ca\s/);
    if (mode === 'Use my CA certificate') await expect(command).toContainText(/--http-proxy-ca\s/);
    else await expect(command).not.toContainText(/--http-proxy-ca\s/);

    await drawer.getByRole('button', { name: /Create playroom$/ }).click();
    await expect(drawer).toBeHidden();
    await expect(page.getByRole('link', { name: 'Open playroom test-http-proxy' })).toBeVisible();
  });
}

test('disables the HTTP proxy for an older acloud', async ({ page }) => {
  const drawer = await openSafety(page, '?compatibility=before-042');
  await expect(drawer.getByRole('switch', { name: 'Use an HTTP proxy' })).toBeDisabled();
  await expect(drawer.getByText('Needs acloud 0.42 or later')).toBeVisible();
});

test('applies a template with proxy files and a generated CA', async ({ page }) => {
  await page.goto('/rooms');
  await page.getByRole('button', { name: /Create Playroom$/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Create playroom', exact: true });
  await drawer.getByRole('button', { name: 'HTTP proxy example', exact: true }).click();
  await drawer.getByRole('button', { name: 'Show command' }).click();
  const command = drawer.locator('app-command-preview');
  await expect(command).toContainText('registry.example.test/playrooms/proxy:1');
  await expect(command).toContainText('/demo/proxy.conf:/etc/proxy/proxy.conf');
  await expect(command).toContainText(/--http-proxy-generate-ca\s/);
});
