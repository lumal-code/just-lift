import { db, readDataset } from '../db/database';
import type { WorkoutTemplate, WorkoutSession, ExerciseResult, SetResult } from '../db/schema';
import { noteRecords } from './noteRecords';
import { parseTemplate, reconcileExercises } from './templateParser';
import {
  noteExpectations,
  parseWorkoutNote,
  revealSetLines,
  startWorkoutNote,
} from './workoutNote';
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
export async function finishSession(sessionId: string) {
  await db.transaction('rw', db.sessions, async () => {
    const session = await db.sessions.get(sessionId);
    if (!session) throw new Error('This workout is no longer available.');
    if (session.status === 'draft')
      await db.sessions.update(sessionId, {
        status: 'completed',
        finishedAt: new Date().toISOString(),
      });
  });
}
export async function startSession(template: WorkoutTemplate): Promise<WorkoutSession> {
  return db.transaction(
    'rw',
    [
      db.templates,
      db.templateExercises,
      db.sessions,
      db.exerciseResults,
      db.setResults,
      db.measurements,
    ],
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
      for (const result of results)
        result.plannedSetCount = parsed.exercises[result.orderIndex].plannedSetCount;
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
      const measurements = noteRecords(
        session,
        session.noteText,
        results,
        sets,
        [],
        session.startedAt,
      ).measurements;
      await db.measurements.bulkAdd(measurements);
      session.noteText = revealSetLines(
        session.noteText,
        noteExpectations(await readDataset(), session, session.noteText),
        undefined,
        true,
      ).text;
      await db.sessions.update(session.id, { noteText: session.noteText });
      await db.templates.update(template.id, { lastUsedAt: session.startedAt });
      return session;
    },
  );
}
