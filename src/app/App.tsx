import { useCallback, useEffect, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { db, readDataset, deleteSession } from '../db/database';
import {
  emptyDataset,
  type Dataset,
  type WorkoutTemplate,
  type WorkoutSession,
} from '../db/schema';
import { finishSession, startSession } from '../services/workouts';
import { useNavigation } from './navigation';
import { Dialog, Icon, type DialogConfig } from '../features/shared';
import { History } from '../features/History';
import { TemplateEditor, TemplatePicker } from '../features/Templates';
import { Workout } from '../features/Workout';
import { Settings } from '../features/Settings';
export function App() {
  const [data, setData] = useState<Dataset>(emptyDataset);
  const [ready, setReady] = useState(false);
  const [fatal, setFatal] = useState('');
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState<DialogConfig>();
  const [dirtyCount, setDirtyCount] = useState(0);
  const dirtyFields = useRef(new Set<string>());
  const starting = useRef(false);
  const { view, go, back, home, setNavigationGuard } = useNavigation();
  const updateRequested = useRef(false);
  const reloading = useRef(false);
  const reloadAfterActivation = useCallback(() => {
    if (updateRequested.current && !reloading.current) {
      reloading.current = true;
      window.location.reload();
    }
  }, []);
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onNeedReload: reloadAfterActivation,
    onRegisterError: () => {
      /* Offline startup never depends on registration succeeding. */
    },
  });
  useEffect(() => {
    // Workbox may classify rapid deployments as external; controllerchange still
    // confirms activation. Reload once, and only after this user requested it.
    navigator.serviceWorker?.addEventListener('controllerchange', reloadAfterActivation);
    return () =>
      navigator.serviceWorker?.removeEventListener('controllerchange', reloadAfterActivation);
  }, [reloadAfterActivation]);
  const report = useCallback(
    (e: unknown) =>
      setError(
        e instanceof Error
          ? e.message
          : 'Could not save. Check available device storage and try again.',
      ),
    [],
  );
  const refresh = useCallback(async () => {
    setData(await readDataset());
  }, []);
  const dirty = useCallback((key: string, value: boolean) => {
    if (value) dirtyFields.current.add(key);
    else dirtyFields.current.delete(key);
    setDirtyCount(dirtyFields.current.size);
  }, []);
  const initialize = useCallback(async () => {
    setFatal('');
    try {
      await db.open();
      await refresh();
      setReady(true);
      void navigator.storage?.persist?.().catch(() => false);
    } catch (e) {
      setFatal(e instanceof Error ? e.message : 'Device storage is unavailable.');
    }
  }, [refresh]);
  useEffect(() => {
    void initialize();
  }, [initialize]);
  const open = (session: WorkoutSession) => go({ name: 'session', sessionId: session.id });
  const start = async (template: WorkoutTemplate) => {
    if (starting.current) return;
    starting.current = true;
    try {
      const session = await startSession(template);
      await refresh();
      open(session);
    } catch (e) {
      report(e);
    } finally {
      starting.current = false;
    }
  };
  const chooseTemplate = (template: WorkoutTemplate) => {
    const existing = data.sessions
      .filter((s) => s.templateId === template.id && s.status === 'draft')
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
    if (existing)
      setDialog({
        title: 'A workout is in progress',
        body: (
          <>
            <p>You already have a draft of {template.title}.</p>
            <button
              className="primary"
              onClick={() => {
                setDialog(undefined);
                open(existing);
              }}
            >
              Resume Existing
            </button>
          </>
        ),
        confirmLabel: 'Start Another',
        onConfirm: () => start(template),
      });
    else void start(template);
  };
  const remove = (session: WorkoutSession) =>
    setDialog({
      title: `Delete “${session.titleSnapshot}”?`,
      body: 'This workout and its entered sets will be permanently deleted.',
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: async () => {
        await deleteSession(session.id);
        await refresh();
      },
    });
  if (fatal)
    return (
      <main className="blocking-error">
        <Icon name="note" />
        <h1>Unable to open your notebook</h1>
        <p>{fatal}</p>
        <p>
          Try reopening LiftNote or enabling website storage in Safari. Your data has not been
          reset. If storage was cleared, you can restore a JSON backup from Settings once storage is
          available.
        </p>
        <button className="primary" onClick={() => void initialize()}>
          Retry
        </button>
      </main>
    );
  if (!ready)
    return (
      <main className="loading" role="status">
        Opening your notebook…
      </main>
    );
  const session =
    view.name === 'session' ? data.sessions.find((s) => s.id === view.sessionId) : undefined;
  return (
    <>
      <div className="app-shell">
        {view.name === 'history' && (
          <History
            data={data}
            open={open}
            compose={() => go({ name: 'picker' })}
            settings={() => go({ name: 'settings' })}
            remove={remove}
            finish={async (session) => {
              try {
                await finishSession(session.id);
                await refresh();
              } catch (error) {
                report(error);
              }
            }}
          />
        )}
        {view.name === 'picker' && (
          <TemplatePicker
            data={data}
            back={back}
            start={chooseTemplate}
            edit={(t) => go({ name: 'editor', templateId: t?.id })}
            archive={async (t) => {
              try {
                await db.templates.update(t.id, { isArchived: true });
                await refresh();
              } catch (e) {
                report(e);
              }
            }}
          />
        )}
        {view.name === 'editor' && (
          <TemplateEditor
            key={view.templateId ?? 'new'}
            template={data.templates.find((t) => t.id === view.templateId)}
            back={back}
            saved={back}
            refresh={refresh}
            report={report}
            setNavigationGuard={setNavigationGuard}
          />
        )}
        {view.name === 'session' &&
          (session ? (
            <Workout
              key={session.id}
              data={data}
              session={session}
              back={home}
              home={home}
              refresh={refresh}
              report={report}
              dirty={dirty}
            />
          ) : (
            <main className="empty">
              <h1>Workout unavailable</h1>
              <p>It may have been deleted or replaced by a backup.</p>
              <button onClick={home}>Back to Workouts</button>
            </main>
          ))}
        {view.name === 'settings' && (
          <Settings data={data} back={back} ask={setDialog} refresh={refresh} report={report} />
        )}
      </div>
      {needRefresh && (
        <aside className="update-banner" role="status">
          <span>
            {dirtyCount ? 'Update available. Leave the note to update.' : 'Update available'}
          </span>
          <button
            disabled={dirtyCount > 0}
            onClick={() => {
              updateRequested.current = true;
              void updateServiceWorker(true).catch((e) => {
                updateRequested.current = false;
                report(e);
              });
            }}
          >
            Update
          </button>
        </aside>
      )}
      {error && (
        <div role="alert" className="error-toast">
          <span>{error}</span>
          <button aria-label="Dismiss error" onClick={() => setError('')}>
            <Icon name="close" />
          </button>
        </div>
      )}
      {dialog && <Dialog config={dialog} close={() => setDialog(undefined)} report={report} />}
    </>
  );
}
