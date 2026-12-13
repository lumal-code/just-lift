import Dexie, { type Table } from 'dexie';
import type {
  Dataset,
  WorkoutTemplate,
  TemplateExercise,
  WorkoutSession,
  ExerciseResult,
  SetResult,
} from './schema';
import { versionOneStores } from './migrations';

export class LiftDatabase extends Dexie {
  templates!: Table<WorkoutTemplate>;
  templateExercises!: Table<TemplateExercise>;
  sessions!: Table<WorkoutSession>;
  exerciseResults!: Table<ExerciseResult>;
  setResults!: Table<SetResult>;
  constructor(name = 'liftnote') {
    super(name);
    this.version(1).stores(versionOneStores);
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
  }));
}
export async function deleteSession(id: string, database = db) {
  await database.transaction(
    'rw',
    database.sessions,
    database.exerciseResults,
    database.setResults,
    async () => {
      await database.setResults.where('sessionId').equals(id).delete();
      await database.exerciseResults.where('sessionId').equals(id).delete();
      await database.sessions.delete(id);
    },
  );
}
