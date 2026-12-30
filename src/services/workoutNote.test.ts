import { beforeEach, expect, it } from 'vitest';
import { parseWorkoutNote, renderWorkoutNote } from './workoutNote';
import { saveWorkoutNote } from './saveWorkoutNote';
import { replaceBackup, createBackup, validateBackup } from './backupService';
import { db, readDataset } from '../db/database';
import { fixture } from '../test/fixtures';
beforeEach(async () => {
  await replaceBackup({ ...fixture(), schemaVersion: 1, exportedAt: new Date().toISOString() });
});
it('parses words as new exercises, bare reps as zero weight, and permits extra sets', () => {
  const parsed = parseWorkoutNote('Day\nBench 1\n75x8\n80x8\nCurl\n15\n');
  expect(
    parsed.exercises.map((e) => [
      e.displayName,
      e.plannedSetCount,
      e.sets.map((s) => s.entry.rawEntry),
    ]),
  ).toEqual([
    ['Bench', 2, ['75x8', '80x8']],
    ['Curl', 1, ['0x15']],
  ]);
  expect(parsed.slots.at(-1)).toMatchObject({ exerciseIndex: 1, setIndex: 1 });
});
it('keeps blank set positions and never treats unfinished or arbitrary text as lost input', () => {
  const text = 'Day\nBench 3\n75x8\n\n80x6\nnew words\n75x';
  const parsed = parseWorkoutNote(text);
  expect(parsed.exercises[0].sets.map((s) => s.setIndex)).toEqual([0, 2]);
  expect(parsed.exercises.map((e) => e.displayName)).toEqual(['Bench', 'new words', '75x']);
});
it('round trips the exact editable note in backups while preserving source snapshots', async () => {
  const session = fixture().sessions[0];
  const raw = 'New day\nIncline bench 2\n15\n\nCurl\nBWx8\n';
  await saveWorkoutNote(session.id, raw);
  const backup = await createBackup();
  expect(validateBackup(JSON.parse(JSON.stringify(backup)))).toEqual(backup);
  await replaceBackup(backup);
  expect((await db.sessions.get(session.id))?.noteText).toBe(raw);
  expect((await db.sessions.get(session.id))?.templateTextSnapshot).toBe(
    session.templateTextSnapshot,
  );
});
it('preserves exercise history when renaming, inserting, and reordering lines', async () => {
  const exercise = fixture().exerciseResults[0];
  const session = fixture().sessions[0];
  await saveWorkoutNote(session.id, 'Day\nCurl\n15\nBench 2\n80x8');
  expect(
    (await db.exerciseResults.where('sessionId').equals(session.id).toArray()).find(
      (e) => e.displayNameSnapshot === 'Bench',
    )?.id,
  ).toBe(exercise.id);
  await saveWorkoutNote(session.id, 'Day\nCurl\n15\nIncline bench 2\n80x8');
  expect((await db.exerciseResults.get(exercise.id))?.templateExerciseId).toBe(
    exercise.templateExerciseId,
  );
});
it('rolls back text and parsed records together on a storage failure', async () => {
  const before = await readDataset();
  const hook = () => {
    throw new Error('No space');
  };
  db.setResults.hook('creating', hook);
  try {
    await expect(saveWorkoutNote(fixture().sessions[0].id, 'Day\nBench\n80x8')).rejects.toThrow(
      'No space',
    );
  } finally {
    db.setResults.hook('creating').unsubscribe(hook);
  }
  expect(await readDataset()).toEqual(before);
});
it('reconstructs existing sessions including gaps without losing set positions', () => {
  const data = fixture();
  const set = data.setResults[0];
  const note = renderWorkoutNote(data.sessions[0], data.exerciseResults, [
    set,
    { ...set, setIndex: 2 },
  ]);
  expect(parseWorkoutNote(note).exercises[0].sets.map((s) => s.setIndex)).toEqual([0, 2]);
});

it('keeps explicitly indented partial entries in the set lane', () => {
  const parsed = parseWorkoutNote('Day\nBench\n  83x\n  unfinished value\n\nCurl\n  15');
  expect(parsed.exercises.map((exercise) => exercise.displayName)).toEqual(['Bench', 'Curl']);
  expect(parsed.exercises[0].sets).toEqual([]);
  expect(parsed.exercises[1].sets[0].entry.rawEntry).toBe('0x15');
});
it('parses named tracker readings without treating measurements as reps or exercises', () => {
  const parsed = parseWorkoutNote(
    'Day\nBench\n75x8\nWeight:\n  180.5 lb\n  179 lb\nSleep: 8 h\nCurl\n15',
  );
  expect(parsed.exercises.map((exercise) => exercise.displayName)).toEqual(['Bench', 'Curl']);
  expect(
    parsed.trackers.map((tracker) => [
      tracker.name,
      tracker.readings.map((reading) => [reading.value, reading.unit]),
    ]),
  ).toEqual([
    [
      'Weight',
      [
        [180.5, 'lb'],
        [179, 'lb'],
      ],
    ],
    ['Sleep', [[8, 'h']]],
  ]);
});
it('reopens completed workouts only when valid set entries are added or changed', async () => {
  const session = fixture().sessions[0];
  await saveWorkoutNote(session.id, 'Renamed day\nBench 3\n75x8\nWeight:\n  180.5 lb');
  expect(await db.sessions.get(session.id)).toMatchObject({
    status: 'completed',
    finishedAt: session.finishedAt,
  });
  expect(await db.measurements.toArray()).toMatchObject([
    { name: 'Weight', value: 180.5, unit: 'lb', recordedAt: session.startedAt },
  ]);
  await saveWorkoutNote(session.id, 'Renamed day\nBench 3\n75x8\n  80x');
  expect((await db.sessions.get(session.id))?.status).toBe('completed');
  await saveWorkoutNote(session.id, 'Renamed day\nBench 3\n75x8\n  80x6');
  expect(await db.sessions.get(session.id)).toMatchObject({ status: 'draft', finishedAt: null });
});
it('updates and deletes tracker projections with exact-note backups', async () => {
  const session = fixture().sessions[0];
  const text = 'Upper Day\nBench 3\n75x8\nWeight: 180 lb';
  await saveWorkoutNote(session.id, text);
  const initial = (await db.measurements.toArray())[0];
  await saveWorkoutNote(session.id, text.replace('180', '179.5'));
  expect((await db.measurements.toArray())[0]).toMatchObject({ id: initial.id, value: 179.5 });
  const backup = await createBackup();
  expect(backup.schemaVersion).toBe(3);
  expect(validateBackup(JSON.parse(JSON.stringify(backup)))).toEqual(backup);
  await replaceBackup(backup);
  expect((await db.measurements.toArray())[0]).toMatchObject({ id: initial.id, value: 179.5 });
  expect(() => validateBackup({ ...backup, measurements: [] })).toThrow('measurements disagree');
  expect(() =>
    validateBackup({ ...backup, measurements: [{ ...backup.measurements[0], value: 999 }] }),
  ).toThrow('measurement');
  await saveWorkoutNote(session.id, 'Upper Day\nBench 3\n75x8');
  expect(await db.measurements.count()).toBe(0);
});
it('rolls back note, set status, and measurement changes if tracker storage fails', async () => {
  const before = await readDataset();
  const fail = () => {
    throw new Error('Tracker storage full');
  };
  db.measurements.hook('creating', fail);
  try {
    await expect(
      saveWorkoutNote(fixture().sessions[0].id, 'Day\nBench\n80x8\nWeight: 180 lb'),
    ).rejects.toThrow('Tracker storage full');
  } finally {
    db.measurements.hook('creating').unsubscribe(fail);
  }
  expect(await readDataset()).toEqual(before);
});
