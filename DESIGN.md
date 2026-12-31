# Original desktop implementation plan (0.1)

For the current architecture, see [MIGRATION.md](MIGRATION.md) and [CLOUD.md](CLOUD.md). The plan below describes the original local-only release.

1. Build and test the local SQLite repository, validated bridge, decimal metrics and filters.
2. Wire accounts, executions, trade reviews, calendar and performance screens. Test with synthetic data in an isolated database.
3. Add strategy versions and comparisons, imports, backups, risk, exports and replay.
4. Run TypeScript, unit, integration and desktop journey tests before Windows packaging.

```
React routes <-> shared selectors (Decimal, Luxon) -> charts
   |                 |
   +-- isolated preload -- validated Electron main -- SQLite
                                  |                  (one file per workspace)
                              native dialogs
```

Schema: accounts 1:N cash and trades; strategies 1:N immutable versions 1:N trades; batches 1:N trades. Each trade owns execution, review, checklist and attachment data. Day notes, preferences, observations and candle feeds have independent keys. Backups include managed image bytes. Use Electron's bundled native SQLite binding to avoid ABI mismatches. No network services, account credentials, or Rust build dependency. Use React/TypeScript, Vite, Zod, Lucide, ECharts, lightweight-charts, Papa Parse and ExcelJS.

Routes: Dashboard → Calendar / Trades / Analytics; Strategies → leaderboard / compare / rules / unassigned; Accounts → Risk; Import & export → trades / candles / events; Replay; Reports; Settings → backup / restore. Shared filters apply to trading results; account balances and limits always use full history.

Assumptions: start with an empty personal database. Explicitly separate account kind and currency. No currency conversions. Represent each partial realization as its own journal row with an optional shared position ID; no heuristic matching. Users supply signed costs and gross or net realized amounts. Risk limits refer to realized results. Broker HTML needs tabular history. No supplied Sentinel schema, credentials, live feed, or historical candles; accept documented local files only. Automated brokerage, AI and sync are out of scope.
