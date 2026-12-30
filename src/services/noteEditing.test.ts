import { expect, it } from 'vitest';
import {
  enterNoteLine,
  isSetLike,
  normalizeEditedLine,
  normalizePastedNote,
  noteLineKinds,
  outdentEmptySet,
  type EditorSnapshot,
} from './noteEditing';
import { parseWorkoutNote, revealSetLines, startWorkoutNote } from './workoutNote';
const end = (text: string): EditorSnapshot => ({
  text,
  selection: { anchor: text.length, focus: text.length },
});
it('treats complete and unfinished weight/reps as the same set kind', () => {
  for (const entry of ['200', '200x', '200x3', '200.', 'BW', 'BW+', 'BW+45x', '200×'])
    expect(isSetLike(entry)).toBe(true);
  for (const name of ['Bench', 'Exercise 1', 'Curl', 'Weight:'])
    expect(isSetLike(name)).toBe(false);
  for (const entry of ['200', '200x', '200x3']) {
    const next = normalizeEditedLine(end(`Day\nBench\n${entry}`));
    expect(next.text).toBe(`Day\nBench\n  ${entry}`);
    expect(noteLineKinds(next.text)).toEqual(['title', 'exercise', 'set']);
    expect(parseWorkoutNote(next.text).exercises.map((exercise) => exercise.displayName)).toEqual([
      'Bench',
    ]);
  }
});
it('uses Return to alternate exercise and set lines without accumulating indentation', () => {
  expect(enterNoteLine(end('Day')).text).toBe('Day\n');
  expect(enterNoteLine(end('Day\nBench')).text).toBe('Day\nBench\n  ');
  expect(enterNoteLine(end('Day\nBench\n  200x3')).text).toBe('Day\nBench\n  200x3\n');
  expect(enterNoteLine(end('Day\nBench\n  ')).text).toBe('Day\nBench\n  \n');
  const next = normalizeEditedLine(end('Day\nBench\n  200x3\nCurl'));
  expect(enterNoteLine(next).text).toBe('Day\nBench\n  200x3\nCurl\n  ');
});
it('Backspace outdents an empty set without deleting or merging the exercise above it', () => {
  expect(outdentEmptySet(end('Day\nBench\n  '))?.text).toBe('Day\nBench\n');
  expect(outdentEmptySet(end('Day\nBench\n        '))?.text).toBe('Day\nBench\n');
  expect(outdentEmptySet(end('Day\nBench\n  200x3'))).toBeUndefined();
});
it('has one set indent and makes typed exercise names into real exercise labels', () => {
  expect(normalizeEditedLine(end('Day\nBench\n        200x3')).text).toBe('Day\nBench\n  200x3');
  const next = normalizeEditedLine(end('Day\nBench\n  200x3\n    Curl'), true);
  expect(next.text).toBe('Day\nBench\n  200x3\nCurl');
  const complete = normalizePastedNote(end(next.text + '\n\t\t15'));
  const parsed = parseWorkoutNote(complete.text);
  expect(
    parsed.exercises.map((exercise) => [
      exercise.displayName,
      exercise.sets.map((set) => set.entry.rawEntry),
    ]),
  ).toEqual([
    ['Bench', ['200x3']],
    ['Curl', ['0x15']],
  ]);
});
it('starts exercises with no history at the exercise level and only indents known set hints', () => {
  const text = startWorkoutNote('Day\nBench\nCurl');
  expect(text).toBe('Day\nBench\n\nCurl\n');
  expect(noteLineKinds(revealSetLines(text, [{}, {}], undefined, true).text)).toEqual([
    'title',
    'exercise',
    'exercise',
    'exercise',
    'exercise',
  ]);
  const known = revealSetLines(text, [{ 0: '200x3' }, {}], undefined, true).text;
  expect(known).toBe('Day\nBench\n  \nCurl\n');
  expect(noteLineKinds(known)).toEqual(['title', 'exercise', 'set', 'exercise', 'exercise']);
  const all = revealSetLines(
    text,
    [
      { 0: '200x3', 1: '195x4', 2: '190x5' },
      { 0: '15', 1: '12' },
    ],
    undefined,
    true,
  ).text;
  expect(all).toBe('Day\nBench\n  \n  \n  \nCurl\n  \n  ');
});
it('Return consumes a pending hint as an exercise line instead of inserting another indentation level', () => {
  const text = 'Day\nBench\n  200x3\n  \nCurl\n';
  const offset = text.indexOf('200x3') + '200x3'.length;
  const next = enterNoteLine({ text, selection: { anchor: offset, focus: offset } });
  expect(next.text).toBe('Day\nBench\n  200x3\n\nCurl\n');
  expect(next.selection.focus).toBe(offset + 1);
});
it('splits existing exercise headings without making the following exercise or its sets indented text', () => {
  const text = 'Day\nBench\n  200x3\nCurl\n  15';
  const offset = text.indexOf('Curl');
  const next = enterNoteLine({ text, selection: { anchor: offset, focus: offset } });
  expect(next.text).toBe('Day\nBench\n  200x3\n\nCurl\n  15');
  expect(noteLineKinds(next.text)).toEqual([
    'title',
    'exercise',
    'set',
    'exercise',
    'exercise',
    'set',
  ]);
  expect(
    parseWorkoutNote(next.text).exercises.map((exercise) => [
      exercise.displayName,
      exercise.sets.map((set) => set.entry.rawEntry),
    ]),
  ).toEqual([
    ['Bench', ['200x3']],
    ['Curl', ['0x15']],
  ]);
});
it('joins a set at its beginning without leaving invisible indentation in the middle of the value', async () => {
  const { joinPreviousSetLine } = await import('./noteEditing');
  const text = 'Day\nBench\n  75x8\n  80x6';
  const offset = text.indexOf('  80x6');
  const joined = joinPreviousSetLine({ text, selection: { anchor: offset, focus: offset } });
  expect(joined?.text).toBe('Day\nBench\n  75x880x6');
});
