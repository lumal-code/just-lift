# LiftNote: Installable PWA MVP Product and Technical Specification

**Status:** Implementation-ready MVP specification  
**Working name:** LiftNote  
**Primary user:** One person using an iPhone during strength training  
**Primary product idea:** A lifting tracker that feels like Apple Notes: workouts are written as plain text, completed with minimal typing, and stored in a notes-style history.

## 1. Product decision

Build LiftNote as an installable Progressive Web App, not a native iOS application. It must install from Safari onto the iPhone Home Screen, open in standalone mode without browser controls, work offline after its first successful load, and never require code signing or periodic reinstallation.

Keep workout data in IndexedDB on the device. Do not add accounts, a database server, cloud synchronization, analytics, social features, exercise selection menus, charts, subscriptions, notifications, or a rest timer.

The free-text note is the workout-template authoring interface. It must not be the only storage format. When a template is saved, the app parses it into exercises and set counts. Completed sets are stored as structured records. This preserves the Notes-like interaction while making previous-set placeholders, editing, history, search, and backup reliable.

## 2. Product goals

The MVP must let the user:

1. Install LiftNote on an iPhone Home Screen and launch it like an app.
2. Use the installed app without a network connection after the initial load.
3. Write a workout in a plain text field without selecting exercises from a database.
4. Start a workout from a saved template in no more than two taps from History.
5. Enter a set as one short string such as `75x8`.
6. See the corresponding set from the most recent previous workout as faded placeholder text.
7. Reveal each exercise's next set only after the current set is entered.
8. Reopen, review, and edit past workouts from a Notes-style history screen.
9. Preserve committed data across ordinary refreshes, app closes, device restarts, and application updates.
10. Export and import a JSON backup so browser storage is not the only copy.

The core measure of success is whether logging a real workout feels materially faster than using Apple Notes.

## 3. Non-goals for the MVP

Do not implement:

- A native iOS wrapper, App Store package, TestFlight build, or code-signing workflow.
- User accounts, authentication, a backend database, or synchronization between devices.
- Rest timers, notifications, Web Push, alarms, or Shortcuts integration.
- An exercise library or exercise-picker menus.
- Workout-plan calendars, reminders, coaching, AI, social features, or public profiles.
- Charts, estimated one-rep maxes, volume calculations, personal records, or body-weight tracking.
- Apple Watch support, HealthKit, widgets, Live Activities, or Dynamic Island support.
- Supersets, circuits, warm-up-set types, RPE/RIR, tempo, or per-exercise settings.
- Android-specific packaging or desktop-specific layouts.

These features can be reconsidered only after every MVP acceptance criterion passes on a physical iPhone.

## 4. Technology stack

| Area | Decision |
| --- | --- |
| Application | Progressive Web App |
| Language | TypeScript |
| UI | React with Vite |
| Styling | Plain CSS with CSS custom properties |
| Routing | No routing library; use a small view-state/navigation model |
| Persistence | IndexedDB through Dexie |
| Offline support | Service worker and web app manifest through `vite-plugin-pwa` |
| IDs | `crypto.randomUUID()` |
| Unit tests | Vitest and React Testing Library |
| Browser tests | Playwright |
| Hosting | Static HTTPS hosting, preferably GitHub Pages |
| Backend | None |

Use the current stable releases available when implementation begins. Pin exact dependency versions in the lockfile. Do not introduce a component library, global state library, CSS framework, ORM, authentication SDK, analytics SDK, or serverless function.

Suggested project structure:

```text
liftnote/
  public/
    icons/
  src/
    app/
      App.tsx
      navigation.ts
    db/
      database.ts
      schema.ts
      migrations.ts
    features/
      history/
      templates/
      workout/
      session-detail/
      settings/
    services/
      templateParser.ts
      setEntryParser.ts
      previousSetLookup.ts
      backupService.ts
      dateGrouping.ts
    styles/
      tokens.css
      global.css
    test/
      fixtures.ts
  index.html
  vite.config.ts
  package.json
  README.md
```

## 5. Core terminology

- **Template:** A reusable plain-text workout definition, such as “Upper Day.”
- **Session:** One performance of a template on a particular date.
- **Exercise:** One parsed exercise line in a template.
- **Set:** One entered performance value such as `75x8`.
- **Ghost value:** Faded placeholder text copied from the corresponding set in the most recent prior completed session containing the same exercise.
- **Draft session:** A started workout that has not been explicitly finished.
- **Installed PWA:** LiftNote launched from its Home Screen icon in standalone display mode.

## 6. Information architecture

LiftNote has five primary views:

1. **History:** The default view. It resembles the Apple Notes list and contains workout sessions grouped by date.
2. **Template Picker:** Opens from the compose button. It lists saved workout templates and offers `New Workout`.
3. **Template Editor:** A nearly blank note editor used to create or edit a template.
4. **Active Workout:** A Notes-like workout entry view with progressive set fields.
5. **Session Detail:** A completed or draft session reopened from History. It uses the same visual language as Active Workout and allows editing.

Settings opens as a sheet or full-screen overlay. It contains backup, installation status, storage information, and app version.

Use browser history entries for major in-app navigation so the iPhone back gesture and browser back behavior do not unexpectedly exit the app. Do not add URL routes for every modal or field state.

## 7. Data model

Store data in IndexedDB through Dexie. Use explicit TypeScript interfaces and versioned Dexie schemas. Dates are stored as ISO 8601 strings. Array ordering is represented by `orderIndex`, not by relying on database return order.

### 7.1 WorkoutTemplate

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string UUID | Primary identity |
| `title` | string | First non-empty line of `rawText` |
| `rawText` | string | Exact text entered by the user |
| `createdAt` | ISO string | Creation timestamp |
| `updatedAt` | ISO string | Last edit timestamp |
| `lastUsedAt` | ISO string or null | Used to sort Template Picker |
| `isArchived` | boolean | Default false |

### 7.2 TemplateExercise

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string UUID | Stable exercise identity within template history |
| `templateId` | string UUID | Parent template |
| `displayName` | string | User-entered exercise name |
| `normalizedName` | string | Fallback history lookup key |
| `setCount` | integer | Must be 1 through 20 |
| `orderIndex` | integer | Display order |

### 7.3 WorkoutSession

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string UUID | Primary identity |
| `templateId` | string UUID or null | Source template when available |
| `titleSnapshot` | string | Template title when session began |
| `templateTextSnapshot` | string | Template text when session began |
| `startedAt` | ISO string | Created when template is started |
| `finishedAt` | ISO string or null | Set when user finishes |
| `status` | `draft` or `completed` | Session lifecycle state |

### 7.4 ExerciseResult

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string UUID | Primary identity |
| `sessionId` | string UUID | Parent session |
| `templateExerciseId` | string UUID or null | Preferred history identity |
| `displayNameSnapshot` | string | Name at session start |
| `normalizedNameSnapshot` | string | Fallback history key |
| `plannedSetCount` | integer | Set count at session start |
| `orderIndex` | integer | Display order |

### 7.5 SetResult

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string UUID | Primary identity |
| `exerciseResultId` | string UUID | Parent exercise result |
| `sessionId` | string UUID | Denormalized for efficient session queries |
| `setIndex` | integer | Zero-based set position |
| `rawEntry` | string | Canonical display entry such as `75x8` |
| `weightText` | string | `75`, `17.5`, `BW`, or `BW+45` |
| `weightValue` | number or null | Null for unweighted bodyweight entries |
| `reps` | integer | Positive integer |
| `completedAt` | ISO string | Commit timestamp |

### 7.6 Database indexes and transactions

Create indexes needed for these queries:

- Templates by `isArchived` and `lastUsedAt`.
- Sessions by `startedAt`, `status`, and `templateId`.
- Exercise results by `sessionId` and `templateExerciseId`.
- Set results by `sessionId`, `exerciseResultId`, and `[exerciseResultId+setIndex]`.

Use one IndexedDB transaction when:

- Creating a session and its exercise-result snapshots.
- Saving a reconciled template and its exercises.
- Deleting a session and its dependent records.
- Importing or replacing a backup.

Never clear existing data before a backup import has been completely parsed and validated in memory.

## 8. Template text format and parser

### 8.1 Required format

The first non-empty line is the workout title. Every later non-empty line is an exercise and must end with a set count.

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

Accepted exercise-line endings are `1 set`, `2 sets`, and case-insensitive equivalents. Use this conceptual regular expression:

```regex
^(.+?)\s+(\d+)\s+sets?$
```

Implementation requirements:

- Normalize CRLF and CR line endings to LF for parsing.
- Trim leading and trailing whitespace on each line for parsing.
- Preserve the user's original text in `rawText`.
- Ignore blank lines.
- Reject a missing title.
- Reject exercise lines that do not match the grammar.
- Reject set counts outside 1 through 20.
- Permit duplicate exercise names, but use template exercise ID for history matching when possible.
- Show inline validation below the editor, naming the first invalid line.
- Do not silently discard or reinterpret invalid text.
- Disable `Save` and `Start` until the template parses successfully.

### 8.2 Exercise-name normalization

For fallback matching only:

1. Lowercase the name.
2. Trim the ends.
3. Collapse repeated whitespace to one space.
4. Remove only punctuation characters `.`, `,`, `'`, and `-`.

Do not attempt fuzzy or AI matching. Renaming `DB incline bench` to `Incline dumbbell press` may start a new history unless the stable template exercise ID survives the edit.

### 8.3 Reconciling template edits

When an existing template is edited:

1. Parse the new text.
2. Match new exercise lines to old exercises by normalized name and occurrence order.
3. Reuse the old `TemplateExercise.id` for matches.
4. Create new IDs for unmatched lines.
5. Remove unmatched current template exercises only after saving historical session snapshots.

Changing only capitalization, punctuation, set count, or order must not break history.

## 9. Set entry format

The set field is a one-line text input. It must accept the following, case-insensitively where applicable:

| Input | Meaning |
| --- | --- |
| `75x8` | 75 units for 8 reps |
| `75 x 8` | Same; spaces are removed on commit |
| `17.5x8` | Decimal weight |
| `0x8` | Bodyweight represented numerically |
| `BWx8` | Bodyweight for 8 reps |
| `BW+45x8` | Bodyweight plus 45 for 8 reps |

Rules:

- Accept `x`, `X`, or `×` as the separator.
- Weight must be a nonnegative decimal, `BW`, or `BW+` followed by a nonnegative decimal.
- Reps must be an integer from 1 through 999.
- Normalize committed display to lowercase `x`, remove spaces, uppercase `BW`, and remove unnecessary trailing `.0`.
- Show a short inline error for invalid input and keep focus in the field.
- Do not add separate weight and reps inputs.
- Use a normal text keyboard with autocorrection, spellcheck, and automatic capitalization disabled.
- Optionally place a small `×` insertion button beside the active field if testing shows that typing `x` is inconvenient on iPhone. It must not open a menu.

## 10. View specifications

### 10.1 History

**Purpose:** Show every started workout as a note in reverse chronological order.

**Visual direction:** Closely match the hierarchy and density of the Apple Notes list in dark mode without copying Apple assets. Use system fonts, semantic colors, rounded list surfaces, and a quiet interface with no dashboard cards or tab bar.

**Header:**

- Large title: `Workouts`.
- Search field beneath the title.
- Ellipsis button opens Settings.
- Compose button fixed in the lower-right safe area opens Template Picker.

**Grouping:**

- Sessions from the current day under `Today`.
- Previous day under `Yesterday`.
- Other sessions in the current year grouped by full month name.
- Older sessions grouped by month and year.

**Row content:**

1. Bold session title.
2. Date or time followed by a one-line preview. For Today and Yesterday, show time. Otherwise show a numeric short date.
3. Preview is the first exercise followed by its first completed set, such as `Db incline bench 75x8`. If no set exists, show the first exercise name.
4. A small muted `In Progress` label for draft sessions.

**Behavior:**

- Tap a row to open Session Detail.
- Search matches session title, exercise names, and raw set entries.
- Swipe gestures are not required because browser swipe behavior conflicts with navigation.
- Provide a visible overflow button on each row with `Delete` as a destructive action requiring confirmation.
- If there are no sessions, show `No workouts yet` and a `Start Workout` button.
- Keep sessions in chronological order even when a draft is emphasized.

### 10.2 Template Picker

**Presentation:** Full-screen overlay or bottom sheet opened from Compose.

**Content:**

- Title: `Start Workout`.
- Saved templates sorted by most recently used, then alphabetically.
- Each row shows template title and a muted preview of its first two exercises.
- A prominent `New Workout` row with a plus icon.
- Each template has an overflow button containing `Edit` and `Archive`.

**Behavior:**

- Tap a template to create and open a draft session immediately.
- If that template already has a draft, offer `Resume Existing` and `Start Another`.
- Tap `New Workout` to open Template Editor.

### 10.3 Template Editor

**Visual direction:** A plain note editor. Avoid form rows, exercise controls, and formatting toolbars.

**Content:**

- Multiline text area filling most of the view.
- Placeholder shown only when empty:

```text
Upper Day
Db incline bench 3 sets
Pull up 3 sets
```

- Hint: `One exercise per line. End each exercise with “3 sets”.`
- Inline parse error naming the first invalid line.
- `Cancel` and `Save` actions.
- After creating a template, return to Template Picker. Do not automatically start it.

Autosave only after the template has been saved successfully once. Confirm before discarding a new non-empty invalid template.

### 10.4 Active Workout

**Header:**

- Back button.
- `Done` button.
- No timer, notification control, or elapsed-time display.

**Workout body:**

- Show the session date in small centered muted text.
- Show the workout title as a large bold heading.
- Show exercises in template order.
- Exercise line format: `{Exercise name} {N} sets`.
- Indent set lines beneath each exercise.
- Keep the page visually continuous like a note; do not place every exercise in a card.

**Progressive set behavior:**

1. Initially show only set 1's empty field under every exercise.
2. The field's placeholder is set 1 from the most recent relevant previous completed session, rendered with a faded tertiary color.
3. The placeholder is not actual input. Focusing the field must not copy or save it.
4. When the user commits a valid set with Return, save it immediately, reveal the next set for that exercise, and move focus to it.
5. The newly revealed field uses the prior session's corresponding set as its placeholder.
6. Continue until the planned set count is reached.
7. Completed set lines remain visible in normal text and can be tapped to edit.
8. If no corresponding prior set exists, use the generic placeholder `weight x reps`.
9. After the final planned set, Return dismisses the keyboard.
10. Do not automatically jump to another exercise because users may alternate exercises.

All exercises display their first field immediately so the user can log exercises in any order. Progressive reveal happens independently within each exercise.

**Autosave and leaving:**

- Create and persist a draft as soon as a template is started.
- Persist every valid set immediately in IndexedDB.
- Back navigation keeps the session as a draft and returns to History.
- Refreshing, closing, or relaunching must preserve every committed set.
- Uncommitted text in a focused set field does not need to survive a forced close.

**Finishing:**

- Tapping Done marks the session completed and sets `finishedAt`.
- If planned sets remain unfilled, ask `Finish with N sets unfilled?` with `Keep Logging` and `Finish Anyway`.
- Completed sessions can still be edited from History.
- Editing a completed session does not change its original `finishedAt`.

### 10.5 Session Detail

Use the Active Workout visual layout.

For completed sessions:

- All completed sets are visible.
- Unfilled planned sets are hidden until the user taps `Edit`.
- `Edit` enables set changes and deletions.
- `Done` exits edit mode; the session remains completed.

For draft sessions, opening Session Detail resumes Active Workout.

### 10.6 Settings

Include:

- `Export Backup`.
- `Import Backup`.
- PWA installation status: `Installed` or `Open in Safari to install`.
- Storage summary showing counts of templates and sessions.
- `Delete All Data`, separated visually and requiring typed confirmation.
- App version and build commit when available.

Do not add theme controls in the MVP. Follow the device's light or dark appearance.

## 11. Previous-set lookup

For each empty set field, find its ghost value with this priority:

1. Search completed sessions earlier than the current session, newest first, for the same `templateExerciseId`.
2. If no match exists, search by `normalizedNameSnapshot` across completed sessions.
3. Use the set with the same zero-based `setIndex`.
4. If that exact set index is absent, show no historical value; do not reuse set 1 for set 2.
5. Never use a future session, the current session, or an unfinished draft as historical guidance.

Load previous values when Active Workout opens. The personal dataset will be small, so no caching framework or worker thread is necessary.

## 12. PWA installation, offline behavior, and updates

### 12.1 Manifest

The generated web app manifest must include:

- `name`: `LiftNote`.
- `short_name`: `LiftNote`.
- A stable `id` and `start_url` compatible with the deployment path.
- `display`: `standalone`.
- `orientation`: `portrait`.
- Dark and light-compatible `theme_color` and `background_color` choices.
- 192-pixel and 512-pixel icons.
- A maskable 512-pixel icon.

Also include an Apple touch icon and appropriate viewport and status-bar metadata.

### 12.2 Offline behavior

- Precache the complete application shell and static assets during service-worker installation.
- The installed app must launch and access all saved workouts in airplane mode after one successful online load.
- Do not cache third-party network resources because the app should not depend on any.
- Never make application startup depend on a network request.
- Show a small non-blocking `Offline` indicator only when it helps explain unavailable deployment updates. Core functionality remains available.

### 12.3 Updates

- Detect when a new service worker is waiting.
- Show a non-blocking `Update available` banner with an `Update` button.
- Apply the update only after the user taps the button and no set input is mid-edit.
- Reload once after activation.
- Application updates must not clear or replace IndexedDB.
- Include explicit Dexie migrations for every future schema version.

### 12.4 Installation guidance

When LiftNote is opened in Safari and is not running in standalone mode, Settings should display concise instructions:

1. Tap Share.
2. Tap `Add to Home Screen`.
3. Enable `Open as Web App` if shown.
4. Tap Add.

Do not repeatedly show an installation prompt during workouts.

## 13. Local storage, privacy, and failure behavior

Local browser storage is appropriate for a single-user MVP and avoids all account and server infrastructure. It is not a guaranteed backup. Clearing website data, deleting the installed web app, losing the phone, or browser storage eviction can remove the database. JSON backup is therefore part of the MVP.

Requirements:

- Store workout data only in IndexedDB, not Local Storage.
- Local Storage may hold only tiny non-critical UI preferences such as a dismissed update banner.
- Request persistent storage with `navigator.storage.persist()` when supported, but never assume the request succeeds.
- No analytics, advertising, tracking, cookies, user accounts, or network transmission of workout data.
- Do not print workout contents to production console logs.
- If IndexedDB initialization fails, show a blocking error with retry and backup-recovery guidance. Do not silently open an empty database.
- Session deletion requires confirmation and removes dependent exercise and set records in one transaction.
- Archiving a template must not alter historical sessions.

## 14. Backup and restore

### 14.1 Export

- Export one UTF-8 JSON file named `liftnote-backup-YYYY-MM-DD.json`.
- Use the Web Share API with a file when supported; otherwise download the file normally.
- The backup includes `schemaVersion`, `exportedAt`, templates, template exercises, sessions, exercise results, and set results.
- Preserve every UUID and ISO date exactly.

### 14.2 Import

- Accept only `.json` files selected by the user.
- Parse and validate the full file before opening a replacement confirmation.
- Reject unsupported future schema versions with a clear message.
- Show counts from the incoming backup before replacement.
- Import is all-or-nothing inside one IndexedDB transaction.
- On any failure, keep the existing database unchanged.
- After success, reload all in-memory queries from IndexedDB.

Merging two independent databases is outside the MVP. Import replaces all current data after confirmation.

## 15. Visual and interaction design

LiftNote should feel native and quiet, not like a responsive website or analytics dashboard.

- Design mobile-first for modern iPhone widths from 320 to 430 CSS pixels.
- Respect `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)`.
- Use the system font stack beginning with `-apple-system`.
- Support light and dark modes through semantic CSS custom properties and `prefers-color-scheme`.
- Use one tint color. System-like yellow is preferred to echo Notes.
- Use sticky headers sparingly and never cover the focused set field when the keyboard opens.
- Use `100dvh`, not `100vh`, for full-height overlays.
- Scroll the active field into view after keyboard and viewport changes.
- Avoid hover-dependent interactions.
- Minimum touch target is 44 by 44 CSS pixels.
- Preserve visible focus states and meaningful labels.
- Ghost values must remain readable while clearly secondary.
- Do not disable pinch zoom.
- Test with increased text size and VoiceOver.

## 16. State and edge cases

The implementation must handle:

- Empty database on first launch.
- First launch while offline before assets have ever been cached, with a clear connection-required message from the host or fallback page.
- Template with one exercise and one set.
- Twenty sets on one exercise.
- Duplicate exercise names in one template.
- Decimal and bodyweight entries.
- Session with no completed sets.
- Finishing a partially completed session.
- Editing or deleting a committed set in the middle of an exercise.
- Refreshing during an active session.
- Closing and reopening the installed PWA.
- Browser back gesture during editing.
- iPhone keyboard resizing the visual viewport.
- Daylight-saving and timezone changes; store absolute ISO timestamps and format locally.
- Template edited after historical sessions exist.
- IndexedDB unavailable or quota errors.
- Corrupt, invalid, empty, or newer-version backup files.
- A service-worker update arriving during set entry.

When a committed set is deleted, keep later sets in their original set positions rather than silently renumbering them. In edit mode, show set numbers when needed to make gaps understandable.

## 17. Acceptance criteria

The MVP is complete only when all of the following are true:

1. The production URL can be added to an iPhone Home Screen and opens without Safari chrome.
2. After one successful online load, the installed app launches in airplane mode.
3. A user can create the sample Upper Day template by pasting the specified text.
4. The parser creates nine exercises with the correct set counts.
5. Starting the template creates a draft visible on History immediately.
6. On a first-ever session, every exercise shows one empty set field with a generic placeholder.
7. Entering `75x8` commits the first set and reveals set 2 for that exercise.
8. Finishing and starting the same template again shows `75x8` as DB incline bench's faded first-set placeholder.
9. Entering the new first set reveals set 2 with the previous session's set-2 placeholder.
10. Ghost text is never stored unless the user types and commits it.
11. Refreshing or force-closing after a committed set preserves the draft and all committed sets.
12. History groups sessions correctly and opens the selected session.
13. Search finds sessions by workout title, exercise name, and set entry.
14. A completed session can be reopened and edited.
15. Exporting and importing a backup reproduces all templates and sessions with their original IDs.
16. A failed backup import leaves existing data unchanged.
17. Installing an application update preserves IndexedDB data.
18. The main logging flow contains no exercise-selection menu.
19. The application performs no workout-data network requests.
20. No timer or notification feature appears anywhere in the UI.

## 18. Required tests

### Unit tests

- Template parser accepts singular and plural set syntax.
- Template parser rejects malformed lines, missing titles, and out-of-range set counts.
- Exercise normalization and edit reconciliation preserve stable IDs.
- Set parser accepts all documented formats and rejects invalid values.
- Previous-set lookup selects the correct prior session and set index.
- Date grouping produces Today, Yesterday, month, and month-year sections.
- Backup round-trip preserves IDs and values.
- Invalid import validation cannot mutate the database.
- Database cascade deletion removes only the selected session's dependent records.
- Schema migration fixture upgrades without data loss.

### Component tests

- Entering a valid set reveals and focuses the next set.
- Placeholder ghost text is never treated as a value.
- Incomplete-session confirmation shows the correct remaining count.
- Template errors identify the correct line.
- History search filters title, exercise, and set content.

### Browser tests

- Create template, start session, log two sets, finish, and see it on History.
- Start the template again and verify both ghost values.
- Refresh an active session and resume it.
- Edit a completed session.
- Export a backup and import it into an empty test database.
- Load the production build with the network disabled after service-worker installation.
- Verify manifest, icons, standalone display configuration, and service-worker registration.

Manual testing on a physical iPhone is required before completion because desktop browser emulation does not reproduce the iPhone keyboard, safe areas, standalone PWA behavior, or storage lifecycle exactly.

## 19. Implementation order

Build vertical slices in this order:

1. Vite/React/TypeScript project, CSS tokens, and test setup.
2. Dexie models, schema, migrations, and in-memory test fixtures.
3. Template parser and Template Editor.
4. Template Picker and atomic session creation.
5. Active Workout with progressive set fields and immediate persistence.
6. Previous-set ghost lookup.
7. History grouping, search, and session reopening.
8. Completed-session editing and deletion.
9. Backup export/import.
10. Manifest, icons, service worker, offline build, and update flow.
11. GitHub Pages deployment.
12. Accessibility, iPhone keyboard behavior, edge cases, and final tests.

Do not begin charts, synchronization, notifications, or broad settings before every acceptance criterion passes.

## 20. Definition of done for Codex

Codex must deliver:

- A compiling production build with no TypeScript errors.
- A lockfile with pinned resolved dependency versions.
- No backend configuration, secrets, API keys, or environment variables required for normal operation.
- A README covering local development, tests, production build, GitHub Pages deployment, installation on iPhone, backups, architecture, data format, and known limitations.
- Sample development fixtures matching the Upper Day example without inserting sample data into production databases.
- Passing unit, component, and browser tests.
- A valid manifest and complete icon set.
- A working offline service worker in the production build.
- No placeholder buttons, unfinished navigation, or dead controls in the five primary views.
- No rest-timer or notification code.
- Clear comments only where behavior is non-obvious.

Before declaring completion, Codex must run the production build and automated tests, serve the built files locally, inspect each primary view at an iPhone-sized viewport, and report any remaining limitation plainly.

## 21. Deployment and iPhone installation

### 21.1 GitHub Pages deployment

Configure a GitHub Actions workflow that:

1. Runs on pushes to the main branch and through manual dispatch.
2. Installs dependencies from the lockfile.
3. Runs tests and the production build.
4. Publishes only the generated `dist` directory to GitHub Pages.
5. Uses the correct Vite base path for the repository's Pages URL.

The deployment must use HTTPS and a stable URL. Document how to change the base path if the repository is renamed or moved to a custom domain.

### 21.2 Install on iPhone

1. Deploy LiftNote and open its HTTPS URL in Safari.
2. Confirm the app loads successfully once while online.
3. Tap Share.
4. Tap `Add to Home Screen`.
5. Enable `Open as Web App` if shown.
6. Name it `LiftNote` and tap Add.
7. Launch it from the Home Screen icon.
8. Create a small test session, close the app, reopen it, and verify the data remains.
9. Turn on airplane mode and verify the installed app still launches and displays the saved session.
10. Export a first backup after entering real workout data.

No Apple developer account, signing profile, TestFlight build, App Store review, or periodic reinstall is part of this workflow.

## 22. Product judgment and likely failure modes

This design is suitable for a personal daily-use app. It removes the highest-friction part of conventional lifting trackers: building routines through nested exercise and set menus. Progressive ghost values preserve useful history without pretending the previous performance was entered today.

The design fails if the note becomes completely unconstrained. The small `N sets` grammar is the minimum structure required to know what an exercise is, how many fields to reveal, and which historical values to show.

The largest product risk is local-data loss, not scale. Backup export must be easy and reliable, and the app should remind the user to make a backup after meaningful early use without repeatedly nagging during workouts.

The largest implementation risk is treating the PWA as a desktop website squeezed onto a phone. The final judgment must be made on a physical iPhone with the keyboard open, safe areas visible, the app launched from the Home Screen, and the network disabled.
