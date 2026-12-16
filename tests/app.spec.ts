import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
const text = 'Upper Day\nDb incline bench 2\nPull up';
async function createTemplate(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: 'Start Workout', exact: true }).click();
  await page.getByRole('button', { name: 'New Workout', exact: true }).click();
  await page.getByRole('textbox', { name: 'Workout template' }).fill(text);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Upper Day/ })).toBeVisible();
}
async function write(page: Page, value: string) {
  const note = page.getByRole('textbox', { name: 'Workout note' });
  await note.fill(value);
  await note.press('End');
  await note.press('Enter');
  await expect
    .poll(() =>
      page.evaluate(async (expected) => {
        const request = indexedDB.open('liftnote');
        const database = await new Promise<IDBDatabase>((resolve) => {
          request.onsuccess = () => resolve(request.result);
        });
        const query = database.transaction('sessions').objectStore('sessions').getAll();
        const sessions = await new Promise<{ noteText?: string }[]>((resolve) => {
          query.onsuccess = () => resolve(query.result);
        });
        database.close();
        return sessions.some((session) => session.noteText === expected);
      }, value + '\n'),
    )
    .toBeTruthy();
}
async function finish(page: Page) {
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Workouts', exact: true })).toBeVisible();
}
test('one free-form note supports native newlines, ghosts, label edits, bare reps, and refresh', async ({
  page,
}) => {
  await createTemplate(page);
  await page.getByRole('button', { name: /^Upper Day/ }).click();
  const note = page.getByRole('textbox', { name: 'Workout note' });
  await expect(page.getByRole('textbox')).toHaveCount(1);
  await expect(note).toHaveCSS('border-top-width', '0px');
  await write(page, 'Upper Day\nDb incline bench 2\n75x8\n77.5x7');
  await finish(page);
  await page.getByRole('button', { name: 'Compose workout' }).click();
  await page.getByRole('button', { name: /^Upper Day/ }).click();
  await expect(page.locator('.note-ghost').filter({ hasText: '75x8' })).toBeVisible();
  await expect(note).not.toHaveValue(/75x8/);
  await write(page, 'Upper Day\nDb incline bench 2\n80x8');
  await expect(page.locator('.note-ghost').filter({ hasText: '77.5x7' })).toBeVisible();
  await expect(note).toBeFocused();
  await page.reload();
  await expect(note).toHaveValue('Upper Day\nDb incline bench 2\n80x8\n');
  await write(page, 'Upper Day\nIncline dumbbell bench 2\n80x8\nCurl\n15');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByText('In Progress')).toBeVisible();
  await page.getByRole('searchbox').fill('0x15');
  await expect(page.locator('.note-main')).toHaveCount(1);
  await page.locator('.note-main').click();
  await expect(note).toHaveValue(/Incline dumbbell bench 2/);
  await note.fill('Edited day\nIncline dumbbell bench\n16');
  await finish(page);
  await page.getByRole('searchbox').fill('0x16');
  await expect(page.locator('.note-main')).toHaveCount(1);
  await page.locator('.note-main').click();
  await expect(note).toHaveValue('Edited day\nIncline dumbbell bench\n16');
});
test('export and restore original records into an empty database, reject invalid import', async ({
  page,
}) => {
  await createTemplate(page);
  await page.getByRole('button', { name: 'Upper Day', exact: false }).click();
  await write(page, 'Upper Day\nDb incline bench 2\nBW+45x8');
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
test('production shell and saved note work offline', async ({ page, context }) => {
  await createTemplate(page);
  await page.getByRole('button', { name: /^Upper Day/ }).click();
  await write(page, 'Upper Day\nBench\n75x8');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  const manifest = await (await page.request.get('manifest.webmanifest')).json();
  expect(manifest.display).toBe('standalone');
  for (const icon of manifest.icons) expect((await page.request.get(icon.src)).ok()).toBeTruthy();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Workout note' })).toHaveValue(
    'Upper Day\nBench\n75x8\n',
  );
});
test('draft resume and browser back preserve the whole note', async ({ page }) => {
  await createTemplate(page);
  await page.getByRole('button', { name: /^Upper Day/ }).click();
  await write(page, 'Upper Day\nPull up\n15');
  await page.evaluate(() => history.back());
  await expect(page.getByText('In Progress')).toBeVisible();
  await page.getByRole('button', { name: 'Compose workout' }).click();
  await page.getByRole('button', { name: /^Upper Day/ }).click();
  await page.getByRole('button', { name: 'Resume Existing' }).click();
  await expect(page.getByRole('textbox', { name: 'Workout note' })).toHaveValue(
    'Upper Day\nPull up\n15\n',
  );
});
