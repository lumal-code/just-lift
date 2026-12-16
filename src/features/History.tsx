import { useState } from 'react';
import type { Dataset, WorkoutSession } from '../db/schema';
import { dateGroup } from '../services/dateGrouping';
import { Icon, Overflow } from './shared';
export function History({
  data,
  open,
  compose,
  settings,
  remove,
}: {
  data: Dataset;
  open: (s: WorkoutSession) => void;
  compose: () => void;
  settings: () => void;
  remove: (s: WorkoutSession) => void;
}) {
  const [search, setSearch] = useState('');
  const [backupDismissed, setBackupDismissed] = useState(() => {
    try {
      return localStorage.getItem('liftnote-backup-reminder-dismissed') === 'yes';
    } catch {
      return false;
    }
  });
  const query = search.toLowerCase().trim();
  const sessions = [...data.sessions]
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .filter((s) => {
      const exercises = data.exerciseResults.filter((e) => e.sessionId === s.id);
      return [
        s.titleSnapshot,
        s.noteText ?? '',
        ...exercises.map((e) => e.displayNameSnapshot),
        ...data.setResults.filter((set) => set.sessionId === s.id).map((set) => set.rawEntry),
      ].some((text) => text.toLowerCase().includes(query));
    });
  const groups = new Map<string, WorkoutSession[]>();
  for (const session of sessions) {
    const group = dateGroup(session.startedAt);
    groups.set(group, [...(groups.get(group) ?? []), session]);
  }
  return (
    <main className="history-page">
      <header className="history-header">
        <div className="eyebrow">LIFTNOTE</div>
        <button className="settings-button icon-button" aria-label="Settings" onClick={settings}>
          <Icon name="more" />
        </button>
        <h1>Workouts</h1>
        <label className="search">
          <Icon name="search" />
          <input
            type="search"
            aria-label="Search workouts"
            placeholder="Search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </header>
      {!data.sessions.length ? (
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
      ) : !sessions.length ? (
        <div className="empty">
          <h2>No workouts found</h2>
          <p>Try another title, exercise, or set.</p>
        </div>
      ) : (
        <div className="history-groups">
          {[...groups].map(([group, rows]) => (
            <section key={group}>
              <h2 className="group-title">{group}</h2>
              <div className="note-list">
                {rows.map((session) => {
                  const first = data.exerciseResults
                    .filter((e) => e.sessionId === session.id)
                    .sort((a, b) => a.orderIndex - b.orderIndex)[0];
                  const set = data.setResults
                    .filter((s) => s.exerciseResultId === first?.id)
                    .sort((a, b) => a.setIndex - b.setIndex)[0];
                  const date = new Date(session.startedAt);
                  const recent = group === 'Today' || group === 'Yesterday';
                  return (
                    <article className="note-row" key={session.id}>
                      <button className="note-main" onClick={() => open(session)}>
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
                        {session.status === 'draft' && (
                          <span className="draft-label">In Progress</span>
                        )}
                      </button>
                      <Overflow label={`Options for ${session.titleSnapshot}`}>
                        <button className="danger" onClick={() => remove(session)}>
                          Delete
                        </button>
                      </Overflow>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
      {!backupDismissed &&
        !query &&
        data.sessions.filter((s) => s.status === 'completed').length >= 3 && (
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
      <footer className="history-footer">
        <span>
          {data.sessions.length
            ? `${data.sessions.length} workout${data.sessions.length === 1 ? '' : 's'}`
            : 'Your own lifting notebook'}
        </span>
        <button className="compose" aria-label="Compose workout" onClick={compose}>
          <Icon name="compose" />
        </button>
      </footer>
    </main>
  );
}
