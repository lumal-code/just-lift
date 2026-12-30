import type { ExerciseResult, Measurement, SetResult, WorkoutSession } from '../db/schema';
import { matchNoteExercises, parseWorkoutNote } from './workoutNote';

export function noteRecords(
  session: WorkoutSession,
  text: string,
  previous: ExerciseResult[],
  previousSets: SetResult[],
  previousMeasurements: Measurement[],
  now: string,
) {
  const parsed = parseWorkoutNote(text);
  const matches = matchNoteExercises(parsed.exercises, previous);
  const exercises: ExerciseResult[] = [];
  const sets: SetResult[] = [];
  parsed.exercises.forEach((exercise, index) => {
    const old = matches[index];
    const id = old?.id ?? crypto.randomUUID();
    exercises.push({
      id,
      sessionId: session.id,
      templateExerciseId: old?.templateExerciseId ?? null,
      displayNameSnapshot: exercise.displayName,
      normalizedNameSnapshot: exercise.normalizedName,
      plannedSetCount: exercise.plannedSetCount,
      orderIndex: exercise.orderIndex,
    });
    exercise.sets.forEach((set) => {
      const oldSet = previousSets.find(
        (value) => value.exerciseResultId === id && value.setIndex === set.setIndex,
      );
      sets.push({
        ...set.entry,
        id: oldSet?.id ?? crypto.randomUUID(),
        sessionId: session.id,
        exerciseResultId: id,
        setIndex: set.setIndex,
        completedAt: oldSet?.rawEntry === set.entry.rawEntry ? oldSet.completedAt : now,
      });
    });
  });
  const measurements: Measurement[] = parsed.trackers.flatMap((tracker, trackerIndex) =>
    tracker.readings.map((reading, readingIndex) => {
      const old = previousMeasurements.find(
        (value) =>
          value.trackerIndex === trackerIndex &&
          value.readingIndex === readingIndex &&
          value.normalizedName === tracker.normalizedName,
      );
      return {
        id: old?.id ?? crypto.randomUUID(),
        sessionId: session.id,
        name: tracker.name,
        normalizedName: tracker.normalizedName,
        trackerIndex,
        readingIndex,
        value: reading.value,
        valueText: reading.valueText,
        unit: reading.unit,
        recordedAt: session.startedAt,
      };
    }),
  );
  const changedSets = sets.some(
    (set) =>
      !previousSets.some(
        (old) =>
          old.exerciseResultId === set.exerciseResultId &&
          old.setIndex === set.setIndex &&
          old.rawEntry === set.rawEntry,
      ),
  );
  return { parsed, exercises, sets, measurements, changedSets };
}
