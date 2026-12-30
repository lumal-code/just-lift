import type { Dataset, ExerciseResult, SetResult, WorkoutSession } from '../db/schema';
import { parseExerciseLabel } from './exerciseLabel';
import { parseSetEntry } from './setEntryParser';
import { normalizeName } from './exerciseLabel';
import { parseMeasurement, trackerHeading } from './trackerEntry';
import { previousSets } from './previousSetLookup';

export interface NoteExercise {
  displayName: string;
  normalizedName: string;
  plannedSetCount: number;
  orderIndex: number;
  lineIndex: number;
  sets: { setIndex: number; lineIndex: number; entry: ReturnType<typeof parseSetEntry> }[];
}
export interface NoteSlot {
  lineIndex: number;
  exerciseIndex: number;
  setIndex: number;
}
export interface NoteTracker {
  name: string;
  normalizedName: string;
  lineIndex: number;
  readings: { lineIndex: number; value: number; valueText: string; unit: string }[];
}
export function parseWorkoutNote(text: string, legacy = false) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const titleLine = lines.findIndex((line) => line.trim());
  const title = titleLine < 0 ? 'Untitled Workout' : lines[titleLine].trim();
  const exercises: NoteExercise[] = [];
  const slots: NoteSlot[] = [];
  const trackers: NoteTracker[] = [];
  let tracker: NoteTracker | undefined;
  let current: NoteExercise | undefined;
  let setIndex = 0;
  lines.forEach((line, lineIndex) => {
    if (lineIndex <= titleLine) return;
    const heading = legacy ? undefined : trackerHeading(line);
    if (heading) {
      tracker = {
        name: heading.name,
        normalizedName: normalizeName(heading.name),
        lineIndex,
        readings: [],
      };
      trackers.push(tracker);
      current = undefined;
      const reading = parseMeasurement(heading.inline);
      if (reading) tracker.readings.push({ ...reading, lineIndex });
      return;
    }
    if (tracker && line.trim()) {
      const reading = parseMeasurement(line);
      if (reading) {
        tracker.readings.push({ ...reading, lineIndex });
        return;
      }
      if (/^\s/.test(line)) return;
      tracker = undefined;
    }
    if (!line.trim()) {
      if (current) {
        slots.push({ lineIndex, exerciseIndex: current.orderIndex, setIndex });
        setIndex++;
      }
      return;
    }
    let entry: ReturnType<typeof parseSetEntry> | undefined;
    try {
      entry = parseSetEntry(line);
    } catch {
      /* Words and unfinished entries stay editable text. */
    }
    if (entry && current) {
      current.sets.push({ setIndex, lineIndex, entry });
      current.plannedSetCount = Math.max(current.plannedSetCount, setIndex + 1);
      setIndex++;
    } else if (!legacy && /^\s/.test(line) && (current || tracker)) {
      // Explicitly indented, unfinished values stay values while typing.
      return;
    } else {
      const label = parseExerciseLabel(line);
      current = {
        displayName: label.displayName,
        normalizedName: label.normalizedName,
        plannedSetCount: label.setCount,
        orderIndex: exercises.length,
        lineIndex,
        sets: [],
      };
      exercises.push(current);
      setIndex = 0;
    }
  });
  return { title, lines, exercises, slots, trackers };
}

export function renderWorkoutNote(
  session: WorkoutSession,
  exercises: ExerciseResult[],
  sets: SetResult[],
) {
  if (session.noteText !== undefined) return session.noteText;
  const blocks = [...exercises]
    .sort((a, b) => a.orderIndex - b.orderIndex)
    .map((exercise) => {
      const entries = sets.filter((set) => set.exerciseResultId === exercise.id);
      const last = Math.max(-1, ...entries.map((set) => set.setIndex));
      const lines = Array.from(
        { length: last + 1 },
        (_, index) => entries.find((set) => set.setIndex === index)?.rawEntry ?? '',
      );
      const label = exercise.displayNameSnapshot.includes(':')
        ? exercise.displayNameSnapshot
        : `${exercise.displayNameSnapshot} ${exercise.plannedSetCount}`;
      return `${label}\n${lines.length ? lines.join('\n') + '\n' : ''}`;
    });
  return `${session.titleSnapshot}\n\n${blocks.join('\n')}`;
}

// Reserve name matches before using positions for renames, so inserting a new
// exercise cannot steal an existing exercise's history identity.
export function matchNoteExercises(parsed: NoteExercise[], previous: ExerciseResult[]) {
  const remaining = [...previous].sort((a, b) => a.orderIndex - b.orderIndex);
  const matches = parsed.map((exercise) => {
    const index = remaining.findIndex(
      (old) => old.normalizedNameSnapshot === exercise.normalizedName,
    );
    return index < 0 ? undefined : remaining.splice(index, 1)[0];
  });
  return matches.map((match, index) => {
    if (match) return match;
    const position = remaining.findIndex((old) => old.orderIndex === index);
    return position < 0 ? undefined : remaining.splice(position, 1)[0];
  });
}

export function sessionNote(data: Dataset, session: WorkoutSession) {
  return renderWorkoutNote(
    session,
    data.exerciseResults.filter((e) => e.sessionId === session.id),
    data.setResults.filter((s) => s.sessionId === session.id),
  );
}

export function noteExpectations(data: Dataset, session: WorkoutSession, text: string) {
  const parsed = parseWorkoutNote(text);
  const matches = matchNoteExercises(
    parsed.exercises,
    data.exerciseResults.filter((exercise) => exercise.sessionId === session.id),
  );
  return parsed.exercises.map((exercise, index) =>
    previousSets(data, session, {
      id: matches[index]?.id ?? '',
      sessionId: session.id,
      templateExerciseId: matches[index]?.templateExerciseId ?? null,
      displayNameSnapshot: exercise.displayName,
      normalizedNameSnapshot: exercise.normalizedName,
      plannedSetCount: exercise.plannedSetCount,
      orderIndex: exercise.orderIndex,
    }),
  );
}

export function startWorkoutNote(templateText: string) {
  const parsed = parseWorkoutNote(templateText);
  const labelLines = new Set([...parsed.exercises, ...parsed.trackers].map((e) => e.lineIndex));
  return parsed.lines
    .flatMap((line, index) => {
      const needsSpace =
        labelLines.has(index) && (index === parsed.lines.length - 1 || labelLines.has(index + 1));
      const label = parsed.exercises.find((exercise) => exercise.lineIndex === index);
      const content = label ? label.displayName : line;
      return needsSpace
        ? [content, parsed.trackers.some((tracker) => tracker.lineIndex === index) ? '  ' : '']
        : [content];
    })
    .join('\n');
}

// Reserve every remembered set position beneath every exercise. Only whitespace
// is added; historical values remain display-only hints.
export function revealSetLines(
  text: string,
  expected: Record<number, string>[],
  onlyExercises?: Set<number>,
  indentExisting = false,
) {
  const parsed = parseWorkoutNote(text);
  const lines = [...parsed.lines];
  const insertions: { offset: number; length: number }[] = [];
  for (let index = parsed.exercises.length - 1; index >= 0; index--) {
    if (onlyExercises && !onlyExercises.has(index)) continue;
    const exercise = parsed.exercises[index];
    const end = Math.min(
      parsed.exercises[index + 1]?.lineIndex ?? parsed.lines.length,
      ...parsed.trackers
        .filter((tracker) => tracker.lineIndex > exercise.lineIndex)
        .map((tracker) => tracker.lineIndex),
    );
    const count = Math.max(0, ...Object.keys(expected[index] ?? {}).map((key) => Number(key) + 1));
    if (!count) continue;
    if (indentExisting) {
      for (
        let position = exercise.lineIndex + 1;
        position < Math.min(end, exercise.lineIndex + count + 1);
        position++
      )
        if (!lines[position].trim()) lines[position] = '  ';
    }
    const needed = count;
    const existing = end - exercise.lineIndex - 1;
    const missing = Math.max(0, needed - existing);
    if (!missing) continue;
    const offset =
      parsed.lines.slice(0, end).join('\n').length + (end < parsed.lines.length ? 1 : 0);
    insertions.push({ offset, length: missing * 3 });
    lines.splice(end, 0, ...Array<string>(missing).fill('  '));
  }
  return { text: lines.join('\n'), insertions };
}
