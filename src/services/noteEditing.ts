import { parseMeasurement, trackerHeading } from './trackerEntry';

export type LineKind = 'title' | 'exercise' | 'set';
export type NoteSelection = { anchor: number; focus: number };
export type EditorSnapshot = { text: string; selection: NoteSelection };

// A numeric entry keeps its set identity while weight/reps are unfinished.
// Complete validation still happens in parseSetEntry before anything is logged.
export function isSetLike(value: string) {
  const compact = value.replace(/\s/g, '');
  return /^(?:[+-]?(?:\d+(?:\.\d*)?|\.\d+)|BW(?:\+[+-]?\d*(?:\.\d*)?)?)(?:[x×][+-]?\d*(?:\.\d*)?)?$/i.test(
    compact,
  );
}
const leading = (line: string) => /^[^\S\n]*/.exec(line)![0].length;

export function parentAtLine(lines: string[], index: number) {
  const title = Math.max(
    0,
    lines.findIndex((line) => line.trim()),
  );
  let parent: { index: number; kind: 'exercise' | 'tracker' } | undefined;
  for (let i = title + 1; i < index; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    if (trackerHeading(line)) parent = { index: i, kind: 'tracker' };
    else if (parent?.kind === 'tracker' && (parseMeasurement(line) || leading(line))) continue;
    else if (!isSetLike(line) && !leading(line)) parent = { index: i, kind: 'exercise' };
  }
  return parent;
}

export function noteLineKinds(text: string): LineKind[] {
  const lines = text.split('\n');
  const title = Math.max(
    0,
    lines.findIndex((line) => line.trim()),
  );
  return lines.map((line, index) => {
    if (index === title) return 'title';
    const parent = parentAtLine(lines, index);
    if (
      !trackerHeading(line) &&
      parent &&
      (leading(line) > 0 ||
        (line.trim() && isSetLike(line)) ||
        (parent.kind === 'tracker' && !!parseMeasurement(line)))
    )
      return 'set';
    return 'exercise';
  });
}

function replaceLine(snapshot: EditorSnapshot, index: number, content: string): EditorSnapshot {
  const lines = snapshot.text.split('\n');
  const old = lines[index];
  const start = lines.slice(0, index).join('\n').length + (index ? 1 : 0);
  const before = leading(old);
  const after = leading(content);
  const shift = (offset: number) => {
    if (offset < start) return offset;
    if (offset <= start + before) return start + after;
    return offset + content.length - old.length;
  };
  lines[index] = content;
  return {
    text: lines.join('\n'),
    selection: { anchor: shift(snapshot.selection.anchor), focus: shift(snapshot.selection.focus) },
  };
}

export function normalizeEditedLine(snapshot: EditorSnapshot, wasSet = false): EditorSnapshot {
  const index = snapshot.text.slice(0, snapshot.selection.focus).split('\n').length - 1;
  const lines = snapshot.text.split('\n');
  const line = lines[index];
  const title = Math.max(
    0,
    lines.findIndex((line) => line.trim()),
  );
  if (index === title) return snapshot;
  const content = line.trimStart();
  const parent = parentAtLine(lines, index);
  const tracker = trackerHeading(content);
  const set =
    !!parent &&
    !tracker &&
    ((!content && leading(line) > 0) ||
      isSetLike(content) ||
      (parent.kind === 'tracker' && (leading(line) > 0 || !!parseMeasurement(content))) ||
      ((wasSet || leading(line) > 0) && /^(?:[+-]?\d|BW(?:\+|[x×]))/i.test(content)));
  const next = (set ? '  ' : '') + content;
  return next === line ? snapshot : replaceLine(snapshot, index, next);
}

export function normalizePastedNote(snapshot: EditorSnapshot): EditorSnapshot {
  let next = snapshot;
  for (let index = 0; index < next.text.split('\n').length; index++) {
    const lines = next.text.split('\n');
    if (!leading(lines[index]) && !isSetLike(lines[index])) continue;
    // Preserve entered text; collapse any pasted indentation to one set level.
    const title = Math.max(
      0,
      lines.findIndex((line) => line.trim()),
    );
    const parent = parentAtLine(lines, index);
    const set =
      index !== title &&
      !!parent &&
      !trackerHeading(lines[index]) &&
      (!lines[index].trim() || isSetLike(lines[index]) || parent.kind === 'tracker');
    next = replaceLine(next, index, (set ? '  ' : '') + lines[index].trimStart());
  }
  return next;
}

export function insertNoteText(snapshot: EditorSnapshot, inserted: string): EditorSnapshot {
  const start = Math.min(snapshot.selection.anchor, snapshot.selection.focus);
  const end = Math.max(snapshot.selection.anchor, snapshot.selection.focus);
  return {
    text: snapshot.text.slice(0, start) + inserted + snapshot.text.slice(end),
    selection: { anchor: start + inserted.length, focus: start + inserted.length },
  };
}

export function enterNoteLine(snapshot: EditorSnapshot): EditorSnapshot {
  if (snapshot.selection.anchor !== snapshot.selection.focus) return insertNoteText(snapshot, '\n');
  const offset = snapshot.selection.focus;
  const lines = snapshot.text.split('\n');
  const index = snapshot.text.slice(0, offset).split('\n').length - 1;
  const line = lines[index];
  const kind = noteLineKinds(snapshot.text)[index];
  const indent = kind === 'exercise' && line.trim() ? '  ' : '';
  const lineEnd = lines.slice(0, index + 1).join('\n').length;
  const lineStart = lineEnd - line.length;
  if (offset < lineEnd && kind === 'exercise') {
    // Splitting a label must not turn its remaining words into a set. In
    // particular, Enter at the start of an existing exercise preserves it.
    const tail = snapshot.text.slice(offset, lineEnd);
    return insertNoteText(snapshot, '\n' + (offset > lineStart && isSetLike(tail) ? '  ' : ''));
  }
  if (offset === lineEnd && line.trim() && lines[index + 1]?.trim() === '') {
    const next = replaceLine(snapshot, index + 1, indent);
    return {
      text: next.text,
      selection: { anchor: offset + 1 + indent.length, focus: offset + 1 + indent.length },
    };
  }
  // There are only two body levels: a heading starts a set, a set starts a heading.
  return insertNoteText(snapshot, '\n' + indent);
}

export function outdentEmptySet(snapshot: EditorSnapshot): EditorSnapshot | undefined {
  if (snapshot.selection.anchor !== snapshot.selection.focus) return;
  const index = snapshot.text.slice(0, snapshot.selection.focus).split('\n').length - 1;
  const lines = snapshot.text.split('\n');
  if (lines[index].trim() || noteLineKinds(snapshot.text)[index] !== 'set') return;
  return replaceLine(snapshot, index, '');
}

export function joinPreviousSetLine(snapshot: EditorSnapshot): EditorSnapshot | undefined {
  if (snapshot.selection.anchor !== snapshot.selection.focus) return;
  const offset = snapshot.selection.focus;
  const lines = snapshot.text.split('\n');
  const index = snapshot.text.slice(0, offset).split('\n').length - 1;
  if (!index || !lines[index].trim() || noteLineKinds(snapshot.text)[index] !== 'set') return;
  const start = lines.slice(0, index).join('\n').length + 1;
  const prefix = leading(lines[index]);
  if (offset > start + prefix) return;
  const joined = insertNoteText(
    { text: snapshot.text, selection: { anchor: start - 1, focus: start + prefix } },
    '',
  );
  return normalizeEditedLine(joined, noteLineKinds(snapshot.text)[index - 1] === 'set');
}
