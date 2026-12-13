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
  const find = (byId: boolean) => {
    for (const s of prior) {
      const result = data.exerciseResults
        .filter((e) => e.sessionId === s.id)
        .sort((a, b) => a.orderIndex - b.orderIndex)
        .find((e) =>
          byId
            ? e.templateExerciseId === exercise.templateExerciseId
            : e.normalizedNameSnapshot === exercise.normalizedNameSnapshot,
        );
      if (result) return result;
    }
  };
  const result = (exercise.templateExerciseId ? find(true) : undefined) ?? find(false);
  return Object.fromEntries(
    data.setResults
      .filter((s) => s.exerciseResultId === result?.id)
      .map((s) => [s.setIndex, s.rawEntry]),
  );
}
