# LiftNote

A private lifting notebook for iPhone. Write a workout as plain text, log each set with one short entry, and see your previous performance as a placeholder. No accounts, backend, analytics, timers, or third-party network resources.

## Develop

Use Node.js 24 and npm. No secrets or environment variables are required for local use.

```sh
npm ci
npm run dev
```

Open the printed local URL. Development does not register a service worker; test installation and offline behavior against the production build.

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm run preview
```

Vitest covers parsers, stable exercise reconciliation, historical lookup, local date grouping, IndexedDB transactions, backup validation and rollback, cascade deletion, schema compatibility, and component interactions. Playwright serves the production build at an iPhone viewport and covers logging, placeholders, refresh recovery, completed editing, backup replacement, manifest/icons, and offline reload. Each test uses an isolated database or browser context. The sample Upper Day fixture is in `src/test/fixtures.ts` and is never inserted into production storage.

## Deploy to GitHub Pages

The workflow in `.github/workflows/deploy.yml` runs on pushes to `main` and manual dispatch. It installs the lockfile, runs unit/component/browser tests, builds for the repository path, and publishes only `dist`.

1. Push this implementation to the GitHub repository.
2. In GitHub repository **Settings → Pages → Build and deployment**, choose **GitHub Actions**.
3. Run the workflow, or push to `main`.
4. For this repository the expected URL is `https://lumal-code.github.io/just-lift/` once deployed. This URL is not provisioned by local development.

The workflow derives `VITE_BASE_PATH` from the repository name. To build locally for the same URL:

```sh
VITE_BASE_PATH=/just-lift/ npm run build
PLAYWRIGHT_BASE_PATH=/just-lift/ npm run test:e2e
VITE_BASE_PATH=/just-lift/ npm run preview
```

For a custom domain or a `username.github.io` repository, change the workflow's `VITE_BASE_PATH` to `/` and configure the domain in GitHub Pages. A renamed project repository uses its new name automatically. Always keep the trailing slash. The manifest ID, scope, start URL, asset URLs, Apple touch icon, and service worker use this base path. Keep the production origin and path stable after installation: browser data is tied to the origin, and changing manifest identity can create a separate installation.

## Install on iPhone

1. Open the deployed HTTPS URL in Safari while online and wait for it to load.
2. Tap **Share → Add to Home Screen**.
3. Enable **Open as Web App** if shown, then tap **Add**.
4. Launch LiftNote from its Home Screen icon.
5. Create a small test workout, log a set with Return, close and reopen the app, and check that the set remains.
6. Turn on airplane mode and reopen the app. Your templates and workouts should remain available.
7. Export a first backup before relying on the app for real workout data.

The app keeps a solid toolbar above its own scrolling area, including the top safe area. Notes disable autocomplete, autocorrection, and spelling suggestions and use a Return key hint. iOS can still show system keyboard accessories; a website cannot force those off.

Physical iPhone checks are still required: standalone launch, keyboard resizing, focus and scrolling, safe areas, increased text size, VoiceOver, force-close recovery, and airplane-mode launch. Chromium's mobile emulation cannot certify these. No Apple developer account or signing workflow is needed.

## Use

Workouts in progress appear in a separate **In Progress** section with yellow borders. Tap a workout to resume it, or use **Finish** and **Delete** beside it. Finishing moves it into the dated history; deletion asks for confirmation. The three-dot menus close when you tap outside them or press Escape.

From Workouts, tap compose, then **New Workout**. Write a title on the first line and exercises below it. Put each exercise on its own line; no set counts are needed. A title-only template can start an empty workout to write as you go. Templates can also contain starter set lines; those lines are copied into the workout as entered text.

```text
Upper Day
Incline db bench
Pull up
Curl
```

The workout is one borderless, editable note. Its first non-empty line is the title. Unindented word lines are exercise labels; a label ending with a colon starts a tracker. Set lines belong to the preceding label. Return after an exercise creates a set line; Return after a set creates a new exercise line. Backspace on an empty set line moves it left without joining it to the previous exercise; select, rename, delete, paste, or undo text as in a plain text note. The title is larger, exercise names are emphasized, and sets are indented. You can add exercises and sets at any point; there is no required set count.

```text
Upper Day

Incline db bench
75x8
77.5x7

Pull up
15
```

A bare integer such as `15` is recorded as `0x15`; the note keeps exactly what you typed. Weighted entries also support `75 x 8`, `17.5x8`, `BWx8`, `BW+45x8`, and `×`. Partial numeric entries such as `200x` stay at the set level and are only logged once complete. Typing a clear exercise name moves it to the exercise level, so new exercises are never silently ignored. Existing unindented set entries remain readable. Blank lines can preserve gaps between set positions.

Previous sets appear as grey hints on empty lines beneath exercise labels or entered sets. Every exercise shows all remembered set positions from the start, including earlier exercises. An exercise without any logged history shows a grey `999x9` example in its first empty line; that example is never copied into the note or stored as a logged set. Return reuses an already-open hint line as a new exercise line; entering another numeric set indents it once. Hints are visual only: copying, saving, and exporting the note includes only entered text. To add an exercise, press Return after a set, or Backspace on an empty set line, then type its name. Automatically opened lines for exercises without any set history begin at the exercise level and indent when a set is detected. Existing exercises are matched by name first, with unmatched same-position labels treated as renames to retain their history identity.

The exact note and its parsed exercise/set records autosave together, after a short typing pause and immediately on a newline. Back and Done flush the latest edits before leaving. Done finishes a draft without requiring a planned number of sets. Adding or changing a valid set in a completed workout reopens it as In Progress and clears its finish time. Editing just a title or a tracker leaves its completion time unchanged. Done or Finish completes it again. A forced close before a pending storage write finishes can lose the latest keystrokes.

Template Save returns to the picker. Existing templates autosave, including when leaving before the debounce finishes. Archiving hides a template without changing old sessions. There is no archive-management screen in this MVP.

## Trackers

At the bottom of a workout, outdent and write a label ending in a colon, then enter a measurement:

```text
Weight:
  180.5 lb
```

`Weight: 180.5 lb` on one line also works. Units are optional and stored as written; no conversion is assumed. Other named numeric trackers such as `Sleep: 8 h` work the same way. Readings use the workout date and stay separate from exercise sets, so a body-weight value never becomes a rep count. The home page shows the latest reading under **Trackers**; tap it for dated history. Editing or deleting a note updates its measurements, and deleting a workout removes its readings. Everything remains on this device and works offline.

## Backup and local data

Settings contains Export Backup and Import Backup. Export shares a UTF-8 JSON file when file sharing is supported, with a download fallback. Import validates the entire selected `.json` file, shows incoming counts, and requires confirmation before replacing current data. It never merges. Unsupported newer versions, duplicate identities/positions, broken parent relationships, invalid dates or values, and inconsistent template, note, or structured records are rejected before replacement. Replacement runs in one transaction; any write failure rolls back.

Backups contain `schemaVersion`, `exportedAt`, `templates`, `templateExercises`, `sessions`, `exerciseResults`, `setResults`, and `measurements`. UUIDs, timestamps, original template text, snapshot names, set positions, and canonical entries are preserved. Store backup files somewhere outside Safari's website storage. Backups contain your workout data as readable text.

Schema 3 backups add named tracker measurements alongside each session’s exact `noteText`. Schema 1 and 2 backups remain importable and upgrade their derived records. Existing databases upgrade in place, preserving original notes, stable set IDs, and completion dates.

All workout data lives in IndexedDB under `liftnote`. Website-data clearing, storage eviction, removing an installation, or losing the device can remove it. Persistent storage is requested where supported, but the browser can deny it. No workout data is stored in Local Storage; a tiny, optional Local Storage flag dismisses the one-time backup reminder after three completed sessions. A failed database initialization blocks startup rather than presenting a misleading empty history. Delete All Data requires typing `DELETE`.

## Architecture

- React and TypeScript, Vite, and plain CSS with semantic light/dark tokens.
- `src/app`: top-level data loading, major-view navigation through browser history, and PWA updates. Current session view survives ordinary refresh through `history.state`.
- `src/db`: explicit entity interfaces and Dexie schema version 3. Sessions and exercise snapshots are created atomically; deletion cascades atomically. IndexedDB cannot index boolean values, so archive filtering uses the small in-memory template list; last-used ordering has a database index.
- `src/services`: text/set parsing, exercise-ID reconciliation, previous-set lookup, backup validation/transactions, and local date grouping.
- `src/features`: history, template picker/editor, active/completed workouts, settings, and shared dialogs. The shared note editor renders styled lines while saving plain text, preserves selections and composition, and supports undo/redo and plain-text paste.
- `vite-plugin-pwa`: precaches the complete app shell and icons. No network request is required to open the database or log workouts. Waiting workers show an Update button; it is disabled while the note is focused or a save is pending. Updating reloads after activation and never modifies IndexedDB.
- `public/icons`: original notebook icons at 180, 192, and 512 pixels, including a maskable icon. Regenerate using `npm run icons`.

The exact note is authoritative; the structured records are derived atomically for history, placeholders, and backups. `src/services/workoutNote.ts` parses and reconstructs notes, and `saveWorkoutNote.ts` saves the text and its projection in one transaction.

For each set position, the most recent logged value in prior completed sessions supplies its hint. An unlogged set leaves its earlier expectation available next time. Stable template exercise IDs take priority; if no identity match exists, lookup falls back to the normalized name. Drafts and later sessions never supply hints. Name normalization only lowercases, trims/collapses whitespace, and removes `. , ' -`. Editing a template reconciles duplicate occurrences in order and keeps matching IDs. Historical snapshots are independent of future edits.

Schema 1 is the original version. Schema 2 adds editable session notes. Schema 3 adds tracker measurements and rebuilds their projections from notes; migration fixtures cover both preceding versions without resetting user data. Every future schema change must append a new Dexie version with an explicit migration and a fixture test from the preceding version. Never clear or recreate the database during an application update. Future backup versions need a corresponding validation/migration path.

The lockfile pins resolved dependencies. A scoped override upgrades Workbox's build-time `glob` to 15.0.3 to avoid advisories in its upstream version range; production precaching and offline behavior are tested against that override.

## Limits and final device check

- Data stays on this device; there is no synchronization or automatic remote backup.
- First-ever access with no network cannot run a service worker that has never been installed. The browser will display its connection error. `public/offline.html` provides a connection-required page for hosts that support an offline/error fallback, but GitHub Pages cannot deliver a new page to a device with no connection. After a successful initial cache, the app shell works offline.
- HTTPS hosting and repository Pages settings must be enabled outside this folder. No deployment is triggered by local builds.
- Actual iPhone installation, VoiceOver, keyboard, and storage-lifecycle verification remain manual acceptance steps.
