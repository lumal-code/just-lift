import { useLayoutEffect, useRef } from 'react';
import { parseWorkoutNote } from '../services/workoutNote';
import {
  enterNoteLine,
  insertNoteText,
  joinPreviousSetLine,
  normalizeEditedLine,
  normalizePastedNote,
  noteLineKinds,
  outdentEmptySet,
  type EditorSnapshot,
  type NoteSelection,
} from '../services/noteEditing';

type Selection = NoteSelection;
type Snapshot = EditorSnapshot;

// Browser editing may produce divs, paragraphs, or brs. Keep only plain text;
// formatting and historical hints never become part of a saved note.
function plainText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
  const children = Array.from(node.childNodes);
  return children
    .map((child, index) => {
      if (child.nodeName === 'BR') return index === children.length - 1 ? '' : '\n';
      const block = /^(DIV|P)$/.test(child.nodeName);
      const previousBlock = index > 0 && /^(DIV|P)$/.test(children[index - 1].nodeName);
      return (index > 0 && (block || previousBlock) ? '\n' : '') + plainText(child);
    })
    .join('');
}

function offsetAt(root: HTMLElement, node: Node, offset: number) {
  const path: number[] = [];
  let current = node;
  while (current !== root && current.parentNode) {
    path.unshift(Array.prototype.indexOf.call(current.parentNode.childNodes, current));
    current = current.parentNode;
  }
  if (current !== root) return 0;
  const clone = root.cloneNode(true);
  let target = clone;
  for (const index of path) target = target.childNodes[index];
  const marker = document.createTextNode('\uE000');
  const range = document.createRange();
  range.setStart(target, offset);
  range.collapse(true);
  range.insertNode(marker);
  return Math.max(0, Math.min(plainText(root).length, plainText(clone).indexOf('\uE000')));
}

function selectionIn(root: HTMLElement): Selection | undefined {
  const selection = window.getSelection();
  if (
    !selection?.anchorNode ||
    !selection.focusNode ||
    !root.contains(selection.anchorNode) ||
    !root.contains(selection.focusNode)
  )
    return;
  return {
    anchor: offsetAt(root, selection.anchorNode, selection.anchorOffset),
    focus: offsetAt(root, selection.focusNode, selection.focusOffset),
  };
}

function restoreSelection(root: HTMLElement, text: string, selection: Selection) {
  const point = (offset: number): [Node, number] => {
    const prefix = text.slice(0, Math.max(0, Math.min(offset, text.length)));
    const lines = prefix.split('\n');
    const line = root.children[lines.length - 1];
    const child = line.firstChild!;
    return child.nodeType === Node.TEXT_NODE ? [child, lines.at(-1)!.length] : [line, 0];
  };
  window.getSelection()?.setBaseAndExtent(...point(selection.anchor), ...point(selection.focus));
}

export function NoteEditor({
  value,
  label,
  placeholder,
  hints = new Map(),
  exampleLines = new Set(),
  autoFocus,
  indentSets = true,
  onChange,
  transform,
  onFocus,
  onBlur,
}: {
  value: string;
  label: string;
  placeholder?: string;
  hints?: Map<number, string>;
  exampleLines?: Set<number>;
  autoFocus?: boolean;
  indentSets?: boolean;
  onChange: (value: string, inputType: string) => void;
  transform?: (snapshot: Snapshot, previous: string) => Snapshot;
  onFocus?: () => void;
  onBlur?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const composing = useRef(false);
  const current = useRef(value);
  const undo = useRef<Snapshot[]>([]);
  const redo = useRef<Snapshot[]>([]);
  const before = useRef<Selection>({ anchor: 0, focus: 0 });
  const inputWasSet = useRef(false);
  const captureInput = () => {
    before.current = selectionIn(ref.current!) ?? before.current;
    const index = current.current.slice(0, before.current.focus).split('\n').length - 1;
    inputWasSet.current =
      before.current.anchor === before.current.focus &&
      noteLineKinds(current.current)[index] === 'set';
  };
  const paint = (text: string, selection?: Selection) => {
    const root = ref.current!;
    const lines = text.split('\n');
    const kinds = noteLineKinds(text);
    root.replaceChildren(
      ...lines.map((text, index) => {
        const line = document.createElement('div');
        line.className = `note-line note-${kinds[index]}`;
        line.dataset.kind = kinds[index];
        if (
          (kinds[index] === 'set' || exampleLines.has(index)) &&
          !text.trim() &&
          hints.has(index)
        ) {
          line.classList.add('note-ghost');
          if (exampleLines.has(index)) line.classList.add('note-example');
          line.dataset.ghost = hints.get(index);
        }
        line.append(text ? document.createTextNode(text) : document.createElement('br'));
        return line;
      }),
    );
    // Stored spaces preserve plain-text meaning. Cancel their rendered width so
    // every set has exactly the same single visual indent, including old notes.
    for (let index = 0; index < lines.length; index++) {
      const count = /^[^\S\n]*/.exec(lines[index])![0].length;
      if (kinds[index] !== 'set' || !count) continue;
      const line = root.children[index] as HTMLElement;
      const range = document.createRange();
      range.setStart(line.firstChild!, 0);
      range.setEnd(line.firstChild!, count);
      const width =
        typeof range.getBoundingClientRect === 'function' ? range.getBoundingClientRect().width : 0;
      line.style.textIndent = `-${width}px`;
    }
    if (selection) restoreSelection(root, text, selection);
  };
  useLayoutEffect(() => {
    if (composing.current) return;
    const root = ref.current!;
    const selection = document.activeElement === root ? selectionIn(root) : undefined;
    current.current = value;
    paint(value, selection);
  });
  useLayoutEffect(() => {
    if (!autoFocus) return;
    ref.current!.focus();
    restoreSelection(ref.current!, current.current, { anchor: 0, focus: 0 });
  }, [autoFocus]);

  const commit = (snapshot: Snapshot, inputType: string, record = true) => {
    const next = transform && record ? transform(snapshot, current.current) : snapshot;
    if (record && next.text !== current.current) {
      undo.current.push({ text: current.current, selection: before.current });
      if (undo.current.length > 200) undo.current.shift();
      redo.current = [];
    }
    current.current = next.text;
    paint(next.text, next.selection);
    onChange(next.text, inputType);
  };
  const snapshot = (): Snapshot => ({
    text: current.current,
    selection: selectionIn(ref.current!) ?? {
      anchor: current.current.length,
      focus: current.current.length,
    },
  });
  const travel = (forward: boolean) => {
    const source = forward ? redo.current : undo.current;
    const target = forward ? undo.current : redo.current;
    const next = source.pop();
    if (!next) return;
    target.push(snapshot());
    commit(next, forward ? 'historyRedo' : 'historyUndo', false);
  };
  const enter = () => {
    const next = indentSets ? enterNoteLine(snapshot()) : insertNoteText(snapshot(), '\n');
    commit(next, 'insertLineBreak');
  };
  const outdent = (forward = false) => {
    if (!indentSets) return false;
    const next =
      outdentEmptySet(snapshot()) ?? (!forward ? joinPreviousSetLine(snapshot()) : undefined);
    if (!next) return false;
    commit(next, 'deleteContentBackward');
    return true;
  };
  useLayoutEffect(() => {
    const root = ref.current!;
    const beforeInput = (event: InputEvent) => {
      captureInput();
      if (!event.cancelable || event.isComposing) return;
      if (event.inputType === 'historyUndo' || event.inputType === 'historyRedo') {
        event.preventDefault();
        travel(event.inputType === 'historyRedo');
      } else if (event.inputType === 'insertParagraph' || event.inputType === 'insertLineBreak') {
        event.preventDefault();
        enter();
      } else if (
        (event.inputType === 'deleteContentBackward' ||
          event.inputType === 'deleteContentForward') &&
        outdent(event.inputType === 'deleteContentForward')
      )
        event.preventDefault();
    };
    root.addEventListener('beforeinput', beforeInput);
    return () => root.removeEventListener('beforeinput', beforeInput);
  });
  const read = (inputType: string) => {
    const root = ref.current!;
    const text = plainText(root).replace(/\r\n?/g, '\n');
    const selection = selectionIn(root) ?? { anchor: text.length, focus: text.length };
    const next = indentSets
      ? normalizeEditedLine({ text, selection }, inputWasSet.current)
      : { text, selection };
    commit(next, inputType);
  };

  const lines = value.split('\n');
  const kinds = noteLineKinds(value);
  const samples = placeholder?.split('\n') ?? [];
  const placeholders = new Map<number, string>();
  if (placeholder) {
    if (!lines[0].trim()) placeholders.set(0, samples[0]);
    const exercises = parseWorkoutNote(value).exercises;
    let next = exercises.length ? exercises.at(-1)!.lineIndex + 1 : 1;
    for (let sample = exercises.length + 1; sample < samples.length; sample++) {
      while (next < lines.length && (lines[next].trim() || kinds[next] !== 'exercise')) next++;
      placeholders.set(next, samples[sample]);
      next++;
    }
  }
  const activatePlaceholder = (index: number) => {
    const rows = current.current.split('\n');
    if (!current.current.trim()) index = 0;
    while (rows.length <= index) rows.push('');
    const offset = rows.slice(0, index).join('\n').length + (index ? 1 : 0);
    ref.current!.focus({ preventScroll: true });
    before.current = selectionIn(ref.current!) ?? before.current;
    commit({ text: rows.join('\n'), selection: { anchor: offset, focus: offset } }, 'insertText');
  };
  const editor = (
    <div
      ref={ref}
      className="note-editor"
      role="textbox"
      tabIndex={0}
      aria-label={label}
      aria-placeholder={placeholder}
      aria-multiline="true"
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      spellCheck={false}
      autoCorrect="off"
      autoCapitalize="off"
      {...{ autoComplete: 'off' }}
      inputMode="text"
      enterKeyHint="enter"
      data-1p-ignore
      data-lpignore="true"
      onFocus={onFocus}
      onBlur={onBlur}
      onInput={(event) => {
        if (!composing.current) read((event.nativeEvent as InputEvent).inputType ?? 'insertText');
      }}
      onCompositionStart={() => {
        captureInput();
        composing.current = true;
      }}
      onCompositionEnd={() => {
        composing.current = false;
        read('insertCompositionText');
      }}
      onKeyDown={(event) => {
        captureInput();
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
          event.preventDefault();
          travel(event.shiftKey);
        } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'y') {
          event.preventDefault();
          travel(true);
        } else if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          enter();
        } else if (
          (event.key === 'Backspace' || event.key === 'Delete') &&
          !event.nativeEvent.isComposing &&
          outdent(event.key === 'Delete')
        )
          event.preventDefault();
      }}
      onPaste={(event) => {
        event.preventDefault();
        before.current = selectionIn(ref.current!) ?? before.current;
        const next = insertNoteText(
          snapshot(),
          event.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n'),
        );
        commit(indentSets ? normalizePastedNote(next) : next, 'insertFromPaste');
      }}
      onDrop={(event) => event.preventDefault()}
    />
  );
  if (!placeholder) return editor;
  const count = Math.max(lines.length, ...[...placeholders.keys()].map((index) => index + 1));
  return (
    <div className="note-editor-surface">
      {editor}
      <div className="note-placeholder" aria-hidden="true">
        {Array.from({ length: count }, (_, index) => (
          <div
            key={index}
            className={`note-line note-${kinds[index] ?? 'exercise'}${placeholders.has(index) ? ' note-placeholder-line' : ''}`}
            style={
              kinds[index] === 'set' && /^\s/.test(lines[index] ?? '')
                ? { textIndent: '-0.5em' }
                : undefined
            }
            onPointerDown={
              placeholders.has(index)
                ? (event) => {
                    event.preventDefault();
                    activatePlaceholder(index);
                  }
                : undefined
            }
          >
            {placeholders.get(index) ?? lines[index] ?? '\u200b'}
            {!placeholders.has(index) && !lines[index] && '\u200b'}
          </div>
        ))}
      </div>
    </div>
  );
}
