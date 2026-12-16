import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Dataset, WorkoutSession } from '../db/schema';
import { db } from '../db/database';
import { previousSets } from '../services/previousSetLookup';
import { matchNoteExercises, parseWorkoutNote, sessionNote } from '../services/workoutNote';
import { saveWorkoutNote } from '../services/saveWorkoutNote';
import { Header } from './shared';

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
  const [text, setText] = useState(() => sessionNote(data, session));
  const [saving, setSaving] = useState(false);
  const [caretLine, setCaretLine] = useState(-1);
  const input = useRef<HTMLTextAreaElement>(null);
  const latest = useRef(text);
  const saved = useRef(text);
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
      const field = input.current;
      const viewport = window.visualViewport;
      if (!focused.current || !field || !viewport) return;
      const line = field.value.slice(0, field.selectionStart).split('\n').length - 1;
      const rect = field.previousElementSibling?.children.item(line)?.getBoundingClientRect();
      if (!rect) return;
      const bottom = viewport.offsetTop + viewport.height - 24;
      if (rect.bottom > bottom) window.scrollBy(0, rect.bottom - bottom);
      else if (rect.top < viewport.offsetTop + 12)
        window.scrollBy(0, rect.top - viewport.offsetTop - 12);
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
  useLayoutEffect(() => {
    const field = input.current;
    if (!field) return;
    const resize = () => {
      field.style.height = '0px';
      field.style.height = `${field.scrollHeight}px`;
    };
    resize();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(resize);
    if (field.previousElementSibling) observer?.observe(field.previousElementSibling);
    window.addEventListener('resize', resize);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, [text]);
  const parsed = parseWorkoutNote(text);
  const original = history.current.exerciseResults.filter((e) => e.sessionId === session.id);
  const matches = matchNoteExercises(parsed.exercises, original);
  const hints = new Map<number, string>();
  for (const slot of parsed.slots) {
    // A blank paragraph is just whitespace; only suggest a set immediately below
    // a label/set or on the blank line where the user is currently typing.
    if (!parsed.lines[slot.lineIndex - 1]?.trim() && slot.lineIndex !== caretLine) continue;
    const exercise = parsed.exercises[slot.exerciseIndex];
    const old = matches[slot.exerciseIndex];
    const ghost = previousSets(history.current, session, {
      id: old?.id ?? '',
      sessionId: session.id,
      templateExerciseId: old?.templateExerciseId ?? null,
      displayNameSnapshot: exercise.displayName,
      normalizedNameSnapshot: exercise.normalizedName,
      plannedSetCount: exercise.plannedSetCount,
      orderIndex: exercise.orderIndex,
    })[slot.setIndex];
    if (ghost) hints.set(slot.lineIndex, ghost);
  }
  const leave = async (finish: boolean) => {
    if (saving) return;
    setSaving(true);
    try {
      clearTimeout(timer.current);
      focused.current = false;
      await persist(latest.current);
      if (finish && session.status === 'draft')
        await db.sessions.update(session.id, {
          status: 'completed',
          finishedAt: new Date().toISOString(),
        });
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
      <Header back={() => void leave(false)} title="">
        <button disabled={saving} onClick={() => void leave(true)}>
          Done
        </button>
      </Header>
      <div className="workout-content">
        <p className="session-date">
          {new Date(session.startedAt).toLocaleString([], {
            month: 'long',
            day: 'numeric',
            year: 'numeric',
          })}
        </p>
        <div className="note-editor">
          <div className="note-mirror" aria-hidden="true">
            {parsed.lines.map((line, index) => (
              <span key={index}>
                {line || <span className="note-ghost">{hints.get(index) || '\u200b'}</span>}
                {'\n'}
              </span>
            ))}
          </div>
          <textarea
            ref={input}
            aria-label="Workout note"
            value={text}
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
            autoComplete="off"
            onSelect={(e) =>
              setCaretLine(
                e.currentTarget.value.slice(0, e.currentTarget.selectionStart).split('\n').length -
                  1,
              )
            }
            onFocus={() => {
              focused.current = true;
              dirty(key, true);
            }}
            onBlur={() => {
              focused.current = false;
              void persist(latest.current).catch(report);
            }}
            onChange={(e) => {
              const value = e.currentTarget.value;
              latest.current = value;
              setText(value);
              dirty(key, true);
              clearTimeout(timer.current);
              if (
                (e.nativeEvent as InputEvent).inputType === 'insertLineBreak' ||
                value.endsWith('\n')
              )
                void persist(value).catch(report);
              else
                timer.current = setTimeout(() => {
                  void persist(value).catch(report);
                }, 250);
            }}
          />
        </div>
      </div>
    </main>
  );
}
