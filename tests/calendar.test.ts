import assert from "node:assert/strict";
import { test } from "node:test";
import { DateTime } from "luxon";
import {
  calendarPeriod,
  monthGrid,
  tradeOnDate,
} from "../packages/core/calendar";
import { blankTrade, metrics, performanceShares } from "../packages/core/model";

test("Break-even trades and days stay neutral in the performance rings", () => {
  const trade = { ...blankTrade("test"), amount: "0" };
  const s = performanceShares(metrics([trade], "UTC"));
  assert.equal(s.amount.ratio, null);
  for (const ring of [s.amount, s.trades, s.days]) {
    assert.equal(ring.loss, 0);
    assert.equal(ring.ratio?.toNumber() ?? 0, 0);
  }
});

test("Calendar periods use reporting days, signed costs and closed, active trades", () => {
  const zone = "America/New_York";
  const row = (closed: string, amount: string) => ({
    ...blankTrade("test"),
    opened: closed,
    closed,
    amount,
  });
  const m = metrics(
    [
      { ...row("2025-01-01T04:59:59Z", "0.30"), fee: "-0.10" },
      row("2025-01-01T05:00:00Z", "-0.10"),
      row("2025-01-01T05:01:00Z", "0.10"),
      row("", "0"),
      { ...row("2025-01-02T15:00:00Z", "100"), archived: true },
      row("2025-01-06T05:00:00Z", "-2"),
    ],
    zone,
  );
  const at = "2025-01-01";
  const week = calendarPeriod(m, at, "Week");
  assert.deepEqual([week.from, week.to], ["2024-12-30", "2025-01-05"]);
  assert.deepEqual([week.wins, week.lossCount, week.counts.size], [2, 1, 2]);
  assert.deepEqual(
    [week.total, week.avg, week.high, week.low].map((v) => v?.toString()),
    ["0.2", "0.1", "0.2", "0"],
  );
  const day = calendarPeriod(m, at, "Day");
  assert.equal(day.trades.length, 2);
  assert.equal(day.total.toString(), "0");
  assert.equal(calendarPeriod(m, at, "Month").total.toString(), "-2");
  assert.equal(
    calendarPeriod(m, at, "Year").months.get("2025-01")?.toString(),
    "-2",
  );
  assert.equal(calendarPeriod(m, "2024-11-01", "Month").avg, null);
});

test("Calendar places leap days, six-week months and manual entries in the selected date", () => {
  const leap = monthGrid(DateTime.utc(2024, 2, 20));
  assert.equal(leap[3], "2024-02-01");
  assert.equal(leap[31], "2024-02-29");
  assert.equal(monthGrid(DateTime.utc(2025, 3, 1)).length, 42);
  for (const zone of ["Pacific/Kiritimati", "America/New_York"]) {
    const trade = tradeOnDate("test", "2024-03-10", zone);
    assert.equal(trade.opened, trade.closed);
    assert.equal(
      DateTime.fromISO(trade.closed, { zone }).toISODate(),
      "2024-03-10",
    );
  }
});
