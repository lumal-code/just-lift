import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dataset, WorkoutSession } from '../db/schema';
import { finishSession } from '../services/workouts';
import {
  noteExpectations,
  parseWorkoutNote,
  revealSetLines,
  sessionNote,
} from '../services/workoutNote';
import { saveWorkoutNote } from '../services/saveWorkoutNote';
import { Header } from './shared';
import { NoteEditor } from './NoteEditor';

export function Workout({
  data,
  session,
  back,
  home,
  refresh,
  report,
  dirty,
}: {
  data: Dataset;
  session: WorkoutSession;
  back: () => void;
  home: () => void;
  refresh: () => Promise<void>;
  report: (e: unknown) => void;
  dirty: (key: string, value: boolean) => void;
}) {
  const originalText = useRef(sessionNote(data, session));
  const [text, setText] = useState(() =>
    session.status === 'draft'
      ? revealSetLines(
          originalText.current,
          noteExpectations(data, session, originalText.current),
          undefined,
          true,
        ).text
      : originalText.current,
  );
  const [saving, setSaving] = useState(false);
  const latest = useRef(text);
  const saved = useRef(originalText.current);
  const focused = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const queue = useRef(Promise.resolve());
  const history = useRef(data);
  const key = `note:${session.id}`;
  const persist = useCallback(
    (value: string) => {
      const task = queue.current.then(async () => {
        if (saved.current === value) {
          dirty(key, focused.current || latest.current !== value);
          return;
        }
        await saveWorkoutNote(session.id, value);
        saved.current = value;
        dirty(key, focused.current || latest.current !== value);
        await refresh();
      });
      queue.current = task.catch(() => {});
      return task;
    },
    [session.id, key, dirty, refresh],
  );
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      focused.current = false;
      void persist(latest.current).catch(report);
      dirty(key, false);
    },
    [persist, report, dirty, key],
  );
  useEffect(() => {
    const flush = () => {
      void persist(latest.current).catch(report);
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (latest.current !== saved.current) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    const scroll = () => {
      const field = document.querySelector<HTMLElement>('[aria-label="Workout note"]');
      const viewport = window.visualViewport;
      const selection = window.getSelection();
      if (!focused.current || !field || !viewport || !selection?.focusNode) return;
      const node = selection.focusNode;
      const line = (node instanceof Element ? node : node.parentElement)?.closest('.note-line');
      const rect = line?.getBoundingClientRect();
      if (!rect) return;
      const bottom = viewport.offsetTop + viewport.height - 24;
      const scroller = field.closest('.app-shell');
      const top =
        document.querySelector('.toolbar')?.getBoundingClientRect().bottom ??
        viewport.offsetTop + 76;
      if (rect.bottom > bottom) scroller?.scrollBy(0, rect.bottom - bottom);
      else if (rect.top < top) scroller?.scrollBy(0, rect.top - top);
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', unload);
    window.visualViewport?.addEventListener('resize', scroll);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', unload);
      window.visualViewport?.removeEventListener('resize', scroll);
    };
  }, [persist, report]);
  const parsed = parseWorkoutNote(text);
  const expected = noteExpectations(history.current, session, text);
  const hints = new Map<number, string>();
  const exampleLines = new Set<number>();
  for (const slot of parsed.slots) {
    const ghost = expected[slot.exerciseIndex]?.[slot.setIndex];
    if (ghost) hints.set(slot.lineIndex, ghost);
    else if (
      slot.setIndex === 0 &&
      !Object.keys(expected[slot.exerciseIndex] ?? {}).length &&
      !parsed.exercises[slot.exerciseIndex].sets.length
    ) {
      hints.set(slot.lineIndex, '999x9');
      exampleLines.add(slot.lineIndex);
    }
  }
  const leave = async (finish: boolean) => {
    if (saving) return;
    setSaving(true);
    try {
      clearTimeout(timer.current);
      focused.current = false;
      await persist(latest.current);
      if (finish) await finishSession(session.id);
      await refresh();
      if (finish) home();
      else back();
    } catch (error) {
      report(error);
      setSaving(false);
    }
  };
  return (
    <main className="workout-page">
      <Header
        back={() => void leave(false)}
        title={new Date(session.startedAt).toLocaleDateString([], {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        })}
      >
        <button disabled={saving} onClick={() => void leave(true)}>
          Done
        </button>
      </Header>
      <div className="workout-content">
        <NoteEditor
          label="Workout note"
          indentSets
          value={text}
          hints={hints}
          exampleLines={exampleLines}
          transform={(snapshot, previous) => {
            // Grow only the exercise being logged. Inserting/renaming a heading
            // must never reflow unrelated blocks or steal their set positions.
            const parsed = parseWorkoutNote(snapshot.text);
            const line = snapshot.text.slice(0, snapshot.selection.focus).split('\n').length - 1;
            const owner = parsed.exercises.findIndex((exercise) =>
              exercise.sets.some((set) => set.lineIndex === line),
            );
            if (owner < 0) return snapshot;
            const changed = new Set([owner]);
            const result = revealSetLines(
              snapshot.text,
              noteExpectations(history.current, session, snapshot.text),
              changed,
            );
            const shift = (offset: number) =>
              offset +
              result.insertions
                .filter((insertion) => insertion.offset < offset)
                .reduce((sum, insertion) => sum + insertion.length, 0);
            return {
              text: result.text,
              selection: {
                anchor: shift(snapshot.selection.anchor),
                focus: shift(snapshot.selection.focus),
              },
            };
          }}
          onFocus={() => {
            focused.current = true;
            dirty(key, true);
          }}
          onBlur={() => {
            focused.current = false;
            void persist(latest.current).catch(report);
          }}
          onChange={(value, inputType) => {
            latest.current = value;
            setText(value);
            dirty(key, true);
            clearTimeout(timer.current);
            if (inputType === 'insertLineBreak' || value.endsWith('\n'))
              void persist(value).catch(report);
            else
              timer.current = setTimeout(() => {
                void persist(value).catch(report);
              }, 250);
          }}
        />
      </div>
    </main>
  );
}
