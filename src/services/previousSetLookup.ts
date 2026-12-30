import type { Dataset, ExerciseResult, WorkoutSession } from '../db/schema';
export function previousSets(
  data: Dataset,
  session: WorkoutSession,
  exercise: ExerciseResult,
): Record<number, string> {
  const prior = data.sessions
    .filter(
      (s) => s.status === 'completed' && s.id !== session.id && s.startedAt < session.startedAt,
    )
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const collect = (byId: boolean) => {
    const values: Record<number, string> = {};
    let matched = false;
    for (const s of prior) {
      const result = data.exerciseResults
        .filter((e) => e.sessionId === s.id)
        .sort((a, b) => a.orderIndex - b.orderIndex)
        .find((e) =>
          byId
            ? e.templateExerciseId === exercise.templateExerciseId
            : e.normalizedNameSnapshot === exercise.normalizedNameSnapshot,
        );
      if (!result) continue;
      matched = true;
      for (const set of data.setResults.filter((set) => set.exerciseResultId === result.id)) {
        if (values[set.setIndex] === undefined && set.rawEntry.trim())
          values[set.setIndex] = set.rawEntry;
      }
    }
    return matched ? values : undefined;
  };
  return (exercise.templateExerciseId ? collect(true) : undefined) ?? collect(false) ?? {};
}
