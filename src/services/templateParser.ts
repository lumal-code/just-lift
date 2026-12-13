import type { TemplateExercise } from '../db/schema';
export function normalizeName(name: string) {
  return name
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.,'\-]/g, '');
}
export type ParsedExercise = {
  displayName: string;
  normalizedName: string;
  setCount: number;
  orderIndex: number;
};
export function parseTemplate(raw: string): { title: string; exercises: ParsedExercise[] } {
  const lines = raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((text, i) => ({ text: text.trim(), line: i + 1 }))
    .filter((x) => x.text);
  if (!lines.length) throw new Error('Add a workout title on the first line.');
  const exercises = lines.slice(1).map(({ text, line }, orderIndex) => {
    const match = /^(.+?)\s+(\d+)\s+sets?$/i.exec(text);
    if (!match) throw new Error(`Line ${line}: end the exercise with a count, like “3 sets”.`);
    const setCount = Number(match[2]);
    if (setCount < 1 || setCount > 20) throw new Error(`Line ${line}: use 1 through 20 sets.`);
    return {
      displayName: match[1].trim(),
      normalizedName: normalizeName(match[1]),
      setCount,
      orderIndex,
    };
  });
  if (!exercises.length) throw new Error('Add at least one exercise below the title.');
  return { title: lines[0].text, exercises };
}
export function reconcileExercises(
  templateId: string,
  parsed: ParsedExercise[],
  previous: TemplateExercise[],
): TemplateExercise[] {
  const remaining = [...previous].sort((a, b) => a.orderIndex - b.orderIndex);
  return parsed.map((exercise) => {
    const index = remaining.findIndex((old) => old.normalizedName === exercise.normalizedName);
    const old = index < 0 ? undefined : remaining.splice(index, 1)[0];
    return { ...exercise, templateId, id: old?.id ?? crypto.randomUUID() };
  });
}
