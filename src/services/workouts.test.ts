import { beforeEach, expect, it } from 'vitest';
import { db, readDataset } from '../db/database';
import { fixture } from '../test/fixtures';
import { createBackup, replaceBackup, validateBackup } from './backupService';
import { finishSession, saveTemplate, startSession } from './workouts';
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
  expect(results.map((e) => e.plannedSetCount)).toEqual([1, 1]);
  expect(results[0].templateExerciseId).toBe(fixture().templateExercises[0].id);
  expect(await db.sessions.get(fixture().sessions[0].id)).toEqual(historical.sessions[0]);
  expect(await db.exerciseResults.get(fixture().exerciseResults[0].id)).toEqual(
    historical.exerciseResults[0],
  );
  const backup = await createBackup();
  expect(validateBackup(backup)).toEqual(backup);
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
it('omits legacy counts in new workouts and consistently parses starter set text', async () => {
  const template = await saveTemplate('Free day\nBench 2\n15\nCurl');
  const session = await startSession(template);
  expect(session.noteText).toBe('Free day\nBench\n15\nCurl\n');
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
it('finishes a draft without changing its saved note or sets, and preserves an existing completion time', async () => {
  const session = await startSession(fixture().templates[0]);
  const before = await readDataset();
  await finishSession(session.id);
  const finished = await db.sessions.get(session.id);
  expect(finished).toMatchObject({
    ...session,
    status: 'completed',
    finishedAt: expect.any(String),
  });
  expect(finished?.finishedAt).toEqual(expect.any(String));
  expect(finished?.noteText).toBe(session.noteText);
  const after = await readDataset();
  expect(after.exerciseResults).toEqual(before.exerciseResults);
  expect(after.setResults).toEqual(before.setResults);
  await finishSession(session.id);
  expect(await db.sessions.get(session.id)).toEqual(finished);
});
