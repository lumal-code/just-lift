import Dexie from 'dexie';
import { afterEach, expect, it } from 'vitest';
import { LiftDatabase, deleteSession, readDataset } from './database';
import { createBackup, replaceBackup, validateBackup } from '../services/backupService';
import { SCHEMA_VERSION, versionOneStores } from './migrations';
import { fixture } from '../test/fixtures';
const databases: LiftDatabase[] = [];
function testDb() {
  const db = new LiftDatabase(crypto.randomUUID());
  databases.push(db);
  return db;
}
afterEach(async () => {
  for (const db of databases.splice(0)) await db.delete();
});
const backup = () => ({
  schemaVersion: SCHEMA_VERSION,
  exportedAt: new Date().toISOString(),
  ...fixture(),
});
it('round trips all values and IDs through JSON and IndexedDB', async () => {
  const db = testDb();
  const original = backup();
  await replaceBackup(JSON.parse(JSON.stringify(original)), db);
  expect(await readDataset(db)).toEqual(fixture());
  expect(validateBackup(await createBackup(db)).setResults).toEqual(original.setResults);
});
it('rejects corrupt and future data without mutation', async () => {
  const db = testDb();
  await replaceBackup(backup(), db);
  const original = await readDataset(db);
  const invalid = [
    null,
    {},
    { ...backup(), schemaVersion: 999 },
    { ...backup(), setResults: [{ ...fixture().setResults[0], sessionId: crypto.randomUUID() }] },
    { ...backup(), setResults: [{ ...fixture().setResults[0], reps: 0 }] },
    { ...backup(), templates: [{ ...fixture().templates[0], createdAt: 'invalid' }] },
  ];
  for (const bad of invalid) {
    await expect(replaceBackup(bad, db)).rejects.toThrow();
    expect(await readDataset(db)).toEqual(original);
  }
});
it('rolls back a failed import transaction', async () => {
  const db = testDb();
  await replaceBackup(backup(), db);
  const hook = () => {
    throw new Error('Simulated write failure');
  };
  db.setResults.hook('creating', hook);
  await expect(
    replaceBackup(
      {
        ...backup(),
        templates: [
          { ...fixture().templates[0], title: 'Replacement', rawText: 'Replacement\nBench 3 sets' },
        ],
      },
      db,
    ),
  ).rejects.toThrow('Simulated');
  db.setResults.hook('creating').unsubscribe(hook);
  expect(await readDataset(db)).toEqual(fixture());
});
it('cascade deletion removes only the selected session', async () => {
  const db = testDb();
  await replaceBackup(backup(), db);
  const second = { ...fixture().sessions[0], id: crypto.randomUUID() };
  await db.sessions.add(second);
  await deleteSession(fixture().sessions[0].id, db);
  expect(await db.sessions.toArray()).toEqual([second]);
  expect(await db.exerciseResults.count()).toBe(0);
  expect(await db.setResults.count()).toBe(0);
  expect(await db.templates.count()).toBe(1);
});
it('opens the initial schema fixture without changing its data', async () => {
  const db = testDb();
  const legacy = new Dexie(db.name);
  legacy.version(1).stores(versionOneStores);
  await legacy.open();
  for (const [table, rows] of Object.entries(fixture()))
    if (table !== 'measurements') await legacy.table(table).bulkAdd(rows);
  legacy.close();
  await db.open();
  expect(await db.templates.toArray()).toEqual(fixture().templates);
  expect(db.verno).toBe(3);
  expect((await db.sessions.toArray())[0]).toMatchObject({
    ...fixture().sessions[0],
    noteText: 'Upper Day\n\nBench 3\n75x8\n',
  });
  expect(await db.setResults.toArray()).toEqual(fixture().setResults);
});

it('upgrades schema 2 notes to tracker records while preserving notes, sets, and completion dates', async () => {
  const db = testDb();
  const legacy = new Dexie(db.name);
  legacy.version(2).stores(versionOneStores);
  await legacy.open();
  const data = fixture();
  const text = 'Upper Day\nBench 3\n75x8\nWeight:\n180 lb';
  data.sessions[0].noteText = text;
  data.exerciseResults.push(
    {
      ...data.exerciseResults[0],
      id: crypto.randomUUID(),
      templateExerciseId: null,
      displayNameSnapshot: 'Weight:',
      normalizedNameSnapshot: 'weight:',
      plannedSetCount: 1,
      orderIndex: 1,
    },
    {
      ...data.exerciseResults[0],
      id: crypto.randomUUID(),
      templateExerciseId: null,
      displayNameSnapshot: '180 lb',
      normalizedNameSnapshot: '180 lb',
      plannedSetCount: 1,
      orderIndex: 2,
    },
  );
  for (const [name, rows] of Object.entries(data))
    if (name !== 'measurements') await legacy.table(name).bulkAdd(rows);
  legacy.close();
  await db.open();
  expect(db.verno).toBe(3);
  expect((await db.sessions.toArray())[0]).toEqual(data.sessions[0]);
  expect(await db.setResults.toArray()).toEqual(data.setResults);
  expect((await db.exerciseResults.toArray()).map((exercise) => exercise.id)).toEqual([
    data.exerciseResults[0].id,
  ]);
  expect(await db.measurements.toArray()).toMatchObject([
    { name: 'Weight', value: 180, unit: 'lb', recordedAt: data.sessions[0].startedAt },
  ]);
  expect(validateBackup(await createBackup(db))).toBeTruthy();
  await deleteSession(data.sessions[0].id, db);
  expect(await db.measurements.count()).toBe(0);
});
it('imports schema 2 backups using the original parser before upgrading tracker projections', async () => {
  const db = testDb();
  const data = fixture();
  data.sessions[0].noteText = 'Upper Day\nBench 3\n75x8\nWeight: 180 lb';
  data.exerciseResults.push({
    ...data.exerciseResults[0],
    id: crypto.randomUUID(),
    templateExerciseId: null,
    displayNameSnapshot: 'Weight: 180 lb',
    normalizedNameSnapshot: 'weight: 180 lb',
    plannedSetCount: 1,
    orderIndex: 1,
  });
  const value = { ...data, schemaVersion: 2, exportedAt: new Date().toISOString() };
  expect(validateBackup(value)).toBeTruthy();
  await replaceBackup(value, db);
  expect((await db.sessions.toArray())[0]).toEqual(data.sessions[0]);
  expect(await db.measurements.toArray()).toMatchObject([
    { name: 'Weight', value: 180, unit: 'lb' },
  ]);
  expect(validateBackup(await createBackup(db))).toBeTruthy();
});
it('upgrades original-schema colon labels without producing an invalid current backup', async () => {
  const db = testDb();
  const data = fixture();
  data.templates[0].rawText += '\nWeight:';
  data.sessions[0].templateTextSnapshot = data.templates[0].rawText;
  data.templateExercises.push({
    ...data.templateExercises[0],
    id: crypto.randomUUID(),
    displayName: 'Weight:',
    normalizedName: 'weight:',
    setCount: 1,
    orderIndex: 1,
  });
  data.exerciseResults.push({
    ...data.exerciseResults[0],
    id: crypto.randomUUID(),
    templateExerciseId: data.templateExercises[1].id,
    displayNameSnapshot: 'Weight:',
    normalizedNameSnapshot: 'weight:',
    plannedSetCount: 1,
    orderIndex: 1,
  });
  await replaceBackup({ ...data, schemaVersion: 1, exportedAt: new Date().toISOString() }, db);
  expect((await db.sessions.toArray())[0].noteText).toContain('Weight:');
  expect(await db.measurements.count()).toBe(0);
  expect(validateBackup(await createBackup(db))).toBeTruthy();
});
