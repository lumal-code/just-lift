import { db } from '../db/database';
import type { WorkoutTemplate, WorkoutSession, ExerciseResult, SetResult } from '../db/schema';
import { parseTemplate, reconcileExercises } from './templateParser';
import { parseWorkoutNote, startWorkoutNote } from './workoutNote';
export async function saveTemplate(rawText: string, existing?: WorkoutTemplate) {
  const parsed = parseTemplate(rawText);
  const now = new Date().toISOString();
  const template: WorkoutTemplate = {
    id: existing?.id ?? crypto.randomUUID(),
    createdAt: now,
    lastUsedAt: null,
    isArchived: false,
    ...existing,
    title: parsed.title,
    rawText,
    updatedAt: now,
  };
  await db.transaction('rw', db.templates, db.templateExercises, async () => {
    const old = await db.templateExercises.where('templateId').equals(template.id).toArray();
    const exercises = reconcileExercises(template.id, parsed.exercises, old);
    await db.templates.put(template);
    await db.templateExercises.where('templateId').equals(template.id).delete();
    await db.templateExercises.bulkPut(exercises);
  });
  return template;
}
export async function startSession(template: WorkoutTemplate) {
  return db.transaction(
    'rw',
    db.templates,
    db.templateExercises,
    db.sessions,
    db.exerciseResults,
    db.setResults,
    async () => {
      const source = await db.templates.get(template.id);
      if (!source || source.isArchived)
        throw new Error('This template is unavailable. Return to your templates and try again.');
      const session: WorkoutSession = {
        id: crypto.randomUUID(),
        templateId: source.id,
        titleSnapshot: source.title,
        templateTextSnapshot: source.rawText,
        startedAt: new Date().toISOString(),
        finishedAt: null,
        status: 'draft',
      };
      const exercises = await db.templateExercises
        .where('templateId')
        .equals(template.id)
        .toArray();
      const results: ExerciseResult[] = exercises.map((e) => ({
        id: crypto.randomUUID(),
        sessionId: session.id,
        templateExerciseId: e.id,
        displayNameSnapshot: e.displayName,
        normalizedNameSnapshot: e.normalizedName,
        plannedSetCount: e.setCount,
        orderIndex: e.orderIndex,
      }));
      session.noteText = startWorkoutNote(source.rawText);
      const parsed = parseWorkoutNote(session.noteText);
      const sets: SetResult[] = parsed.exercises.flatMap((exercise) =>
        exercise.sets.map((set) => ({
          ...set.entry,
          id: crypto.randomUUID(),
          sessionId: session.id,
          exerciseResultId: results.find((result) => result.orderIndex === exercise.orderIndex)!.id,
          setIndex: set.setIndex,
          completedAt: session.startedAt,
        })),
      );

      await db.sessions.add(session);
      await db.exerciseResults.bulkAdd(results);
      await db.setResults.bulkAdd(sets);
      await db.templates.update(template.id, { lastUsedAt: session.startedAt });
      return session;
    },
  );
}
