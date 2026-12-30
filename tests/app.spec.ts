import { test, expect, type Page } from '@playwright/test';
import { expectNote, noteText } from './editor-helpers';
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
  const expected = await noteText(note);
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
      }, expected),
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
  await expect(page.locator('[data-ghost="75x8"]')).toBeVisible();
  expect(await note.textContent()).not.toContain('75x8');
  await write(page, 'Upper Day\nDb incline bench 2\n80x8');
  await expect(note.locator('.note-line').last()).toHaveClass(/note-exercise/);
  await expect(note).toBeFocused();
  await page.reload();
  await expectNote(note, 'Upper Day\nDb incline bench 2\n80x8\n');
  await write(page, 'Upper Day\nIncline dumbbell bench 2\n80x8\nCurl\n15');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  const active = page.getByRole('region', { name: 'In Progress', exact: true });
  await expect(active).toBeVisible();
  await expect(active.locator('.note-main')).toHaveCount(1);
  await active.locator('.note-main').click();
  await expectNote(note, /Incline dumbbell bench 2/);
  await note.fill('Edited day\nIncline dumbbell bench\n16');
  await finish(page);
  await expect(page.locator('.note-main')).toHaveCount(2);
  await page.getByRole('button', { name: /^Edited day/ }).click();
  await expectNote(note, 'Edited day\nIncline dumbbell bench\n16\n');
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
  await expect(page.getByRole('dialog')).toContainText(
    '1 templates, 1 sessions, 1 sets, and 0 measurements',
  );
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
  await expectNote(page.getByRole('textbox', { name: 'Workout note' }), 'Upper Day\nBench\n75x8\n');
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
  await expectNote(page.getByRole('textbox', { name: 'Workout note' }), 'Upper Day\nPull up\n15\n');
});

test('shows every remembered set for all exercises and carries skipped sets forward', async ({
  page,
}) => {
  await createTemplate(page);
  await page.getByRole('button', { name: /^Upper Day/ }).click();
  const note = page.getByRole('textbox', { name: 'Workout note' });
  await note.fill('Upper Day\nDb incline bench\n75x8\n77.5x7\n80x6\nPull up\n15\n12\n10');
  await finish(page);
  await page.getByRole('button', { name: 'Compose workout' }).click();
  await page.getByRole('button', { name: /^Upper Day/ }).click();
  await expectNote(
    note,
    ['Upper Day', 'Db incline bench', '', '', '', 'Pull up', '', '', ''].join('\n'),
  );
  await expect(page.locator('[data-ghost="75x8"]')).toBeVisible();
  await expect(page.locator('[data-ghost="77.5x7"]')).toBeVisible();
  await expect(page.locator('[data-ghost="80x6"]')).toBeVisible();
  for (const value of ['0x15', '0x12', '0x10'])
    await expect(page.locator(`[data-ghost="${value}"]`)).toBeVisible();
  await note.locator('.note-line').nth(2).click();
  await page.keyboard.type('82x8');
  await expectNote(note, 'Upper Day\nDb incline bench\n82x8\n\n\nPull up\n\n\n');
  await expect(page.locator('[data-ghost="77.5x7"]')).toBeVisible();
  await page.keyboard.press('Enter');
  await page.keyboard.type('83x7');
  await expectNote(note, 'Upper Day\nDb incline bench\n82x8\n83x7\n\nPull up\n\n\n');
  await expect(page.locator('[data-ghost="80x6"]')).toBeVisible();
  await finish(page);
  await page.getByRole('button', { name: 'Compose workout' }).click();
  await page.getByRole('button', { name: /^Upper Day/ }).click();
  await expect(page.locator('[data-ghost="82x8"]')).toBeVisible();
  await expect(page.locator('[data-ghost="0x15"]')).toBeVisible();
  await note.locator('.note-line').nth(2).click();
  await page.keyboard.type('84x8');
  await expect(page.locator('[data-ghost="83x7"]')).toBeVisible();
  await page.keyboard.press('Enter');
  await page.keyboard.type('85x7');
  await expect(page.locator('[data-ghost="80x6"]')).toBeVisible();
});

test('plain note editing keeps selection, undo, paste, mobile return, and sticky controls', async ({
  page,
}) => {
  await createTemplate(page);
  await page.getByRole('button', { name: /^Upper Day/ }).click();
  const note = page.getByRole('textbox', { name: 'Workout note' });
  await note.fill('Day\nBench\n');
  await note.press('End');
  await page.keyboard.type('75x8');
  await expectNote(note, 'Day\nBench\n75x8');
  await page.keyboard.press('ControlOrMeta+z');
  await expectNote(note, 'Day\nBench\n75x');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expectNote(note, 'Day\nBench\n75x8');
  await note.evaluate((element) => {
    element.dispatchEvent(
      new InputEvent('beforeinput', {
        inputType: 'insertParagraph',
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await page.keyboard.type('80x6');
  await expectNote(note, 'Day\nBench\n75x8\n80x6');
  await page.keyboard.press('ControlOrMeta+a');
  await note.evaluate((element) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', 'Pasted day\r\nCurl\r\n15');
    clipboardData.setData('text/html', '<h1>Do not paste formatting</h1>');
    element.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
    );
  });
  await expectNote(note, 'Pasted day\nCurl\n15');
  const sizes = await note.evaluate((element) =>
    Array.from(element.children).map((line) => parseFloat(getComputedStyle(line).fontSize)),
  );
  expect(sizes[0]).toBeGreaterThan(sizes[1]);
  expect(sizes[1]).toBeGreaterThan(sizes[2]);
  await expect(note.locator('.note-set')).not.toHaveCSS('padding-left', '0px');
  await expect(note).toHaveAttribute('autocomplete', 'off');
  await expect(note).toHaveAttribute('enterkeyhint', 'enter');
  await note.fill(
    'Long workout\n' + Array.from({ length: 40 }, (_, i) => `Exercise ${i + 21}\n75x8`).join('\n'),
  );
  await note.blur();
  await page.locator('.app-shell').evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await expect(page.getByRole('button', { name: 'Back', exact: true })).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Done', exact: true })).toBeInViewport();
  await expect(page.locator('.toolbar')).toHaveCSS('position', 'sticky');
});

test('typed templates and native selection, deletion, and composition preserve plain text', async ({
  page,
}) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Start Workout', exact: true }).click();
  await page.getByRole('button', { name: 'New Workout', exact: true }).click();
  const template = page.getByRole('textbox', { name: 'Workout template' });
  await page.keyboard.type('New day');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Bench');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Curl');
  await expectNote(template, 'New day\nBench\nCurl');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: /^New day/ }).click();
  const note = page.getByRole('textbox', { name: 'Workout note' });
  await note.fill('New day\nBench\n75x8\n80x6');
  await note.evaluate((element) => {
    const line = element.children[3].firstChild!;
    window.getSelection()!.setBaseAndExtent(line, 0, line, 0);
  });
  await note.press('Backspace');
  await expectNote(note, 'New day\nBench\n75x880x6');
  await note.press('ControlOrMeta+z');
  await expectNote(note, 'New day\nBench\n75x8\n80x6');
  await note.evaluate((element) => {
    const name = element.children[1].firstChild!;
    window.getSelection()!.setBaseAndExtent(name, 5, name, 0);
  });
  await page.keyboard.type('Squat');
  await expectNote(note, 'New day\nSquat\n75x8\n80x6');
  await note.evaluate((element) => {
    element.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    element.children[1].textContent = 'スクワット';
    element.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        isComposing: true,
        inputType: 'insertCompositionText',
      }),
    );
    element.dispatchEvent(
      new CompositionEvent('compositionend', { bubbles: true, data: 'スクワット' }),
    );
  });
  await expectNote(note, 'New day\nスクワット\n75x8\n80x6');
  await finish(page);
  await page.locator('.note-main').click();
  await expectNote(note, 'New day\nスクワット\n75x8\n80x6');
});

test('drafts have a separate yellow section with finish and confirmed delete actions', async ({
  page,
}, testInfo) => {
  await createTemplate(page);
  await page.getByRole('button', { name: /^Upper Day/ }).click();
  const note = page.getByRole('textbox', { name: 'Workout note' });
  await write(page, 'Current workout\nBench\n75x8');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  const active = page.getByRole('region', { name: 'In Progress', exact: true });
  await expect(active).toBeVisible();
  await expect(page.getByRole('searchbox')).toHaveCount(0);
  await expect(active.locator('.draft-row')).toHaveCSS('border-top-width', '2px');
  await expect(active.locator('.draft-row')).toHaveCSS('border-top-color', 'rgb(242, 198, 75)');
  await page.screenshot({ path: testInfo.outputPath('in-progress-home.png') });
  await active.getByRole('button', { name: 'Finish', exact: true }).click();
  await expect(active).toHaveCount(0);
  await expect(page.locator('.history-groups .note-list .note-row')).toHaveCount(1);
  await page.locator('.note-main').click();
  await expectNote(note, 'Current workout\nBench\n75x8\n');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Compose workout' }).click();
  await page.getByRole('button', { name: /^Upper Day/ }).click();
  await note.fill('Discard me\nPull up\n12');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await active.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Delete “Discard me”?');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(active).toBeVisible();
  await active.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(active).toHaveCount(0);
  await expect(page.locator('.note-main')).toHaveCount(1);
  await expect(page.locator('.note-main')).toContainText('Current workout');
});

test('menus dismiss outside or with Escape, and the backup reminder clears the footer on small screens', async ({
  page,
}, testInfo) => {
  await createTemplate(page);
  // The shared menu also appears in the template picker.
  const templateMenu = page.getByLabel('Options for Upper Day', { exact: true });
  await templateMenu.click();
  await expect(page.getByRole('button', { name: 'Edit', exact: true })).toBeVisible();
  await page.getByRole('heading', { name: 'Start Workout', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Edit', exact: true })).toBeHidden();
  for (let index = 0; index < 3; index++) {
    await page.getByRole('button', { name: /^Upper Day/ }).click();
    await page.getByRole('textbox', { name: 'Workout note' }).fill(`Day ${index + 1}\nBench\n75x8`);
    await finish(page);
    if (index < 2) await page.getByRole('button', { name: 'Compose workout' }).click();
  }
  const menu = page.getByLabel('Options for Day 3', { exact: true });
  await menu.click();
  await expect(page.locator('.overflow[open]')).toHaveCount(1);
  await page.getByRole('heading', { name: 'Workouts', exact: true }).click();
  await expect(page.locator('.overflow[open]')).toHaveCount(0);
  await menu.click();
  await menu.press('Escape');
  await expect(page.locator('.overflow[open]')).toHaveCount(0);
  await expect(menu).toBeFocused();
  await menu.click();
  await page.getByLabel('Options for Day 2', { exact: true }).click();
  await expect(page.locator('.overflow[open]')).toHaveCount(1);
  await expect(page.getByLabel('Options for Day 2', { exact: true }).locator('..')).toHaveAttribute(
    'open',
    '',
  );
  await page.getByRole('heading', { name: 'Workouts', exact: true }).click();
  await page.setViewportSize({ width: 320, height: 480 });
  await page.addStyleTag({ content: ':root { font-size: 20px; --safe-bottom: 34px; }' });
  const reminder = page.locator('.backup-reminder');
  await page.locator('.app-shell').evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await expect(reminder).toBeInViewport({ ratio: 1 });
  const reminderBounds = await reminder.boundingBox();
  const footerBounds = await page.locator('.history-footer').boundingBox();
  expect(reminderBounds!.y + reminderBounds!.height).toBeLessThanOrEqual(footerBounds!.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.screenshot({ path: testInfo.outputPath('backup-reminder-small-screen.png') });
  await reminder.getByRole('button', { name: 'Backup', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Export Backup', exact: true })).toBeVisible();
});

test('two-level editing keeps partial sets stable and uses Return and Backspace predictably', async ({
  page,
}, testInfo) => {
  await createTemplate(page);
  await page.getByRole('button', { name: /^Upper Day/ }).click();
  const note = page.getByRole('textbox', { name: 'Workout note' });
  await expect(note.locator('.note-line').nth(2)).toHaveClass(/note-exercise/);
  await note.fill('Day\nBench\n');
  await note.press('End');
  await page.keyboard.type('200');
  const set = note.locator('.note-line').nth(2);
  await expect(set).toHaveClass(/note-set/);
  const style = await set.evaluate((line) => ({
    font: getComputedStyle(line).fontSize,
    left: getComputedStyle(line).paddingLeft,
  }));
  await page.keyboard.type('x');
  await expect(set).toHaveClass(/note-set/);
  expect(
    await set.evaluate((line) => ({
      font: getComputedStyle(line).fontSize,
      left: getComputedStyle(line).paddingLeft,
    })),
  ).toEqual(style);
  await expect.poll(() => noteText(note)).toBe('Day\nBench\n  200x');
  await page.keyboard.type('3');
  await expect.poll(() => noteText(note)).toBe('Day\nBench\n  200x3');
  await page.keyboard.press('Enter');
  await expect.poll(() => noteText(note)).toBe('Day\nBench\n  200x3\n');
  await expect(note.locator('.note-line').nth(3)).toHaveClass(/note-exercise/);
  await page.keyboard.type('Curl');
  await page.keyboard.press('Enter');
  await expect.poll(() => noteText(note)).toBe('Day\nBench\n  200x3\nCurl\n  ');
  await expect(note.locator('.note-line').nth(4)).toHaveClass(/note-set/);
  await page.keyboard.press('Backspace');
  await expect.poll(() => noteText(note)).toBe('Day\nBench\n  200x3\nCurl\n');
  await expect(note.locator('.note-line').nth(4)).toHaveClass(/note-exercise/);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(note.locator('.note-line').nth(4)).toHaveClass(/note-set/);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(note.locator('.note-line').nth(4)).toHaveClass(/note-exercise/);
  await page.keyboard.type('Squat');
  await page.keyboard.press('Enter');
  await page.keyboard.type('100x5');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Weight:');
  await page.keyboard.press('Enter');
  await page.keyboard.type('180.5 lb');
  await expect
    .poll(() => noteText(note))
    .toBe('Day\nBench\n  200x3\nCurl\nSquat\n  100x5\nWeight:\n  180.5 lb');
  const positions = await note.locator('.note-set').evaluateAll((lines) =>
    lines
      .filter((line) => line.textContent!.trim())
      .map((line) => {
        const text = line.firstChild!;
        const prefix = /^\s*/.exec(text.textContent!)![0].length;
        const range = document.createRange();
        range.setStart(text, prefix);
        range.setEnd(text, prefix + 1);
        return range.getBoundingClientRect().left;
      }),
  );
  expect(Math.max(...positions) - Math.min(...positions)).toBeLessThan(0.5);
  const toolbar = page.locator('.workout-page .toolbar');
  await expect(toolbar.locator('.toolbar-title')).toHaveText(
    await page.evaluate(() =>
      new Date().toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' }),
    ),
  );
  await expect(page.locator('.session-date')).toHaveCount(0);
  const barBounds = await toolbar.boundingBox();
  const noteBounds = await note.boundingBox();
  expect(barBounds!.height).toBeLessThanOrEqual(44);
  expect(noteBounds!.y).toBeLessThanOrEqual(barBounds!.y + barBounds!.height + 1);
  await note.blur();
  await page.screenshot({ path: testInfo.outputPath('compact-workout-with-indent.png') });
  await finish(page);
  await expect(page.getByRole('region', { name: 'Trackers', exact: true })).toContainText(
    '180.5 lb',
  );
});

test('new sets reopen a completed workout while tracker measurements build an offline history', async ({
  page,
  context,
}, testInfo) => {
  await createTemplate(page);
  await page.getByRole('button', { name: /^Upper Day/ }).click();
  const note = page.getByRole('textbox', { name: 'Workout note' });
  await note.fill('Original day\nBench\n75x8');
  await finish(page);
  await page.locator('.note-main').click();
  await note.fill('Original day\nBench\n75x8\n  80x6');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  const active = page.getByRole('region', { name: 'In Progress', exact: true });
  await expect(active).toContainText('Original day');
  await active.getByRole('button', { name: 'Finish', exact: true }).click();
  await expect(active).toHaveCount(0);
  await page.locator('.note-main').click();
  await note.fill('Renamed day\nBench\n75x8\n  80x6\nWeight:\n  180 lb');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(active).toHaveCount(0);
  const tracker = page.getByRole('region', { name: 'Trackers', exact: true });
  await expect(tracker).toContainText('180 lb');
  await page.getByRole('button', { name: 'Compose workout' }).click();
  await page.getByRole('button', { name: /^Upper Day/ }).click();
  await note.fill('Next day\nWeight: 179.5 lb');
  await finish(page);
  await page.getByLabel('Weight measurement history').click();
  await expect(
    page.getByRole('list', { name: 'Weight measurements' }).getByRole('listitem'),
  ).toHaveCount(2);
  await expect(tracker).toContainText('179.5 lb');
  await expect(tracker).toContainText('180 lb');
  await page.screenshot({ path: testInfo.outputPath('measurement-history.png') });
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await page.reload();
  await expect(tracker).toContainText('179.5 lb');
  await context.setOffline(false);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true }),
  );
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export Backup', exact: true }).click();
  const download = await downloading;
  const backup = JSON.parse(await readFile((await download.path())!, 'utf8'));
  expect(backup.schemaVersion).toBe(3);
  expect(backup.measurements.map((reading: { value: number }) => reading.value).sort()).toEqual([
    179.5, 180,
  ]);
  expect(backup.setResults).toHaveLength(2);
});

test('template placeholders persist independently and empty-line carets use the matching text size', async ({
  page,
}, testInfo) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Start Workout', exact: true }).click();
  await page.getByRole('button', { name: 'New Workout', exact: true }).click();
  const note = page.getByRole('textbox', { name: 'Workout template' });
  const samples = page.locator('.note-placeholder-line');
  await expect(samples).toHaveText(['Workout name', 'Exercise 1', 'Exercise 2']);
  await expect(note.locator('.note-line').first()).toHaveCSS('font-size', '32px');
  const caretKind = () =>
    page.evaluate(() => {
      const node = window.getSelection()?.focusNode;
      return (node instanceof Element ? node : node?.parentElement)
        ?.closest('.note-line')
        ?.getAttribute('data-kind');
    });
  await expect.poll(caretKind).toBe('title');
  await page.keyboard.type('My day');
  await expect(samples).toHaveText(['Exercise 1', 'Exercise 2']);
  await page.keyboard.press('Enter');
  await expect.poll(caretKind).toBe('exercise');
  await expect(note.locator('.note-line').nth(1)).toHaveCSS('font-size', '20px');
  await page.screenshot({
    path: testInfo.outputPath('title-with-exercise-placeholders.png'),
    caret: 'initial',
  });
  await page.keyboard.type('Bench');
  await expect(samples).toHaveText(['Exercise 2']);
  await page.keyboard.press('Enter');
  await expect.poll(caretKind).toBe('set');
  await expect(note.locator('.note-line').nth(2)).toHaveCSS('font-size', '18px');
  await expect(samples).toHaveText(['Exercise 2']);
  await samples.click();
  await expect.poll(caretKind).toBe('exercise');
  await page.keyboard.type('Squat');
  await expect(samples).toHaveCount(0);
  await page.keyboard.press('Enter');
  await page.keyboard.type('100x5');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: /^My day/ })).toBeVisible();
});

test('adding an exercise between existing exercises preserves their sets and history identities', async ({
  page,
}, testInfo) => {
  await createTemplate(page);
  await page.getByRole('button', { name: /^Upper Day/ }).click();
  const note = page.getByRole('textbox', { name: 'Workout note' });
  await note.fill('Day\nBench\n  200x3\nCurl\n  15');
  await finish(page);
  const read = () =>
    page.evaluate(async () => {
      const opening = indexedDB.open('liftnote');
      const database = await new Promise<IDBDatabase>((resolve) => {
        opening.onsuccess = () => resolve(opening.result);
      });
      const rows: Record<
        string,
        { id: string; displayNameSnapshot?: string; exerciseResultId?: string; rawEntry?: string }[]
      > = {};
      for (const name of ['exerciseResults', 'setResults']) {
        const request = database.transaction(name).objectStore(name).getAll();
        rows[name] = await new Promise((resolve) => {
          request.onsuccess = () => resolve(request.result);
        });
      }
      database.close();
      return rows;
    });
  const before = await read();
  await page.locator('.note-main').click();
  await note.evaluate((element) => {
    const label = element.children[3].firstChild!;
    window.getSelection()!.setBaseAndExtent(label, 0, label, 0);
  });
  await page.keyboard.press('Enter');
  await expect(note.locator('.note-line').nth(4)).toHaveClass(/note-exercise/);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.type('Squat');
  await page.keyboard.press('Enter');
  await page.keyboard.type('100x5');
  await expect.poll(() => noteText(note)).toBe('Day\nBench\n  200x3\nSquat\n  100x5\nCurl\n  15');
  await page.screenshot({
    path: testInfo.outputPath('inserted-exercise-with-one-set-indent.png'),
    caret: 'initial',
  });
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  const after = await read();
  const names = new Map(
    after.exerciseResults.map((exercise) => [exercise.id, exercise.displayNameSnapshot]),
  );
  expect(
    after.setResults.map((set) => [names.get(set.exerciseResultId!), set.rawEntry]).sort(),
  ).toEqual([
    ['Bench', '200x3'],
    ['Curl', '0x15'],
    ['Squat', '100x5'],
  ]);
  for (const old of before.exerciseResults)
    expect(after.exerciseResults).toContainEqual(
      expect.objectContaining({ id: old.id, displayNameSnapshot: old.displayNameSnapshot }),
    );
  for (const old of before.setResults)
    expect(after.setResults).toContainEqual(
      expect.objectContaining({
        id: old.id,
        exerciseResultId: old.exerciseResultId,
        rawEntry: old.rawEntry,
      }),
    );
  const active = page.getByRole('region', { name: 'In Progress', exact: true });
  await active.getByRole('button', { name: 'Delete', exact: true }).click();
  const buttons = page.getByRole('dialog').locator('.dialog-actions button');
  await expect(buttons).toHaveCount(2);
  for (const button of await buttons.all()) {
    await expect(button).toHaveCSS('border-top-width', '1px');
    await expect(button).toHaveCSS('border-top-color', 'rgb(102, 102, 96)');
  }
  const cancel = page.getByRole('button', { name: 'Cancel', exact: true });
  await cancel.focus();
  await expect(cancel).toHaveCSS('outline-style', 'none');
  await page
    .getByRole('dialog')
    .screenshot({ path: testInfo.outputPath('delete-confirmation-light.png') });
  await page.emulateMedia({ colorScheme: 'dark' });
  for (const button of await buttons.all())
    await expect(button).toHaveCSS('border-top-color', 'rgb(146, 146, 138)');
  await expect(cancel).toHaveCSS('outline-style', 'none');
  await page
    .getByRole('dialog')
    .screenshot({ path: testInfo.outputPath('delete-confirmation-dark.png') });
  await page.emulateMedia({ colorScheme: 'light' });
  await cancel.click();
  await active.locator('.note-main').click();
  await expect.poll(() => noteText(note)).toBe('Day\nBench\n  200x3\nSquat\n  100x5\nCurl\n  15');
});

test('new-exercise sample sets are display-only and disappear when real sets are typed', async ({
  page,
}) => {
  await createTemplate(page);
  await page.getByRole('button', { name: /^Upper Day/ }).click();
  const note = page.getByRole('textbox', { name: 'Workout note' });
  await expect(note.locator('.note-example[data-ghost="999x9"]')).toHaveCount(2);
  expect(await noteText(note)).not.toContain('999x9');
  await finish(page);
  const stored = await page.evaluate(async () => {
    const opening = indexedDB.open('liftnote');
    const database = await new Promise<IDBDatabase>((resolve) => {
      opening.onsuccess = () => resolve(opening.result);
    });
    const request = database.transaction('setResults').objectStore('setResults').count();
    const count = await new Promise<number>((resolve) => {
      request.onsuccess = () => resolve(request.result);
    });
    database.close();
    return count;
  });
  expect(stored).toBe(0);
  await page.locator('.note-main').click();
  await expect(note.locator('.note-example')).toHaveCount(2);
  await note.locator('.note-line').nth(2).click();
  await page.keyboard.type('80x8');
  await expect(note.locator('.note-example')).toHaveCount(1);
  expect(await noteText(note)).not.toContain('999x9');
  await expectNote(note, /80x8/);
});
