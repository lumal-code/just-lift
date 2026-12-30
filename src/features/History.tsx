import { useState } from 'react';
import type { Dataset, WorkoutSession } from '../db/schema';
import { dateGroup } from '../services/dateGrouping';
import { Trackers } from './Trackers';
import { Icon, Overflow } from './shared';
export function History({
  data,
  open,
  compose,
  settings,
  remove,
  finish,
}: {
  data: Dataset;
  open: (s: WorkoutSession) => void;
  compose: () => void;
  settings: () => void;
  remove: (s: WorkoutSession) => void;
  finish: (s: WorkoutSession) => Promise<void>;
}) {
  const [finishing, setFinishing] = useState<Set<string>>(() => new Set());
  const [backupDismissed, setBackupDismissed] = useState(() => {
    try {
      return localStorage.getItem('liftnote-backup-reminder-dismissed') === 'yes';
    } catch {
      return false;
    }
  });
  const sessions = [...data.sessions].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const drafts = sessions.filter((session) => session.status === 'draft');
  const completed = sessions.filter((session) => session.status === 'completed');
  const groups = new Map<string, WorkoutSession[]>();
  for (const session of completed) {
    const group = dateGroup(session.startedAt);
    groups.set(group, [...(groups.get(group) ?? []), session]);
  }
  const row = (session: WorkoutSession, group?: string) => {
    const first = data.exerciseResults
      .filter((exercise) => exercise.sessionId === session.id)
      .sort((a, b) => a.orderIndex - b.orderIndex)[0];
    const set = data.setResults
      .filter((set) => set.exerciseResultId === first?.id)
      .sort((a, b) => a.setIndex - b.setIndex)[0];
    const date = new Date(session.startedAt);
    const day = group ?? dateGroup(session.startedAt);
    const recent = day === 'Today' || day === 'Yesterday';
    const draft = session.status === 'draft';
    const busy = finishing.has(session.id);
    return (
      <article
        className={`note-row${draft ? ' draft-row' : ''}`}
        key={session.id}
        aria-label={session.titleSnapshot}
      >
        <button className="note-main" disabled={busy} onClick={() => open(session)}>
          <strong>{session.titleSnapshot}</strong>
          <span className="note-preview">
            <time dateTime={session.startedAt}>
              {recent
                ? date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
                : date.toLocaleDateString([], { month: 'numeric', day: 'numeric' })}
            </time>
            <span>
              {first?.displayNameSnapshot} {set?.rawEntry}
            </span>
          </span>
          {draft && <span className="draft-label">Tap to resume</span>}
        </button>
        {draft ? (
          <div className="draft-actions">
            <button
              disabled={busy}
              onClick={async () => {
                if (busy) return;
                setFinishing((ids) => new Set(ids).add(session.id));
                try {
                  await finish(session);
                } finally {
                  setFinishing((ids) => {
                    const next = new Set(ids);
                    next.delete(session.id);
                    return next;
                  });
                }
              }}
            >
              {busy ? 'Finishing…' : 'Finish'}
            </button>
            <button className="danger" disabled={busy} onClick={() => remove(session)}>
              Delete
            </button>
          </div>
        ) : (
          <Overflow label={`Options for ${session.titleSnapshot}`}>
            <button className="danger" onClick={() => remove(session)}>
              Delete
            </button>
          </Overflow>
        )}
      </article>
    );
  };
  return (
    <main className="history-page">
      <header className="history-header">
        <div className="eyebrow">LIFTNOTE</div>
        <button className="settings-button icon-button" aria-label="Settings" onClick={settings}>
          <Icon name="more" />
        </button>
        <h1>Workouts</h1>
      </header>
      {!sessions.length ? (
        <div className="empty">
          <div className="empty-icon">
            <Icon name="note" />
          </div>
          <h2>No workouts yet</h2>
          <p>
            A little structure.
            <br />
            More room to just lift.
          </p>
          <button className="primary" onClick={compose}>
            Start Workout
          </button>
        </div>
      ) : (
        <div className="history-content">
          <div className="history-groups">
            {drafts.length > 0 && (
              <section aria-labelledby="in-progress-title">
                <h2 className="group-title" id="in-progress-title">
                  In Progress
                </h2>
                <div className="in-progress-list">{drafts.map((session) => row(session))}</div>
              </section>
            )}
            <Trackers data={data} />
            {[...groups].map(([group, rows]) => (
              <section key={group} aria-label={group}>
                <h2 className="group-title">{group}</h2>
                <div className="note-list">{rows.map((session) => row(session, group))}</div>
              </section>
            ))}
          </div>
          {!backupDismissed && completed.length >= 3 && (
            <aside className="backup-reminder">
              <div>
                <strong>Keep a copy of your progress.</strong>
                <p>Export a backup from Settings.</p>
              </div>
              <button onClick={settings}>Backup</button>
              <button
                aria-label="Dismiss backup reminder"
                onClick={() => {
                  setBackupDismissed(true);
                  try {
                    localStorage.setItem('liftnote-backup-reminder-dismissed', 'yes');
                  } catch {
                    /* Optional preference only. */
                  }
                }}
              >
                <Icon name="close" />
              </button>
            </aside>
          )}
        </div>
      )}
      <footer className="history-footer">
        <span>
          {sessions.length
            ? `${sessions.length} workout${sessions.length === 1 ? '' : 's'}`
            : 'Your own lifting notebook'}
        </span>
        <button className="compose" aria-label="Compose workout" onClick={compose}>
          <Icon name="compose" />
        </button>
      </footer>
    </main>
  );
}
