import { db } from '../db/database';
import { matchNoteExercises, parseWorkoutNote } from './workoutNote';
import type { ExerciseResult, SetResult } from '../db/schema';

export async function saveWorkoutNote(sessionId: string, text: string) {
  const parsed = parseWorkoutNote(text);
  await db.transaction('rw', db.sessions, db.exerciseResults, db.setResults, async () => {
    const session = await db.sessions.get(sessionId);
    if (!session) throw new Error('This workout is no longer available.');
    const previous = await db.exerciseResults.where('sessionId').equals(sessionId).toArray();
    const previousSets = await db.setResults.where('sessionId').equals(sessionId).toArray();
    const matches = matchNoteExercises(parsed.exercises, previous);
    const exercises: ExerciseResult[] = [];
    const sets: SetResult[] = [];
    parsed.exercises.forEach((exercise, index) => {
      const old = matches[index];
      const id = old?.id ?? crypto.randomUUID();
      exercises.push({
        id,
        sessionId,
        templateExerciseId: old?.templateExerciseId ?? null,
        displayNameSnapshot: exercise.displayName,
        normalizedNameSnapshot: exercise.normalizedName,
        plannedSetCount: exercise.plannedSetCount,
        orderIndex: exercise.orderIndex,
      });
      exercise.sets.forEach((set) => {
        const oldSet = previousSets.find(
          (s) => s.exerciseResultId === id && s.setIndex === set.setIndex,
        );
        sets.push({
          ...set.entry,
          id: oldSet?.id ?? crypto.randomUUID(),
          sessionId,
          exerciseResultId: id,
          setIndex: set.setIndex,
          completedAt:
            oldSet?.rawEntry === set.entry.rawEntry ? oldSet.completedAt : new Date().toISOString(),
        });
      });
    });
    await db.sessions.update(sessionId, { noteText: text, titleSnapshot: parsed.title });
    await db.setResults.where('sessionId').equals(sessionId).delete();
    await db.exerciseResults.where('sessionId').equals(sessionId).delete();
    await db.exerciseResults.bulkPut(exercises);
    await db.setResults.bulkPut(sets);
  });
}
