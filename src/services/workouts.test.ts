import { beforeEach, expect, it } from 'vitest';
import { db, readDataset } from '../db/database';
import { fixture } from '../test/fixtures';
import { replaceBackup } from './backupService';
import { saveTemplate, startSession } from './workouts';
beforeEach(async () => {
  await replaceBackup({ ...fixture(), schemaVersion: 1, exportedAt: new Date().toISOString() });
});
it('starts from a consistent current template and leaves historical snapshots untouched', async () => {
  const stale = fixture().templates[0];
  const historical = await readDataset();
  await saveTemplate('New title\nBENCH. 2 sets\nCurl 1 set', stale);
  const session = await startSession(stale);
  expect(session.titleSnapshot).toBe('New title');
  expect(session.templateTextSnapshot).toBe('New title\nBENCH. 2 sets\nCurl 1 set');
  const results = await db.exerciseResults
    .where('sessionId')
    .equals(session.id)
    .sortBy('orderIndex');
  expect(results.map((e) => e.plannedSetCount)).toEqual([2, 1]);
  expect(results[0].templateExerciseId).toBe(fixture().templateExercises[0].id);
  expect(await db.sessions.get(fixture().sessions[0].id)).toEqual(historical.sessions[0]);
  expect(await db.exerciseResults.get(fixture().exerciseResults[0].id)).toEqual(
    historical.exerciseResults[0],
  );
});
it('rolls back session creation if exercise snapshot persistence fails', async () => {
  const before = await readDataset();
  const hook = () => {
    throw new Error('Snapshot failure');
  };
  db.exerciseResults.hook('creating', hook);
  try {
    await expect(startSession(fixture().templates[0])).rejects.toThrow('Snapshot failure');
  } finally {
    db.exerciseResults.hook('creating').unsubscribe(hook);
  }
  expect(await readDataset()).toEqual(before);
});
it('keeps optional labels as written and consistently parses starter set text', async () => {
  const template = await saveTemplate('Free day\nBench 2\n15\nCurl');
  const session = await startSession(template);
  expect(session.noteText).toBe('Free day\n\nBench 2\n15\nCurl\n');
  expect(session.noteText).not.toContain('Curl 1');
  const results = await db.exerciseResults
    .where('sessionId')
    .equals(session.id)
    .sortBy('orderIndex');
  expect(results.map((e) => e.displayNameSnapshot)).toEqual(['Bench', 'Curl']);
  expect((await db.setResults.where('sessionId').equals(session.id).toArray())[0].rawEntry).toBe(
    '0x15',
  );
});
