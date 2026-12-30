import { test, expect } from '@playwright/test';
test('borderless notes at iPhone widths in both appearances and with enlarged text', async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('./');
  await page.getByRole('button', { name: 'Start Workout', exact: true }).click();
  await page.getByRole('button', { name: 'New Workout', exact: true }).click();
  await page.screenshot({
    path: testInfo.outputPath('template-placeholder-dark.png'),
    fullPage: true,
  });
  await page.getByRole('textbox').fill('Upper Day\nIncline db bench 2\nPull up\nCurl');
  await page.screenshot({ path: testInfo.outputPath('template-dark.png'), fullPage: true });
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: /^Upper Day/ }).click();
  const note = page.getByRole('textbox', { name: 'Workout note' });
  await page.screenshot({ path: testInfo.outputPath('sample-sets-dark.png'), fullPage: true });
  await note.fill('Upper Day\n\nIncline db bench 2\n75x8\n77.5x7\n\nPull up\n15\n\nCurl\n');
  await note.blur();
  await page.screenshot({ path: testInfo.outputPath('note-dark.png'), fullPage: true });
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.getByRole('button', { name: 'Compose workout' }).click();
  await page.getByRole('button', { name: /^Upper Day/ }).click();
  await expect(page.locator('[data-ghost="75x8"]')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('ghost-dark.png'), fullPage: true });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 320, height: 700 });
  await page.addStyleTag({ content: ':root { font-size: 20px; }' });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBeTruthy();
  await page.screenshot({
    path: testInfo.outputPath('ghost-light-large-text.png'),
    fullPage: true,
  });
});
