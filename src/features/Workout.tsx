import { useEffect, useRef, useState } from 'react';
import type { Dataset, ExerciseResult, SetResult, WorkoutSession } from '../db/schema';
import { db } from '../db/database';
import { parseSetEntry } from '../services/setEntryParser';
import { previousSets } from '../services/previousSetLookup';
import { Header, type DialogConfig } from './shared';
export function SetField({
  exercise,
  index,
  value,
  ghost,
  commit,
  remove,
  dirty,
}: {
  exercise: ExerciseResult;
  index: number;
  value?: SetResult;
  ghost?: string;
  commit: (text: string, next: boolean) => Promise<void>;
  remove: () => Promise<void>;
  dirty: (key: string, value: boolean) => void;
}) {
  const [text, setText] = useState(value?.rawEntry ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const key = `${exercise.id}:${index}`;
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setText(value?.rawEntry ?? '');
  }, [value?.rawEntry]);
  useEffect(() => () => dirty(key, false), [key, dirty]);
  const save = async () => {
    if (saving) return;
    let canonical = '';
    try {
      canonical = parseSetEntry(text).rawEntry;
    } catch (e) {
      setError((e as Error).message);
      input.current?.focus();
      return;
    }
    setSaving(true);
    try {
      await commit(text, true);
      setText(canonical);
      dirty(key, false);
      setError('');
    } catch (e) {
      setError((e as Error).message);
      input.current?.focus();
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="set-row">
      <span className="set-number" aria-hidden="true">
        {index + 1}
      </span>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <input
          ref={input}
          id={`set-${exercise.id}-${index}`}
          aria-label={`${exercise.displayNameSnapshot}, set ${index + 1}`}
          aria-invalid={!!error}
          aria-describedby={error ? `error-${key}` : undefined}
          type="text"
          inputMode="text"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint={index + 1 === exercise.plannedSetCount ? 'done' : 'next'}
          placeholder={ghost || 'weight x reps'}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError('');
            dirty(key, e.target.value !== (value?.rawEntry ?? ''));
          }}
          onFocus={(e) => {
            setTimeout(
              () => e.target.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
              250,
            );
          }}
        />
        {error && (
          <p className="inline-error" id={`error-${key}`} role="alert">
            {error}
          </p>
        )}
      </form>
      {value && (
        <button
          className="delete-set"
          aria-label={`Delete ${exercise.displayNameSnapshot} set ${index + 1}`}
          onClick={async () => {
            try {
              await remove();
              setText('');
              dirty(key, false);
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          −
        </button>
      )}
    </div>
  );
}
export function Workout({
  data,
  session,
  back,
  home,
  refresh,
  report,
  ask,
  dirty,
}: {
  data: Dataset;
  session: WorkoutSession;
  back: () => void;
  home: () => void;
  refresh: () => Promise<void>;
  report: (e: unknown) => void;
  ask: (d: DialogConfig) => void;
  dirty: (key: string, value: boolean) => void;
}) {
  const [editing, setEditing] = useState(session.status === 'draft');
  const [pendingFocus, setPendingFocus] = useState<string>();
  const exercises = data.exerciseResults
    .filter((e) => e.sessionId === session.id)
    .sort((a, b) => a.orderIndex - b.orderIndex);
  const sets = data.setResults.filter((s) => s.sessionId === session.id);
  const ghosts = useRef(new Map(exercises.map((e) => [e.id, previousSets(data, session, e)])));
  useEffect(() => {
    if (!pendingFocus) return;
    document.getElementById(pendingFocus)?.focus();
    setPendingFocus(undefined);
  }, [pendingFocus, data]);
  useEffect(() => {
    const scroll = () => {
      if (document.activeElement instanceof HTMLInputElement)
        document.activeElement.scrollIntoView({ block: 'nearest' });
    };
    window.visualViewport?.addEventListener('resize', scroll);
    return () => window.visualViewport?.removeEventListener('resize', scroll);
  }, []);
  const finish = async () => {
    try {
      await db.sessions.update(session.id, {
        status: 'completed',
        finishedAt: new Date().toISOString(),
      });
      await refresh();
      home();
    } catch (e) {
      report(e);
    }
  };
  const done = () => {
    if (session.status === 'completed') {
      setEditing(!editing);
      return;
    }
    const remaining = exercises.reduce((sum, e) => sum + e.plannedSetCount, 0) - sets.length;
    if (remaining)
      ask({
        title: `Finish with ${remaining} sets unfilled?`,
        body: 'Your entered sets are saved. You can edit this workout later.',
        cancelLabel: 'Keep Logging',
        confirmLabel: 'Finish Anyway',
        onConfirm: finish,
      });
    else void finish();
  };
  return (
    <main className="workout-page">
      <Header back={back} title="">
        <button onClick={done}>
          {session.status === 'completed' && !editing ? 'Edit' : 'Done'}
        </button>
      </Header>
      <div className="workout-content">
        <p className="session-date">
          {new Date(session.startedAt).toLocaleString([], {
            month: 'long',
            day: 'numeric',
            year: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
          })}
        </p>
        <h1>{session.titleSnapshot}</h1>
        {session.status === 'draft' && (
          <p className="logging-hint">A set at a time. Return to save.</p>
        )}
        {exercises.map((exercise) => {
          const results = sets.filter((s) => s.exerciseResultId === exercise.id);
          const last = Math.max(-1, ...results.map((s) => s.setIndex));
          const count =
            session.status === 'completed'
              ? exercise.plannedSetCount
              : Math.min(exercise.plannedSetCount, last + 2);
          return (
            <section className="exercise" key={exercise.id}>
              <h2>
                {exercise.displayNameSnapshot}{' '}
                <span>
                  {exercise.plannedSetCount} {exercise.plannedSetCount === 1 ? 'set' : 'sets'}
                </span>
              </h2>
              {Array.from({ length: count }, (_, index) => {
                const value = results.find((s) => s.setIndex === index);
                if (!editing)
                  return value ? (
                    <div className="readonly-set" key={index}>
                      <span className="set-number">{index + 1}</span>
                      <span>{value.rawEntry}</span>
                    </div>
                  ) : null;
                return (
                  <SetField
                    key={index}
                    exercise={exercise}
                    index={index}
                    value={value}
                    ghost={ghosts.current.get(exercise.id)?.[index]}
                    dirty={dirty}
                    remove={async () => {
                      if (value) await db.setResults.delete(value.id);
                      await refresh();
                    }}
                    commit={async (text, advance) => {
                      const parsed = parseSetEntry(text);
                      await db.setResults.put({
                        ...parsed,
                        id: value?.id ?? crypto.randomUUID(),
                        exerciseResultId: exercise.id,
                        sessionId: session.id,
                        setIndex: index,
                        completedAt: new Date().toISOString(),
                      });
                      await refresh();
                      if (advance && index + 1 < exercise.plannedSetCount)
                        setPendingFocus(`set-${exercise.id}-${index + 1}`);
                      else if (document.activeElement instanceof HTMLElement)
                        document.activeElement.blur();
                    }}
                  />
                );
              })}
            </section>
          );
        })}
        <p className="end-note">
          {editing ? 'Entered sets save when you press Return.' : 'A workout, well noted.'}
        </p>
      </div>
    </main>
  );
}
