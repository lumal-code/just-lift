import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
const text = 'Upper Day\nDb incline bench 2 sets\nPull up 1 set';
async function createTemplate(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: 'Start Workout', exact: true }).click();
  await page.getByRole('button', { name: 'New Workout', exact: true }).click();
  await page.getByRole('textbox', { name: 'Workout template' }).fill(text);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Upper Day', exact: false })).toBeVisible();
}
async function log(page: Page, name: string, value: string) {
  const input = page.getByRole('textbox', { name, exact: true });
  await input.fill(value);
  await input.press('Enter');
}
async function finish(page: Page) {
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  const partial = page.getByRole('button', { name: 'Finish Anyway', exact: true });
  if (await partial.isVisible()) await partial.click();
  await expect(page.getByRole('heading', { name: 'Workouts', exact: true })).toBeVisible();
}
test('full workout, ghosts, refresh recovery, completed editing, and history search', async ({
  page,
}) => {
  await createTemplate(page);
  await page.getByRole('button', { name: 'Upper Day', exact: false }).click();
  await expect(
    page.getByRole('textbox', { name: 'Db incline bench, set 1', exact: true }),
  ).toHaveAttribute('placeholder', 'weight x reps');
  await expect(page.getByRole('textbox')).toHaveCount(2);
  await log(page, 'Db incline bench, set 1', '75x8');
  await expect(
    page.getByRole('textbox', { name: 'Db incline bench, set 2', exact: true }),
  ).toBeFocused();
  await log(page, 'Db incline bench, set 2', '77.5x7');
  await finish(page);
  await page.getByRole('button', { name: 'Compose workout' }).click();
  await page.getByRole('button', { name: 'Upper Day', exact: false }).click();
  const first = page.getByRole('textbox', { name: 'Db incline bench, set 1', exact: true });
  await expect(first).toHaveAttribute('placeholder', '75x8');
  await expect(first).toHaveValue('');
  await log(page, 'Db incline bench, set 1', '80x8');
  await expect(
    page.getByRole('textbox', { name: 'Db incline bench, set 2', exact: true }),
  ).toHaveAttribute('placeholder', '77.5x7');
  await page.reload();
  await expect(first).toHaveValue('80x8');
  await expect(
    page.getByRole('textbox', { name: 'Db incline bench, set 2', exact: true }),
  ).toHaveValue('');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByText('In Progress')).toBeVisible();
  const rows = page.locator('.note-main');
  await rows.nth(1).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await log(page, 'Db incline bench, set 1', '76x8');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('searchbox').fill('76x8');
  await expect(page.locator('.note-main')).toHaveCount(1);
});
test('export and restore original records into an empty database, reject invalid import', async ({
  page,
}) => {
  await createTemplate(page);
  await page.getByRole('button', { name: 'Upper Day', exact: false }).click();
  await log(page, 'Db incline bench, set 1', 'BW+45x8');
  await finish(page);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  // Exercise the download fallback deterministically in Chromium emulation.
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true }),
  );
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export Backup', exact: true }).click();
  const download = await downloaded;
  const path = await download.path();
  expect(path).toBeTruthy();
  const read = () =>
    page.evaluate(async () => {
      const request = indexedDB.open('liftnote');
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const results: Record<string, unknown> = {};
      for (const name of Array.from(database.objectStoreNames)) {
        const r = database.transaction(name).objectStore(name).getAll();
        results[name] = await new Promise((resolve) => {
          r.onsuccess = () => resolve(r.result);
        });
      }
      database.close();
      return results;
    });
  const before = await read();
  await page.getByRole('button', { name: 'Delete All Data', exact: true }).click();
  await page.getByRole('textbox', { name: 'Type DELETE to confirm' }).fill('DELETE');
  await page.getByRole('dialog').getByRole('button', { name: 'Delete All Data' }).click();
  await expect(page.getByText('0 templates · 0 sessions')).toBeVisible();
  await page.getByLabel('Import JSON backup').setInputFiles({
    name: download.suggestedFilename(),
    mimeType: 'application/json',
    buffer: await readFile(path!),
  });
  await expect(page.getByRole('dialog')).toContainText('1 templates, 1 sessions, and 1 sets');
  await page.getByRole('button', { name: 'Replace Data' }).click();
  await expect(page.getByText('Backup restored successfully.')).toBeVisible();
  expect(await read()).toEqual(before);
  await page.getByLabel('Import JSON backup').setInputFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"schemaVersion":999}'),
  });
  await expect(page.getByRole('alert')).toContainText('newer LiftNote');
  expect(await read()).toEqual(before);
});
test('production shell, icons, manifest and saved workout work offline', async ({
  page,
  context,
}) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await createTemplate(page);
  await page.getByRole('button', { name: 'Upper Day', exact: false }).click();
  await log(page, 'Db incline bench, set 1', '75x8');
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    if (registration.active && !navigator.serviceWorker.controller)
      await new Promise<void>((resolve) =>
        navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), {
          once: true,
        }),
      );
  });
  const manifest = await (await page.request.get('manifest.webmanifest')).json();
  expect(manifest.display).toBe('standalone');
  expect(manifest.name).toBe('LiftNote');
  expect(manifest.icons).toHaveLength(3);
  for (const icon of manifest.icons) expect((await page.request.get(icon.src)).ok()).toBeTruthy();
  await context.setOffline(true);
  await page.reload();
  await expect(
    page.getByRole('textbox', { name: 'Db incline bench, set 1', exact: true }),
  ).toHaveValue('75x8');
  expect(requests.every((url) => url.startsWith('http://127.0.0.1:4173/'))).toBeTruthy();
});
test('draft choice, template reconciliation, and independent exercise logging', async ({
  page,
}) => {
  await createTemplate(page);
  await page.getByRole('button', { name: 'Upper Day', exact: false }).click();
  await log(page, 'Pull up, set 1', 'BWx8');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Compose workout' }).click();
  await page.getByRole('button', { name: 'Upper Day', exact: false }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Resume Existing' }).click();
  await expect(page.getByRole('textbox', { name: 'Pull up, set 1', exact: true })).toHaveValue(
    'BWx8',
  );
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Compose workout' }).click();
  await page.getByRole('button', { name: 'Upper Day', exact: false }).click();
  await page.getByRole('button', { name: 'Start Another' }).click();
  await expect(page.getByRole('textbox', { name: 'Pull up, set 1', exact: true })).toHaveValue('');
});
test('browser back returns a draft to History and canceling discard keeps editor text', async ({
  page,
}) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Start Workout', exact: true }).click();
  await page.getByRole('button', { name: 'New Workout', exact: true }).click();
  const editor = page.getByRole('textbox', { name: 'Workout template' });
  await editor.fill('Unfinished\nBench');
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.evaluate(() => history.back());
  await expect(editor).toHaveValue('Unfinished\nBench');
  await editor.fill(text);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: /^Upper Day/ }).click();
  await log(page, 'Pull up, set 1', 'BWx8');
  await page.evaluate(() => history.back());
  await expect(page.getByRole('heading', { name: 'Workouts', exact: true })).toBeVisible();
  await expect(page.getByText('In Progress')).toBeVisible();
});
