import { test, expect } from '@playwright/test';
test('all primary views at iPhone widths, both appearances, and enlarged text', async ({
  page,
}, testInfo) => {
  const capture = async (name: string) => {
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBeTruthy();
    await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true });
  };
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('./');
  await expect(page.getByText('No workouts yet')).toBeVisible();
  await capture('01-empty-dark');
  await page.getByRole('button', { name: 'Start Workout', exact: true }).click();
  await page.getByRole('button', { name: 'New Workout', exact: true }).click();
  await page
    .getByRole('textbox')
    .fill(
      'Upper Day\nDb incline bench 3 sets\nPull up 3 sets\nOverhead tricep extension 2 sets\nLateral raise 3 sets\nMachine row 2 sets\nShoulder press machine 2 sets\nPec deck 3 sets\nReverse fly 2 sets\nCurl 2 sets',
    );
  await capture('02-editor-dark');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Start Workout', exact: true })).toBeVisible();
  await capture('03-picker-dark');
  await page.getByRole('button', { name: /^Upper Day/ }).click();
  const first = page.getByRole('textbox', { name: 'Db incline bench, set 1', exact: true });
  await first.fill('75x8');
  await first.press('Enter');
  await capture('04-active-dark');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.getByRole('button', { name: 'Finish Anyway' }).click();
  await expect(page.getByRole('heading', { name: 'Workouts', exact: true })).toBeVisible();
  await capture('05-history-dark');
  await page.getByRole('button', { name: /^Upper Day/ }).click();
  await expect(page.getByRole('button', { name: 'Edit', exact: true })).toBeVisible();
  await capture('06-detail-dark');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your notebook.' })).toBeVisible();
  await capture('07-settings-dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await capture('08-settings-light');
  await page.setViewportSize({ width: 320, height: 700 });
  await page.addStyleTag({ content: ':root { font-size: 20px; }' });
  await capture('09-settings-small-large-text');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await capture('10-history-small-large-text');
  await page.getByRole('button', { name: /^Upper Day/ }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await capture('11-edit-small-large-text');
});
