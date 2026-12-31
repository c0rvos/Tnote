import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { Journal, tables } from "../packages/core/journal";
import { blankAccount, blankTrade } from "../packages/core/model";
import { Replica } from "../packages/sync/replica";
test("v1 migration preserves original trades, images and device-only data, and reopens idempotently", () => {
  const db = new DatabaseSync(":memory:");
  for (const k of tables)
    db.exec(
      `CREATE TABLE ${k}(id TEXT PRIMARY KEY,payload TEXT NOT NULL) STRICT`,
    );
  db.exec(
    "CREATE UNIQUE INDEX versions_num ON versions(json_extract(payload,'$.parent'),json_extract(payload,'$.n')); PRAGMA user_version=1",
  );
  const account = { ...blankAccount(), name: "Retained" },
    trade = {
      ...blankTrade(account.id),
      symbol: "A",
      amount: "1.0001",
      images: ["data:image/png;base64,AAAA"],
    };
  db.prepare("INSERT INTO accounts VALUES(?,?)").run(
    account.id,
    JSON.stringify(account),
  );
  db.prepare("INSERT INTO trades VALUES(?,?)").run(
    trade.id,
    JSON.stringify(trade),
  );
  const migrated = new Journal(db);
  assert.deepEqual(migrated.list("trades"), [trade]);
  assert.equal(db.prepare("SELECT count(*) n FROM sync_ops").get()!.n, 0);
  const a = new Replica(new Journal(db), "fixture");
  assert.equal(a.pending(), 2);
  const b = new Replica(new Journal(db), "fixture");
  assert.equal(b.pending(), 2);
  assert.equal(db.prepare("PRAGMA user_version").get()!.user_version, 2);
  db.close();
});
