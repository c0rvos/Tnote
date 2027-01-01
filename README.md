# Tnote

**An offline trading journal for logging trades, reviewing P&L, and comparing strategies.** Your journal is stored on your device, and you can start without signing in. Tnote does not connect to a broker, place trades, or move money.

[Download v1.0](https://github.com/c0rvos/Tnote/releases/tag/v1.0) · [Release notes](RELEASE_NOTES.md) · [Changelog](CHANGELOG.md)

## Install

| Platform | v1.0 download |
| --- | --- |
| Windows x64 | `Tnote-1.0.0-windows-x64.exe` — unsigned installer |
| Android 7+ | `Tnote-1.0.0-android.apk` — development-signed APK for arm64 and x86_64 |
| iOS | Source and a development bundle; building an installable app requires macOS and Xcode |

For a first entry, choose **Create account** (Windows) or **Continue locally** (mobile), set your currency, and choose **Add trade**. Pick a symbol from the **Instrument** menu, or use **+ Add instrument** to save a custom one. The journal starts empty. Choose **Advanced** in Settings for more trade fields and review tools.

## What you can do

- **Journal trades:** Record entries, exits, costs, notes, and screenshots. Import trades from CSV; Windows also supports Excel and compatible MT4/MT5 HTML position exports.
- **Review performance:** See realized P&L in day, week, month, and year views. Compare strategy versions and track win rate, drawdown, and other statistics.
- **Review your process:** Keep daily notes, record strategy checklists, and replay imported candles. Desktop adds bulk editing and PDF reports. You can optionally record cash movements and compare your results with your own risk limits.
- **Work offline:** Store entries in SQLite, export a portable `.tnote` backup, and choose a dark, light, or system theme.

## Screenshots

Screenshots use test trades. New journals start empty.

### Windows dashboard

![Tnote dashboard showing realized profit and loss, win rate, a cumulative P&L chart, and recent trades](docs/screenshots/windows-dashboard.png)

### Android calendar and analytics

| Calendar · Dark theme | Analytics · Light theme |
| --- | --- |
| <img src="docs/screenshots/android-calendar.png" alt="Android monthly calendar with daily P&amp;L and quick stats" width="300"> | <img src="docs/screenshots/android-analytics.png" alt="Android analytics showing net P&amp;L, win rate, and profitable days" width="300"> |

## Google Drive and backups

| Option | How it works |
| --- | --- |
| **Windows folder backups** | In **Settings → Google Drive · Folder backups**, choose a private folder inside Google Drive for desktop. Tnote keeps up to seven dated backups, and Drive for desktop handles uploads. |
| **Mobile backup sharing** | In **More → Settings → Backup files**, choose **Share backup to Google Drive**. Share through Drive, or save to Files and upload manually. |
| **Private two-way sync** | Available in builds configured by a publisher with Google OAuth. These downloads do not include registered OAuth clients. See [CLOUD.md](CLOUD.md) for setup and validation. |

Local journals and portable backups are unencrypted. Export a backup before changing devices or replacing an Android build signed with a different key.

## Build and test

From the repository root on Windows x64 with Node.js 26:

```powershell
npm.cmd ci
npm.cmd start
```

```powershell
npm.cmd test
npm.cmd run typecheck -w @tnote/mobile
npm.cmd run package -- --publish never
```

`npm run package` also runs the desktop end-to-end tests and writes the installer to `release/1.0.0/`. See the [native build instructions](CLOUD.md#native-builds) for Android and iOS. Store release binaries in GitHub Releases; the generated `release/` directory is ignored by Git.

- `electron/`, `src/` — Windows app and interface
- `apps/mobile/` — Expo / React Native app
- `packages/core/`, `packages/sync/` — shared schemas, financial calculations, SQLite storage, and synchronization
- `tests/` — automated validation and platform smoke tests

<details>
<summary>Journal conventions, imports, and limitations</summary>

## Calendar and performance

Choose Day, Week, Month or Year. Select a month in the year view, then a date to review trades, write a journal entry or add a trade for that date. On mobile, swipe horizontally to change periods. On Windows, the date picker jumps to a specific date. Weeks start on Monday. Weekly totals inside a month include only the displayed days; opening the week shows all seven days. The daily average uses days with closed trades, including break-even days.

In Analytics, the first ring compares winning amounts with absolute losing amounts. The next two show the share of profitable trades and profitable trading days. Green represents gains, red represents losses, and neutral segments include break-even results. The sidebar balance uses the selected accounts' full history. The eye button blurs figures on screen; it does not secure or redact data.

Dark is the default. Settings also offers Light and System. A previously saved appearance takes precedence.

## Data and recovery

Settings displays the exact data directory (normally `%APPDATA%\Tnote`). Device-only data stays in `journal.sqlite`. Signed-in accounts have separate databases. The SQLite database includes screenshots as image data, candles, preferences, immutable strategy versions, notes and import logs. The last route and active filters use Chromium local storage per profile. Ctrl+K searches; Ctrl+N adds a trade. Find Replay and Import & export under Trades, Reports under Analytics and Risk manager under Accounts.

Use **Settings → Create backup**, save the `.tnote` file outside the app directory, and keep a second copy on trusted storage. Snapshots and exports are unencrypted. Restore replaces the current workspace after confirmation, saves a `recovery-*.tnote` copy under the data directory, verifies the checksum and validates records in a transaction. Restore that recovery file to undo a restore. A checksum detects damage; it cannot authenticate a file. Only open trusted backups. Close Tnote before copying the full data directory.

## Import conventions

- Trades: CSV or a values-only first Excel worksheet with a header. HTML support targets English MT4/MT5 tabular **positions** exports. Check detected mappings, source timezone, account, costs and preview. Different broker layouts can require conversion. Raw order/deal streams are not matched automatically.
- Minimum closed row: `symbol,side,opened,closed,qty,amount`. Use Long/Short or Buy/Sell. Use ISO `2026-01-01T12:30:00Z`, an explicit UTC offset or `2026.01.01 12:30:00` in the selected IANA zone. Ambiguous local times need an offset. Open rows omit close time and amount. Decimal values accept up to 16 integer and 12 fractional digits, without grouping separators. Choose comma decimals for semicolon-delimited files where applicable.
- Optional: `entry,exit,commission,swap,fee,risk,sl,tp,external,position,currency,session,frame,tags,notes,basis`. Use **Gross** plus signed costs (negative charges, positive credits), or **Net** for an amount already including costs. Blank costs count as zero and reduce gross-basis completeness. Monetary risk must be positive or blank. Each realized partial close gets a separate row; use a shared `position` and distinct fill IDs in `external`. Allocate opening costs and planned risk once across those rows. Trade counts, streaks and mean R count realization rows separately.
- Duplicate imports compare account + external fill ID, or account, symbol, side, timestamps, position, quantity, prices and realized net when no ID is supplied. Review rejections, especially for economically identical fills. Edited batches cannot be rolled back. An ordinary trade export does not recreate strategy links or images; use backup for that.
- Replay: import one file per symbol/timeframe, with `time,open,high,low,close,volume` (volume optional). Use UTC or supply the source zone. Gap warnings use labels such as `5m` or `1h`. Replay reveals candles sequentially and draws at most the latest 1,000 revealed candles. Market data is never synthesized.
- Observations: import a JSON array with `eventId`, `source`, `strategyId`, `versionId`, `symbol`, `timeframe`, `timestampUtc`, `eventType`, and `conditionResults` entries of `{ "label": "...", "status": "Met" }` (or `Failed`, `Unknown`). IDs must match Library entries. Optional `externalTradeId`, `zoneId`, `zoneLow` and `zoneHigh` are retained. Zone prices are decimal strings. Existing event IDs are idempotent; conflicts reject the batch. This is a local interchange format. A real Sentinel mapping requires its source schema and validated examples.

## Financial scope and limitations

Analytics use closed, non-archived rows in the reporting timezone, ordered by close instant, then open instant and ID for reproducible ties. The desktop account selector groups only compatible currency and account type; mobile shows a single selected trading account. Open trades use open time in the journal. Account balances and risk always use full, non-archived history. Archiving a trade excludes it from balances and metrics. Cash movements change balances only. No FX conversions or floating equity. Static limits reference zero realized P&L; trailing limits reference its high-water mark. Profit factor, recovery and normalized risk metrics show N/A when undefined. Decimal calculations use 48 significant digits; chart plotting converts to numbers.

This is an initial local release, with these limits:

- No live MT5 bridge, automated orders, BPR detection or AI. Session labels and rule observations are manual or file-supplied. Ordered stages and AND/OR labels document a checklist. There is no nested rule evaluator, automated invalidation logic, or semantic version diff. Historical versions stay available for review and assignment.
- The strategy comparison uses trade number, not aligned wall-clock equity. Daily journal text is shared across accounts. The reports screen saves one notes draft; printed PDF layout depends on the window size. No automated broker reconciliation, floating-equity limits, MAE/MFE, or automated risk enforcement.
- Use modest local datasets. The app transfers a full workspace snapshot after writes, and parsing and analysis can block the UI. Import limits: 15 MB per file, 25,000 trades or 200,000 candles; Excel expanded metadata limit 50 MB; up to six 5 MB screenshots per trade/day. Keep snapshots under 400 MB. Large journals and sustained heavy use have not been load-tested.
- Tests use synthetic fixtures. Reconcile real imports with broker statements before relying on the results. No performance or compliance guarantees.

</details>
