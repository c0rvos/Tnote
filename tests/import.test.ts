import { test } from "node:test";
import assert from "node:assert/strict";
import {
  detect,
  columns,
  parseRows,
  safeCell,
  readTable,
} from "../src/transfer";
import { ranked } from "../src/strategies";
import { metrics, blankTrade, blankVersion } from "../src/model";
test("signed fees applied once, explicit partial closes, locale, IDs and bad rows", async () => {
  const csv =
    "Symbol;Type;Open time;Close time;Volume;Profit;Commission;Swap;Ticket;Position\nX;Buy;2026.01.02 01:00;2026.01.02 02:00;1;10,2;-0,3;-0,1;1;p\nX;Buy;2026.01.02 01:00;2026.01.02 03:00;1;2;0;0;2;p";
  const rows = await readTable(
    new TextEncoder().encode(csv).buffer,
    "input.csv",
    "utf-8",
  );
  const settings = {
    account: "a",
    currency: "USD",
    tz: "UTC",
    basis: "Gross",
    comma: true,
    batch: "b",
  };
  const result = parseRows(
    [...rows.slice(1), rows[1], ["bad"]],
    detect(rows[0], columns),
    settings,
    [],
  );
  assert.equal(result.errors.length, 2);
  assert.equal(metrics(result.trades, "UTC").total.toString(), "11.8");
  assert.equal(safeCell("=SUM(1,2)"), "'=SUM(1,2)");
  assert.equal(safeCell("-1.25"), "-1.25");
});
test("ranking uses the selected metric, missing R always last", () => {
  const rows = [
    ["100", "100"],
    ["80", "40"],
    ["20", ""],
  ].map(([amount, risk]) => ({
    v: blankVersion(),
    s: metrics([{ ...blankTrade("a"), amount, risk }], "UTC"),
  }));
  assert.equal(ranked(rows, "Net P&L")[0], rows[0]);
  assert.equal(ranked(rows, "Avg R")[0], rows[1]);
  assert.equal(ranked(rows, "Avg R", true)[2], rows[2]);
});
