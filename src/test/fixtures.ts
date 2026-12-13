import { emptyDataset, type Dataset } from '../db/schema';
export const upperDay = `Upper Day
Db incline bench 3 sets
Pull up 3 sets
Overhead tricep extension 2 sets
Lateral raise 3 sets
Machine row 2 sets
Shoulder press machine 2 sets
Pec deck 3 sets
Reverse fly 2 sets
Curl 2 sets`;
export const ID = {
  template: '10000000-0000-4000-8000-000000000001',
  templateExercise: '20000000-0000-4000-8000-000000000001',
  session: '30000000-0000-4000-8000-000000000001',
  exercise: '40000000-0000-4000-8000-000000000001',
  set: '50000000-0000-4000-8000-000000000001',
};
export function fixture(): Dataset {
  const data = emptyDataset();
  const date = '2026-12-10T10:00:00.000Z';
  data.templates.push({
    id: ID.template,
    title: 'Upper Day',
    rawText: 'Upper Day\nBench 3 sets',
    createdAt: date,
    updatedAt: date,
    lastUsedAt: date,
    isArchived: false,
  });
  data.templateExercises.push({
    id: ID.templateExercise,
    templateId: ID.template,
    displayName: 'Bench',
    normalizedName: 'bench',
    setCount: 3,
    orderIndex: 0,
  });
  data.sessions.push({
    id: ID.session,
    templateId: ID.template,
    titleSnapshot: 'Upper Day',
    templateTextSnapshot: data.templates[0].rawText,
    startedAt: date,
    finishedAt: date,
    status: 'completed',
  });
  data.exerciseResults.push({
    id: ID.exercise,
    sessionId: ID.session,
    templateExerciseId: ID.templateExercise,
    displayNameSnapshot: 'Bench',
    normalizedNameSnapshot: 'bench',
    plannedSetCount: 3,
    orderIndex: 0,
  });
  data.setResults.push({
    id: ID.set,
    exerciseResultId: ID.exercise,
    sessionId: ID.session,
    setIndex: 0,
    rawEntry: '75x8',
    weightText: '75',
    weightValue: 75,
    reps: 8,
    completedAt: date,
  });
  return data;
}
