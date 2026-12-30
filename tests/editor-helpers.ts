import { expect, type Locator } from '@playwright/test';
export const noteText = (note: Locator) =>
  note.evaluate((element) =>
    Array.from(element.children)
      .map((line) => line.textContent ?? '')
      .join('\n'),
  );
export async function expectNote(note: Locator, value: string | RegExp) {
  // Content assertions ignore the editor's explicit two-space set indentation.
  const content = async () => (await noteText(note)).replace(/^ {2}/gm, '');
  if (typeof value === 'string') await expect.poll(content).toBe(value.replace(/^ {2}/gm, ''));
  else await expect.poll(content).toMatch(value);
}
