import { db, readDataset, type LiftDatabase } from '../db/database';
import type { Dataset } from '../db/schema';
import { SCHEMA_VERSION } from '../db/migrations';
import { normalizeName, parseTemplate } from './templateParser';
import { parseSetEntry } from './setEntryParser';
import { parseMeasurement } from './trackerEntry';
import { upgradeDataset } from './upgradeDataset';
import { parseWorkoutNote } from './workoutNote';
export interface Backup extends Dataset {
  schemaVersion: number;
  exportedAt: string;
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const iso = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/;
function fail(message: string): never {
  throw new Error(`Invalid backup: ${message}`);
}
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('expected an object.');
  return value as Record<string, unknown>;
}
function string(value: unknown): asserts value is string {
  if (typeof value !== 'string') fail('expected text.');
}
function id(value: unknown) {
  string(value);
  if (!uuid.test(value)) fail('invalid UUID.');
}
function date(value: unknown) {
  string(value);
  if (!iso.test(value) || !Number.isFinite(Date.parse(value))) fail('invalid date.');
}
function integer(value: unknown, min: number, max: number) {
  if (!Number.isInteger(value) || Number(value) < min || Number(value) > max)
    fail('invalid count or position.');
}
export function validateBackup(value: unknown): Backup {
  const b = { ...record(value) };
  if (typeof b.schemaVersion === 'number' && b.schemaVersion > SCHEMA_VERSION)
    throw new Error('This backup is from a newer LiftNote version. Update the app first.');
  if (
    ![1, 2, SCHEMA_VERSION].includes(Number(b.schemaVersion)) ||
    typeof b.schemaVersion !== 'number'
  )
    fail('unsupported schema version.');
  const legacy = b.schemaVersion !== SCHEMA_VERSION;
  if (legacy) b.measurements = [];
  date(b.exportedAt);
  const names = [
    'templates',
    'templateExercises',
    'sessions',
    'exerciseResults',
    'setResults',
    'measurements',
  ] as const;
  const ids: Record<string, Set<unknown>> = {};
  for (const name of names) {
    if (!Array.isArray(b[name])) fail(`missing ${name}.`);
    ids[name] = new Set();
    for (const item of b[name] as unknown[]) {
      const row = record(item);
      id(row.id);
      if (ids[name].has(row.id)) fail(`duplicate ID in ${name}.`);
      ids[name].add(row.id);
    }
  }
  const backup = b as unknown as Backup;
  const parent = (table: string, key: unknown) => {
    if (!ids[table].has(key)) fail(`missing parent in ${table}.`);
  };
  const positions = new Set<string>();
  for (const t of backup.templates) {
    string(t.title);
    string(t.rawText);
    date(t.createdAt);
    date(t.updatedAt);
    if (!t.title.trim()) fail('empty title.');
    if (t.lastUsedAt !== null) date(t.lastUsedAt);
    if (typeof t.isArchived !== 'boolean') fail('invalid archive flag.');
  }
  for (const e of backup.templateExercises) {
    parent('templates', e.templateId);
    string(e.displayName);
    string(e.normalizedName);
    if (!e.displayName.trim() || e.normalizedName !== normalizeName(e.displayName))
      fail('invalid exercise name.');
    integer(e.setCount, 1, Number.MAX_SAFE_INTEGER);
    integer(e.orderIndex, 0, Number.MAX_SAFE_INTEGER);
    const key = `template:${e.templateId}:${e.orderIndex}`;
    if (positions.has(key)) fail('duplicate exercise position.');
    positions.add(key);
  }
  for (const t of backup.templates) {
    const parsed = parseTemplate(t.rawText, legacy);
    const stored = backup.templateExercises
      .filter((e) => e.templateId === t.id)
      .sort((a, b) => a.orderIndex - b.orderIndex);
    if (
      parsed.title !== t.title ||
      parsed.exercises.length !== stored.length ||
      parsed.exercises.some(
        (e, i) =>
          e.displayName !== stored[i].displayName ||
          e.setCount !== stored[i].setCount ||
          e.orderIndex !== stored[i].orderIndex,
      )
    )
      fail('template text and exercise records disagree.');
  }
  for (const s of backup.sessions) {
    if (s.templateId !== null) parent('templates', s.templateId);
    string(s.titleSnapshot);
    string(s.templateTextSnapshot);
    if (s.noteText !== undefined) string(s.noteText);
    date(s.startedAt);
    if (s.status !== 'draft' && s.status !== 'completed') fail('invalid session status.');
    if (s.finishedAt !== null) date(s.finishedAt);
    if ((s.status === 'completed') !== (s.finishedAt !== null))
      fail('inconsistent session status.');
  }
  for (const e of backup.exerciseResults) {
    parent('sessions', e.sessionId);
    if (e.templateExerciseId !== null) id(e.templateExerciseId);
    // Historical exercise IDs may refer to lines removed from a current template.
    string(e.displayNameSnapshot);
    string(e.normalizedNameSnapshot);
    if (
      !e.displayNameSnapshot.trim() ||
      e.normalizedNameSnapshot !== normalizeName(e.displayNameSnapshot)
    )
      fail('invalid historical exercise.');
    integer(e.plannedSetCount, 1, Number.MAX_SAFE_INTEGER);
    integer(e.orderIndex, 0, Number.MAX_SAFE_INTEGER);
    const key = `session:${e.sessionId}:${e.orderIndex}`;
    if (positions.has(key)) fail('duplicate exercise position.');
    positions.add(key);
  }
  for (const s of backup.sessions) {
    const parsed =
      s.noteText === undefined
        ? parseTemplate(s.templateTextSnapshot, legacy)
        : parseWorkoutNote(s.noteText, legacy);
    const stored = backup.exerciseResults
      .filter((e) => e.sessionId === s.id)
      .sort((a, b) => a.orderIndex - b.orderIndex);
    if (
      parsed.title !== s.titleSnapshot ||
      parsed.exercises.length !== stored.length ||
      parsed.exercises.some(
        (e, i) =>
          e.displayName !== stored[i].displayNameSnapshot ||
          ('setCount' in e ? e.setCount : e.plannedSetCount) !== stored[i].plannedSetCount ||
          e.orderIndex !== stored[i].orderIndex,
      )
    )
      fail('session snapshot and exercise records disagree.');
  }
  const exercises = new Map(backup.exerciseResults.map((e) => [e.id, e]));
  for (const s of backup.setResults) {
    parent('sessions', s.sessionId);
    parent('exerciseResults', s.exerciseResultId);
    const e = exercises.get(s.exerciseResultId)!;
    if (e.sessionId !== s.sessionId) fail('set belongs to a different session.');
    integer(s.setIndex, 0, e.plannedSetCount - 1);
    date(s.completedAt);
    string(s.rawEntry);
    string(s.weightText);
    const parsed = parseSetEntry(s.rawEntry);
    if (
      parsed.rawEntry !== s.rawEntry ||
      parsed.weightText !== s.weightText ||
      parsed.weightValue !== s.weightValue ||
      parsed.reps !== s.reps
    )
      fail('inconsistent set value.');
    const key = `set:${s.exerciseResultId}:${s.setIndex}`;
    if (positions.has(key)) fail('duplicate set position.');
    positions.add(key);
  }
  for (const session of backup.sessions) {
    if (session.noteText === undefined) continue;
    const parsed = parseWorkoutNote(session.noteText, legacy);
    const stored = backup.exerciseResults
      .filter((e) => e.sessionId === session.id)
      .sort((a, b) => a.orderIndex - b.orderIndex);
    for (const [index, exercise] of parsed.exercises.entries()) {
      const sets = backup.setResults
        .filter((s) => s.exerciseResultId === stored[index].id)
        .sort((a, b) => a.setIndex - b.setIndex);
      if (
        sets.length !== exercise.sets.length ||
        sets.some(
          (s, i) =>
            s.setIndex !== exercise.sets[i].setIndex ||
            s.rawEntry !== exercise.sets[i].entry.rawEntry,
        )
      )
        fail('note text and set records disagree.');
    }
  }
  for (const measurement of backup.measurements) {
    parent('sessions', measurement.sessionId);
    string(measurement.name);
    string(measurement.normalizedName);
    string(measurement.valueText);
    string(measurement.unit);
    if (!measurement.name.trim() || measurement.normalizedName !== normalizeName(measurement.name))
      fail('invalid tracker name.');
    integer(measurement.trackerIndex, 0, Number.MAX_SAFE_INTEGER);
    integer(measurement.readingIndex, 0, Number.MAX_SAFE_INTEGER);
    date(measurement.recordedAt);
    const parsed = parseMeasurement(`${measurement.valueText} ${measurement.unit}`);
    if (
      !parsed ||
      parsed.value !== measurement.value ||
      parsed.valueText !== measurement.valueText ||
      parsed.unit !== measurement.unit
    )
      fail('invalid measurement.');
    const key = `measurement:${measurement.sessionId}:${measurement.trackerIndex}:${measurement.readingIndex}`;
    if (positions.has(key)) fail('duplicate measurement position.');
    positions.add(key);
  }
  for (const session of backup.sessions) {
    const trackers =
      !legacy && session.noteText !== undefined ? parseWorkoutNote(session.noteText).trackers : [];
    const expected = trackers.flatMap((tracker, trackerIndex) =>
      tracker.readings.map((reading, readingIndex) => ({
        name: tracker.name,
        normalizedName: tracker.normalizedName,
        trackerIndex,
        readingIndex,
        value: reading.value,
        valueText: reading.valueText,
        unit: reading.unit,
        recordedAt: session.startedAt,
      })),
    );
    const stored = backup.measurements
      .filter((measurement) => measurement.sessionId === session.id)
      .sort((a, b) => a.trackerIndex - b.trackerIndex || a.readingIndex - b.readingIndex);
    if (
      stored.length !== expected.length ||
      expected.some((value, index) =>
        Object.entries(value).some(
          ([key, field]) => stored[index][key as keyof typeof value] !== field,
        ),
      )
    )
      fail('note text and measurements disagree.');
  }
  return backup;
}
export async function createBackup(database = db): Promise<Backup> {
  return {
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    ...(await readDataset(database)),
  };
}
export async function replaceBackup(value: unknown, database: LiftDatabase = db) {
  const validated = validateBackup(value);
  const backup = validated.schemaVersion < SCHEMA_VERSION ? upgradeDataset(validated) : validated;
  await database.transaction('rw', database.tables, async () => {
    for (const table of database.tables) await table.clear();
    await database.templates.bulkAdd(backup.templates);
    await database.templateExercises.bulkAdd(backup.templateExercises);
    await database.sessions.bulkAdd(backup.sessions);
    await database.exerciseResults.bulkAdd(backup.exerciseResults);
    await database.setResults.bulkAdd(backup.setResults);
    await database.measurements.bulkAdd(backup.measurements);
  });
}
export async function exportBackup(snapshot?: Dataset) {
  // Settings already has a consistent database snapshot. Avoid awaiting a read
  // here so Safari's file-share sheet retains the tap's transient activation.
  const backup: Backup = snapshot
    ? { schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), ...snapshot }
    : await createBackup();
  const file = new File(
    [JSON.stringify(backup, null, 2)],
    `liftnote-backup-${new Date().toISOString().slice(0, 10)}.json`,
    { type: 'application/json' },
  );
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
