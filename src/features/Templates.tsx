import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dataset, WorkoutTemplate } from '../db/schema';
import { parseTemplate } from '../services/templateParser';
import { saveTemplate } from '../services/workouts';
import { Header, Icon, Overflow } from './shared';
export function TemplatePicker({
  data,
  back,
  start,
  edit,
  archive,
}: {
  data: Dataset;
  back: () => void;
  start: (t: WorkoutTemplate) => void;
  edit: (t?: WorkoutTemplate) => void;
  archive: (t: WorkoutTemplate) => void;
}) {
  const templates = data.templates
    .filter((t) => !t.isArchived)
    .sort(
      (a, b) =>
        (b.lastUsedAt ?? '').localeCompare(a.lastUsedAt ?? '') || a.title.localeCompare(b.title),
    );
  return (
    <main>
      <Header back={back} title="Templates" />
      <div className="page-content">
        <h1>Start Workout</h1>
        <p className="subtitle">Pick a note. Make it a workout.</p>
        <div className="note-list template-list">
          {templates.map((t) => (
            <article key={t.id} className="note-row">
              <button className="note-main" onClick={() => start(t)}>
                <strong>{t.title}</strong>
                <span className="template-preview">
                  {data.templateExercises
                    .filter((e) => e.templateId === t.id)
                    .sort((a, b) => a.orderIndex - b.orderIndex)
                    .slice(0, 2)
                    .map((e) => e.displayName)
                    .join(' · ')}
                </span>
              </button>
              <Overflow label={`Options for ${t.title}`}>
                <button onClick={() => edit(t)}>Edit</button>
                <button onClick={() => archive(t)}>Archive</button>
              </Overflow>
            </article>
          ))}
          <button className="new-template" onClick={() => edit()}>
            <Icon name="plus" />
            <span>New Workout</span>
          </button>
        </div>
        <p className="quiet-help">
          Write your exercises once.
          <br />
          Your previous sets will be there next time.
        </p>
      </div>
    </main>
  );
}
export function TemplateEditor({
  template,
  back,
  saved,
  refresh,
  report,
  setNavigationGuard,
}: {
  template?: WorkoutTemplate;
  back: () => void;
  saved: () => void;
  refresh: () => Promise<void>;
  report: (e: unknown) => void;
  setNavigationGuard?: (guard?: () => boolean) => void;
}) {
  const [text, setText] = useState(template?.rawText ?? '');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const current = useRef(template);
  const lastSaved = useRef(template?.rawText ?? '');
  const queue = useRef(Promise.resolve());
  let error = '';
  try {
    parseTemplate(text);
  } catch (e) {
    error = (e as Error).message;
  }
  const state = useRef({ text, error });
  state.current = { text, error };
  const persist = useCallback(
    (value: string) => {
      const task = queue.current.then(async () => {
        if (value === lastSaved.current && current.current) return;
        current.current = await saveTemplate(value, current.current);
        lastSaved.current = value;
        await refresh();
      });
      queue.current = task.catch(() => {});
      return task;
    },
    [refresh],
  );
  useEffect(() => {
    if (!current.current || error || text === lastSaved.current) return;
    const timer = setTimeout(async () => {
      try {
        await persist(text);
        setStatus('Saved');
      } catch (e) {
        setStatus('Not saved');
        report(e);
      }
    }, 650);
    return () => clearTimeout(timer);
  }, [text, error, persist, report]);
  useEffect(
    () => () => {
      if (current.current && !state.current.error && state.current.text !== lastSaved.current)
        void persist(state.current.text).catch(report);
    },
    [persist, report],
  );
  useEffect(() => {
    const unload = (e: BeforeUnloadEvent) => {
      if (state.current.text.trim() && state.current.text !== lastSaved.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    setNavigationGuard?.(
      () =>
        !(
          state.current.text.trim() &&
          state.current.error &&
          state.current.text !== lastSaved.current
        ) || window.confirm('Discard this unsaved template text?'),
    );
    window.addEventListener('beforeunload', unload);
    return () => {
      window.removeEventListener('beforeunload', unload);
      setNavigationGuard?.();
    };
  }, [setNavigationGuard]);
  const leave = () => {
    if (
      !setNavigationGuard &&
      text.trim() &&
      error &&
      text !== lastSaved.current &&
      !window.confirm('Discard this unsaved template text?')
    )
      return;
    back();
  };
  return (
    <main className="editor-page">
      <Header back={leave} title={template ? 'Edit Template' : 'New Workout'}>
        <button
          disabled={!!error || busy}
          onClick={async () => {
            setBusy(true);
            try {
              await persist(text);
              saved();
            } catch (e) {
              report(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          Save
        </button>
      </Header>
      <div className="editor-content">
        <textarea
          aria-label="Workout template"
          autoFocus
          placeholder={'Workout name\nIncline db bench 2\nPull up'}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setStatus('');
          }}
          autoCapitalize="sentences"
          spellCheck={false}
        />
        <p className="editor-hint">
          Write your exercises. Add a set count if you want, like “Incline db bench 2”.
        </p>
        {text && error && (
          <p role="alert" className="inline-error">
            {error}
          </p>
        )}
        <div className="editor-bottom">
          <button onClick={leave}>Cancel</button>
          <span className="muted">{status}</span>
        </div>
      </div>
    </main>
  );
}
