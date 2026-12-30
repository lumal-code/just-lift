import { useRef, useState } from 'react';
import type { Dataset } from '../db/schema';
import { db } from '../db/database';
import { exportBackup, replaceBackup, validateBackup } from '../services/backupService';
import { Header, type DialogConfig } from './shared';
export function Settings({
  data,
  back,
  ask,
  refresh,
  report,
}: {
  data: Dataset;
  back: () => void;
  ask: (d: DialogConfig) => void;
  refresh: () => Promise<void>;
  report: (e: unknown) => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState('');
  const installed =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone;
  return (
    <main>
      <Header back={back} title="Settings" />
      <div className="page-content settings-content">
        <h1>Your notebook.</h1>
        <p className="subtitle">On this device. Yours to keep.</p>
        <h2 className="group-title">Backup & restore</h2>
        <div className="settings-list">
          <button
            onClick={async () => {
              try {
                await exportBackup(data);
              } catch (e) {
                report(e);
              }
            }}
          >
            Export Backup<span aria-hidden="true">↗</span>
          </button>
          <button onClick={() => fileInput.current?.click()}>
            Import Backup<span aria-hidden="true">↙</span>
          </button>
        </div>
        <p className="quiet-help">
          Backups are your safety net. Clearing website data, removing the app, or losing this
          device can erase your workouts. Export regularly.
        </p>
        <input
          hidden
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          aria-label="Import JSON backup"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            try {
              if (!file.name.toLowerCase().endsWith('.json'))
                throw new Error('Choose a .json backup file.');
              const backup = validateBackup(JSON.parse(await file.text()));
              ask({
                title: 'Replace all current data?',
                body: `This backup contains ${backup.templates.length} templates, ${backup.sessions.length} sessions, ${backup.setResults.length} sets, and ${backup.measurements.length} measurements. Current data will be replaced. Export a backup first if you want to keep it.`,
                confirmLabel: 'Replace Data',
                destructive: true,
                onConfirm: async () => {
                  await replaceBackup(backup);
                  await refresh();
                  setMessage('Backup restored successfully.');
                },
              });
            } catch (e) {
              report(e instanceof SyntaxError ? new Error('This file is not valid JSON.') : e);
            }
          }}
        />
        {message && <p role="status">{message}</p>}
        <h2 className="group-title">On this device</h2>
        <div className="info-list">
          <div>
            <span>Storage</span>
            <span>
              {data.templates.length} templates · {data.sessions.length} sessions
            </span>
          </div>
          <div>
            <span>Installation</span>
            <span>{installed ? 'Installed' : 'Open in Safari to install'}</span>
          </div>
        </div>
        {!installed && (
          <div className="install-help">
            <p>In Safari, add LiftNote to your Home Screen:</p>
            <ol>
              <li>Tap Share.</li>
              <li>Tap Add to Home Screen.</li>
              <li>Enable Open as Web App if shown.</li>
              <li>Tap Add.</li>
            </ol>
          </div>
        )}
        <div className="settings-list danger-zone">
          <button
            className="danger"
            onClick={() =>
              ask({
                title: 'Delete all data?',
                body: 'All templates, sessions, sets, and measurements on this device will be permanently deleted. Export a backup before continuing.',
                confirmLabel: 'Delete All Data',
                destructive: true,
                typed: true,
                onConfirm: async () => {
                  await db.transaction('rw', db.tables, async () => {
                    for (const table of db.tables) await table.clear();
                  });
                  await refresh();
                  setMessage('All local data deleted.');
                },
              })
            }
          >
            Delete All Data
          </button>
        </div>
        <p className="version">
          LiftNote 1.0.0 · {__BUILD_COMMIT__}
          <br />
          Private by design. Ready offline.
        </p>
      </div>
    </main>
  );
}
