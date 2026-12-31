# Tnote 0.2 migration plan

## Inventory

The desktop lives at the repository root. Vite renders React, Zustand and ECharts; Electron calls `Store` over a validated preload API. Schema 1 uses SQLite STRICT tables with JSON payloads, generated foreign keys, external fill uniqueness and a strategy sequence constraint. Financial definitions already have Decimal and Luxon tests. Trade screenshots belong to `images`; a partial realization is one trade. Retain the local backup and import/export formats, chart/replay code and account classifications.

## Order of work

1. Keep the root application as the desktop workspace. Move models and calculations to `packages/core`; make the repository portable using a small synchronous SQLite interface. Add Expo in `apps/mobile` and transport/replication in `packages/sync`. Do not copy the calculation code. Remove seeded examples and the demo switch. Never remove an actual trading account during upgrade.
2. Keep `journal.sqlite` device-local. Separate Google profiles by stable Google subject, including UI preferences. Signing in opens that user's separate database. Copying pre-existing local records into a new cloud profile requires an explicit user action. Save refresh grants via Electron safeStorage on Windows; use native Google Sign-In on mobile. Restrict Drive access to appDataFolder. Public client IDs come from the publisher at build time.
3. Add replication tables transactionally. Local edits commit alongside UUID operations. Preserve record history, parent revisions, deletes and pending uploads. Pull immutable batches into a staging set, validate and apply in one transaction with the checkpoint. Compare concurrent branches, merge independent fields conservatively and retain both sides of unresolved edits. Never select a concurrent financial change by wall clock.
4. Upload content-addressed screenshots separately and verify SHA-256 before application. Use Drive changes, pagination and replayable batches. Synchronize on startup, foreground and edits with debounce, retries and a periodic check. Store versioned SQLite snapshots with manifests, verify recovery, and require confirmation and a clean queue before restoring. Do not distribute an active database file.
5. Add seven primary destinations and progressive disclosure to desktop. Create a native Expo UI with a five-item bottom bar, forms, financial views, strategy comparisons and recovery settings. Preserve advanced desktop routes under their parent screens.
6. Verify v1 migrations, two independent stores with interrupted uploads, offline restarts, divergent edits, tombstones, attachment checksums, account boundaries, recovery and token errors. Run desktop journeys and package Windows. Attempt Android APK and emulator checks, and an Expo iOS bundle. Record external blockers separately from automated tests. Google registrations and consent, real-device Google tests, and signed Apple distribution require publisher access.

```
Electron renderer -> isolated IPC -> node:sqlite --+
                                                  | shared model / journal / sync -> Drive v3 appDataFolder
Expo native screens -------------> expo-sqlite ---+
```
