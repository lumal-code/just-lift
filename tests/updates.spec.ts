import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
test('a waiting update defers during set editing and preserves committed data after activation', async ({
  page,
}) => {
  let version = 0;
  const basePath = process.env.PLAYWRIGHT_BASE_PATH || '/';
  const root = resolve('dist');
  const server = createServer(async (request, response) => {
    const pathname = new URL(request.url!, 'http://localhost').pathname;
    if (!pathname.startsWith(basePath)) {
      response.writeHead(404).end();
      return;
    }
    const asset = pathname.slice(basePath.length) || 'index.html';
    const path = resolve(root, asset);
    if (!path.startsWith(root + '/')) {
      response.writeHead(403).end();
      return;
    }
    try {
      let contents = await readFile(path);
      if (asset === 'sw.js')
        contents = Buffer.concat([contents, Buffer.from(`\n// test deployment ${version}\n`)]);
      const types: Record<string, string> = {
        '.js': 'text/javascript',
        '.css': 'text/css',
        '.png': 'image/png',
        '.html': 'text/html',
        '.webmanifest': 'application/manifest+json',
      };
      response.writeHead(200, {
        'Content-Type': types[extname(path)] || 'text/plain',
        'Cache-Control': 'no-store',
      });
      response.end(contents);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No test port');
    await page.goto(`http://127.0.0.1:${address.port}${basePath}`);
    await page.getByRole('button', { name: 'Start Workout', exact: true }).click();
    await page.getByRole('button', { name: 'New Workout', exact: true }).click();
    await page.getByRole('textbox').fill('Update test\nBench 3 sets');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByRole('button', { name: /Update test/ }).click();
    const first = page.getByRole('textbox', { name: 'Bench, set 1', exact: true });
    await first.fill('75x8');
    await first.press('Enter');
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.getByRole('textbox', { name: 'Bench, set 2', exact: true }).fill('80x8');
    version++;
    await page.evaluate(async () => {
      await (await navigator.serviceWorker.ready).update();
    });
    const update = page.getByRole('button', { name: 'Update', exact: true });
    await expect(update).toBeVisible();
    await expect(update).toBeDisabled();
    await page.getByRole('textbox', { name: 'Bench, set 2', exact: true }).press('Enter');
    await expect(update).toBeEnabled();
    await Promise.all([page.waitForEvent('load'), update.click()]);
    await expect(first).toHaveValue('75x8');
    await expect(page.getByRole('textbox', { name: 'Bench, set 2', exact: true })).toHaveValue(
      '80x8',
    );
    await expect(update).toHaveCount(0);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
