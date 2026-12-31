# Tnote 0.2.1

A local-first trading journal for Windows with a React Native/Expo companion. There are no preloaded example trades or sample workspace. Choose **Create account**, then **Add trade** or **Trades → Import & export**. The trading account type “Demo” remains available for records you enter from a practice broker. Use Settings to switch from Simple to Advanced without changing the journal.

This source tree contains Google authentication and a personal Drive synchronization implementation. The local builds have **no registered Google clients** and cannot connect to Google. See [cloud architecture, release configuration and validation](CLOUD.md) and the [migration plan](MIGRATION.md). Never treat the local builds as a cloud backup. Export a backup before changing or removing a device.

## Run on Windows

Run `release\0.2.1\Tnote Setup 0.2.1.exe` or launch `release\0.2.1\win-unpacked\Tnote.exe` alongside its supporting files. The build is unsigned. No login, service, Python, Rust, or separate database installation is required.

To build from source use Windows x64, Node.js 26 and npm:

```powershell
npm.cmd ci
npx.cmd electron --version
npm.cmd start
```

Electron downloads its runtime on first use. Building and packaging require the npm, Electron and NSIS dependencies or cached copies. Running the app needs no connection.

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run e2e
npm.cmd run package
```

`package` repeats the build and test gates before making the executable and installer. Run `npx.cmd tsx tests/packaged.ts` to smoke-test the unpacked application, and `node scripts/source.mjs` to create the source archive. The desktop tests launch Electron with a temporary data directory and synthetic records. Screenshots go in `test-results`. See [CLOUD.md](CLOUD.md) for the current architecture.

## Mobile

`release\0.2.1\Tnote-0.2.1-android.apk` is a development-signed build for Android 7+ on arm64-v8a or x86_64. Use it for evaluation. A different signing key for a future release may require uninstalling this build first, so export your journal before upgrading. `release\0.2.1\ios-bundle` contains Expo bytecode for the iOS target. A signed native app must still be built on macOS.

Choose **Continue locally** and name your trading account. On mobile, **Trades → CSV files** accepts UTF-8 CSV with recognized headers (up to 10 MB and 25,000 rows). Use **More → Settings** for backups, themes and Advanced mode. Backups in `.tnote` format work across platforms. Exported files contain private financial information.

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
