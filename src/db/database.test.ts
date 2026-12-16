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
  for (const [table, rows] of Object.entries(fixture())) await legacy.table(table).bulkAdd(rows);
  legacy.close();
  await db.open();
  expect(await db.templates.toArray()).toEqual(fixture().templates);
  expect(db.verno).toBe(2);
  expect((await db.sessions.toArray())[0]).toMatchObject({
    ...fixture().sessions[0],
    noteText: 'Upper Day\n\nBench 3\n75x8\n',
  });
  expect(await db.setResults.toArray()).toEqual(fixture().setResults);
});
