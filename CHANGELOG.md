# 1.0.0 · v1.0

- First GitHub release, with Windows and Android downloads, source and an iOS development bundle.
- Added the instrument dropdown to trade entry on desktop and mobile, with popular symbols, existing trade symbols and saved custom symbols.
- Retained the journal format used in 0.2.x. See [release notes](RELEASE_NOTES.md) for installation and Google Drive limitations.

# 0.2.2

- Connect a device journal to private Google Drive sync after confirming the destination account and checking its existing history.
- Added automatic Windows backups to a user-selected Drive folder and explicit mobile sharing and restore through Drive or Files.

# 0.2.1

- Updated Windows and mobile navigation, onboarding, dashboards, analytics and themes. New journals default to Dark.
- Added shared Day, Week, Month and Year calendar calculations, annual heatmaps, daily statistics and date-specific trade entry.
- Added a desktop balance and privacy control, a mobile account selector and performance rings with neutral break-even results. No database migration required from 0.2.0.

# 0.2.0

- Moved financial calculations, SQLite schema, import mapping and validation into shared workspace packages. Schema 2 adds revision and sync metadata. Trade timestamp ties sort by open time and ID for reproducibility across replicas.
- Removed sample workspace and generator. Simplified desktop navigation to seven sections. Added Simple and Advanced modes, short trade entry, system theme, optional dashboard panels and strategy cards.
- Added Expo Android/iOS source, local SQLite, native journal and review screens, touch navigation, strategy cards, calendar swipe and local backup sharing.
- Added Google account adapters, private Drive transport, revision tracking, offline queues, conflicts, recovery and a simulated two-replica test suite. Publisher Google registration and live verification remain outstanding.

# 0.1.0

- Initial local Windows build of Tnote with 11 routes, personal and demo workspaces, SQLite persistence, manual trades, reviews and attachments.
- Added calendar, account cash flows, realized risk limits, performance breakdowns, strategy version comparisons, condition reviews and candle replay.
- Added file imports with mappings and rollback, spreadsheet/PDF exports, backup checksums and transactional restore.
- Added synthetic financial, repository, adapter and Electron journey tests.
