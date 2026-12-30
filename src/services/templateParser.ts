import type { TemplateExercise } from '../db/schema';
import { parseWorkoutNote } from './workoutNote';
export { normalizeName } from './exerciseLabel';
export type ParsedExercise = {
  displayName: string;
  normalizedName: string;
  setCount: number;
  orderIndex: number;
};
export function parseTemplate(
  raw: string,
  legacy = false,
): { title: string; exercises: ParsedExercise[] } {
  if (!raw.trim()) throw new Error('Add a workout title on the first line.');
  const parsed = parseWorkoutNote(raw, legacy);
  return {
    title: parsed.title,
    exercises: parsed.exercises.map((exercise) => ({
      displayName: exercise.displayName,
      normalizedName: exercise.normalizedName,
      setCount: exercise.plannedSetCount,
      orderIndex: exercise.orderIndex,
    })),
  };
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
