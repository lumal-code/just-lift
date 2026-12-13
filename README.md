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

Physical iPhone checks are still required: standalone launch, keyboard resizing, focus and scrolling, safe areas, increased text size, VoiceOver, force-close recovery, and airplane-mode launch. Chromium's mobile emulation cannot certify these. No Apple developer account or signing workflow is needed.

## Use

From Workouts, tap compose, then **New Workout**. The first non-empty line is the title. Each subsequent non-empty line is an exercise ending in `1 set` through `20 sets`:

```text
Upper Day
Db incline bench 3 sets
Pull up 3 sets
Overhead tricep extension 2 sets
Lateral raise 3 sets
Machine row 2 sets
Shoulder press machine 2 sets
Pec deck 3 sets
Reverse fly 2 sets
Curl 2 sets
```

Save returns to the template picker. Tap a template to start. A template needs at least one exercise; title-only notes are rejected. Existing valid template edits autosave after a short delay and flush when leaving. Invalid changes are never saved. Discarding unsaved invalid text requires confirmation. Duplicate exercise names are allowed.

Enter `75x8`, `75 x 8`, `17.5x8`, `0x8`, `BWx8`, or `BW+45x8` and press Return to save. `X` and `×` also work. The next field appears independently within that exercise; the last field dismisses the keyboard. Committed sets persist immediately. Typed text that has not been committed with Return can be lost when leaving or closing the app. Placeholders are never saved automatically.

Back keeps a draft. Done finishes it, with confirmation if sets are unfilled. Open a completed workout and tap Edit to change or delete sets. Deleting a middle set preserves the later set numbers. Archiving a template hides it from the picker without changing session history; archived templates remain in backups. There is no archive-management screen in this MVP.

## Backup and local data

Settings contains Export Backup and Import Backup. Export shares a UTF-8 JSON file when file sharing is supported, with a download fallback. Import validates the entire selected `.json` file, shows incoming counts, and requires confirmation before replacing current data. It never merges. Unsupported newer versions, duplicate identities/positions, broken parent relationships, invalid dates or values, and inconsistent template/session snapshots are rejected before replacement. Replacement runs in one transaction; any write failure rolls back.

Backups contain `schemaVersion`, `exportedAt`, `templates`, `templateExercises`, `sessions`, `exerciseResults`, and `setResults`. UUIDs, timestamps, original template text, snapshot names, set positions, and canonical entries are preserved. Store backup files somewhere outside Safari's website storage. Backups contain your workout data as readable text.

All workout data lives in IndexedDB under `liftnote`. Website-data clearing, storage eviction, removing an installation, or losing the device can remove it. Persistent storage is requested where supported, but the browser can deny it. No workout data is stored in Local Storage; a tiny, optional Local Storage flag dismisses the one-time backup reminder after three completed sessions. A failed database initialization blocks startup rather than presenting a misleading empty history. Delete All Data requires typing `DELETE`.

## Architecture

- React and TypeScript, Vite, and plain CSS with semantic light/dark tokens.
- `src/app`: top-level data loading, major-view navigation through browser history, and PWA updates. Current session view survives ordinary refresh through `history.state`.
- `src/db`: explicit entity interfaces and Dexie schema version 1. Sessions and exercise snapshots are created atomically; deletion cascades atomically. IndexedDB cannot index boolean values, so archive filtering uses the small in-memory template list; last-used ordering has a database index.
- `src/services`: text/set parsing, exercise-ID reconciliation, previous-set lookup, backup validation/transactions, and local date grouping.
- `src/features`: history, template picker/editor, active/completed workouts, settings, and shared dialogs.
- `vite-plugin-pwa`: precaches the complete app shell and icons. No network request is required to open the database or log workouts. Waiting workers show an Update button; it is disabled while set text differs from its committed value. Updating reloads after activation and never modifies IndexedDB.
- `public/icons`: original notebook icons at 180, 192, and 512 pixels, including a maskable icon. Regenerate using `npm run icons`.

The newest prior completed session containing the stable template exercise ID supplies placeholders. If no identity match exists, lookup falls back to the normalized name. Missing set positions in that session stay generic; older values are not substituted. Name normalization only lowercases, trims/collapses whitespace, and removes `. , ' -`. Editing a template reconciles duplicate occurrences in order and keeps matching IDs. Historical snapshots are independent of future edits.

Schema 1 is the first public version; the schema fixture tests reopening it without loss. Every future schema change must append a new Dexie version with an explicit migration and a fixture test from the preceding version. Never clear or recreate the database during an application update. Future backup versions need a corresponding validation/migration path.

The lockfile pins resolved dependencies. A scoped override upgrades Workbox's build-time `glob` to 15.0.3 to avoid advisories in its upstream version range; production precaching and offline behavior are tested against that override.

## Limits and final device check

- Data stays on this device; there is no synchronization or automatic remote backup.
- First-ever access with no network cannot run a service worker that has never been installed. The browser will display its connection error. `public/offline.html` provides a connection-required page for hosts that support an offline/error fallback, but GitHub Pages cannot deliver a new page to a device with no connection. After a successful initial cache, the app shell works offline.
- HTTPS hosting and repository Pages settings must be enabled outside this folder. No deployment is triggered by local builds.
- Actual iPhone installation, VoiceOver, keyboard, and storage-lifecycle verification remain manual acceptance steps.
