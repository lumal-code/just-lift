import Dexie, { type Table } from 'dexie';
import type {
  Dataset,
  WorkoutTemplate,
  TemplateExercise,
  WorkoutSession,
  ExerciseResult,
  SetResult,
  Measurement,
} from './schema';
import { versionOneStores, versionThreeStores } from './migrations';
import { upgradeDataset } from '../services/upgradeDataset';
import { renderWorkoutNote } from '../services/workoutNote';

export class LiftDatabase extends Dexie {
  templates!: Table<WorkoutTemplate>;
  templateExercises!: Table<TemplateExercise>;
  sessions!: Table<WorkoutSession>;
  exerciseResults!: Table<ExerciseResult>;
  setResults!: Table<SetResult>;
  measurements!: Table<Measurement>;
  constructor(name = 'liftnote') {
    super(name);
    this.version(1).stores(versionOneStores);
    this.version(2)
      .stores(versionOneStores)
      .upgrade(async (transaction) => {
        const sessions = await transaction.table<WorkoutSession>('sessions').toArray();
        const exercises = await transaction.table<ExerciseResult>('exerciseResults').toArray();
        const sets = await transaction.table<SetResult>('setResults').toArray();
        for (const session of sessions) {
          await transaction.table('sessions').update(session.id, {
            noteText: renderWorkoutNote(
              session,
              exercises.filter((e) => e.sessionId === session.id),
              sets.filter((s) => s.sessionId === session.id),
            ),
          });
        }
      });
    this.version(3)
      .stores(versionThreeStores)
      .upgrade(async (transaction) => {
        const data = {} as Dataset;
        for (const name of Object.keys(versionThreeStores) as (keyof Dataset)[])
          Object.assign(data, { [name]: await transaction.table(name).toArray() });
        const upgraded = upgradeDataset(data);
        for (const name of [
          'templateExercises',
          'exerciseResults',
          'setResults',
          'measurements',
        ] as const) {
          await transaction.table(name).clear();
          await transaction.table(name).bulkPut(upgraded[name]);
        }
      });
  }
}
export const db = new LiftDatabase();
export async function readDataset(database = db): Promise<Dataset> {
  return database.transaction('r', database.tables, async () => ({
    templates: await database.templates.toArray(),
    templateExercises: await database.templateExercises.toArray(),
    sessions: await database.sessions.toArray(),
    exerciseResults: await database.exerciseResults.toArray(),
    setResults: await database.setResults.toArray(),
    measurements: await database.measurements.toArray(),
  }));
}
export async function deleteSession(id: string, database = db) {
  await database.transaction(
    'rw',
    database.sessions,
    database.exerciseResults,
    database.setResults,
    database.measurements,
    async () => {
      await database.setResults.where('sessionId').equals(id).delete();
      await database.exerciseResults.where('sessionId').equals(id).delete();
      await database.measurements.where('sessionId').equals(id).delete();
      await database.sessions.delete(id);
    },
  );
}
