import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../electron/store";
import {
  blankTrade,
  blankAccount,
  blankVersion,
  id,
  metrics,
  net,
  timestamp,
  trade,
  now,
} from "../src/model";
const a = blankAccount();
test("5,000 synthetic realizations reconcile despite fractional costs", () => {
  const trades = Array.from({ length: 5000 }, (_, i) => ({
    ...rows[i % 3],
    id: id(),
    amount: i % 2 ? "-0.21" : "0.31",
    commission: "-0.04",
    fee: "-0.001",
    swap: "0.001",
  }));
  const s = new Store(":memory:");
  try {
    s.mutate({ op: "account", row: a });
    s.mutate({ op: "trades", rows: trades });
    const m = metrics(s.list("trades"), "America/New_York");
    assert.equal(m.count, trades.length);
    assert.equal(m.total.toString(), "50");
    assert.equal(m.win?.toString(), "0.5");
  } finally {
    s.db.close();
  }
});
a.name = "Synthetic";
const rows = ["100", "-50", "0"].map((amount, i) => ({
  ...blankTrade(a.id),
  symbol: "TEST",
  amount,
  opened: "2026-01-01T10:00:00.000Z",
  closed: `2026-01-0${i + 1}T11:00:00.000Z`,
}));
test("net, expectancy, PF, win rate, drawdown, break-even and missing values", () => {
  const m = metrics(rows, "UTC");
  assert.deepEqual(
    [
      m.total.toString(),
      m.expect?.toFixed(2),
      m.pf?.toString(),
      m.win?.toFixed(4),
      m.dd.toString(),
      m.flat,
      m.avgR,
    ],
    ["50", "16.67", "2", "0.3333", "50", 1, null],
  );
  assert.equal(metrics([], "UTC").win, null);
  assert.equal(metrics(rows.slice(0, 1), "UTC").pf, null);
  assert.equal(trade.safeParse({ ...rows[0], risk: "0" }).success, false);
  assert.equal(
    net({
      ...rows[0],
      commission: "-0.2",
      swap: "0.1",
      fee: "-0.3",
    }).toString(),
    "99.6",
  );
  assert.equal(
    net({ ...rows[0], commission: "-1", basis: "Net" }).toString(),
    "100",
  );
});
test("DST ambiguity, gap and local midnight", () => {
  const zone = "America/New_York";
  for (const t of ["2026-11-01 01:30", "2026-03-08 02:30"])
    assert.throws(() => timestamp(t, zone));
  assert.equal(
    timestamp("2026-11-01T01:30-04:00", zone),
    "2026-11-01T05:30:00.000Z",
  );
  assert.equal(
    metrics(rows, "Pacific/Auckland").days.keys().next().value,
    "2026-01-02",
  );
});
test("restart, edits, images, version attribution, event idempotence, snapshot recovery", () => {
  const dir = mkdtempSync(join(tmpdir(), "tn-")),
    path = join(dir, "test.sqlite");
  let s = new Store(path);
  try {
    s.mutate({ op: "account", row: a });
    const v = blankVersion();
    v.name = "V";
    s.mutate({ op: "version", row: v });
    const t = {
      ...rows[0],
      version: v.id,
      images: ["data:image/png;base64,AAAA"],
    };
    s.mutate({ op: "trades", rows: [t] });
    t.notes = "reviewed";
    s.mutate({ op: "trades", rows: [t] });
    s.mutate({ op: "version", row: { ...v, id: id(), n: 2 } });
    s.db.close();
    s = new Store(path);
    assert.deepEqual(s.list("trades"), [t]);
    const event = {
      eventId: id(),
      strategyId: v.parent,
      versionId: v.id,
      source: "fixture",
      symbol: "TEST",
      timeframe: "5m",
      timestampUtc: now(),
      eventType: "signal",
      conditionResults: [],
    };
    s.mutate({ op: "events", rows: [event, event] });
    assert.equal(s.list("events").length, 1);
    const backup = s.backup();
    s.mutate({ op: "remove", id: t.id });
    assert.throws(() => s.restore(backup.replace("reviewed", "bad")));
    assert.equal(s.list("trades").length, 0);
    s.restore(backup);
    assert.deepEqual(s.list("trades"), [t]);
    assert.throws(() =>
      s.mutate({ op: "trades", rows: [{ ...t, qty: "bad" }] }),
    );
  } finally {
    s.db.close();
    rmSync(dir, { recursive: true });
  }
});
test("partial realizations, atomic duplicate rejection, rollback log and cash separation", () => {
  const s = new Store(":memory:");
  s.mutate({ op: "account", row: a });
  s.mutate({
    op: "cash",
    row: {
      id: id(),
      account: a.id,
      at: now(),
      kind: "Deposit",
      amount: "1000",
      notes: "",
    },
  });
  const batch = {
    id: id(),
    account: a.id,
    at: now(),
    name: "Test",
    count: 2,
    hash: "fixture",
    errors: [],
    changed: false,
    rolled: false,
  };
  const fills = rows.slice(0, 2).map((t) => ({
    ...t,
    batch: batch.id,
    position: "same",
    commission: "-1",
    swap: "-0.25",
    external: id(),
  }));
  s.mutate({ op: "trades", rows: fills, batch });
  assert.equal(metrics(s.list("trades"), "UTC").total.toString(), "47.5");
  const dup = { ...batch, id: id() };
  assert.throws(() =>
    s.mutate({
      op: "trades",
      rows: fills.map((t) => ({ ...t, id: id(), batch: dup.id })),
      batch: dup,
    }),
  );
  assert.equal(s.list("batches").length, 1);
  s.mutate({ op: "rollback", id: batch.id });
  assert.equal(s.list("trades").length, 0);
  assert.equal(s.list("batches")[0].rolled, true);
  s.db.close();
});
