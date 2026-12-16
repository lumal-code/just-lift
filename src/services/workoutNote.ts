import type { Dataset, ExerciseResult, SetResult, WorkoutSession } from '../db/schema';
import { parseExerciseLabel } from './exerciseLabel';
import { parseSetEntry } from './setEntryParser';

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
export function parseWorkoutNote(text: string) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const titleLine = lines.findIndex((line) => line.trim());
  const title = titleLine < 0 ? 'Untitled Workout' : lines[titleLine].trim();
  const exercises: NoteExercise[] = [];
  const slots: NoteSlot[] = [];
  let current: NoteExercise | undefined;
  let setIndex = 0;
  lines.forEach((line, lineIndex) => {
    if (lineIndex <= titleLine) return;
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
  return { title, lines, exercises, slots };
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
      return `${exercise.displayNameSnapshot} ${exercise.plannedSetCount}\n${lines.length ? lines.join('\n') + '\n' : ''}`;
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

export function startWorkoutNote(templateText: string) {
  const parsed = parseWorkoutNote(templateText);
  const labelLines = new Set(parsed.exercises.map((e) => e.lineIndex));
  const titleLine = parsed.lines.findIndex((line) => line.trim());
  return parsed.lines
    .flatMap((line, index) => {
      const needsSpace =
        (index === titleLine && labelLines.has(index + 1)) ||
        (labelLines.has(index) && (index === parsed.lines.length - 1 || labelLines.has(index + 1)));
      return needsSpace ? [line, ''] : [line];
    })
    .join('\n');
}
