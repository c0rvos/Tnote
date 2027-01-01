import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../electron/store";
import { codec } from "../electron/snapshot";
import { Replica } from "../packages/sync/replica";
import { Engine } from "../packages/sync/engine";
import {
  type CloudFile,
  Offline,
  Drive,
  Full,
  Throttled,
} from "../packages/sync/drive";
import {
  blankAccount,
  blankTrade,
  blankVersion,
  id,
  now,
  type Trade,
} from "../src/model";
class Files {
  map = new Map<string, { f: CloudFile; body: string }>();
  interrupt = false;
  async list() {
    return {
      files: [...this.map.values()].map((x) => x.f),
      cursor: "1",
      removed: [],
    };
  }
  async create(name: string, body: string) {
    const f = { id: id(), createdTime: now(), name };
    this.map.set(f.id, { f, body });
    if (this.interrupt) {
      this.interrupt = false;
      throw new Offline();
    }
    return f;
  }
  async read(f: CloudFile) {
    return this.map.get(f.id)!.body;
  }
  async remove(f: CloudFile) {
    this.map.delete(f.id);
  }
  async quota() {
    return { usage: "100" };
  }
}
const account = { ...blankAccount(), name: "Test" };
test("connecting a device journal confirms its Google subject and checks Drive before copying", async () => {
  const source = new Store(":memory:");
  source.mutate({ op: "account", row: account });
  source.mutate({ op: "trades", rows: [trade] });
  const raw = source.backup();
  const files = new Files(),
    target = device(files),
    other = device(files);
  try {
    await assert.rejects(
      target.engine.connectLocal("different-subject", raw),
      /Google account changed/,
    );
    assert.equal(files.map.size, 0);
    await target.sync();
    other.db.mutate({
      op: "account",
      row: { ...account, id: id(), name: "Already in Drive" },
    });
    await other.sync();
    await assert.rejects(
      target.engine.connectLocal("subject", raw),
      /already has history/,
    );
    assert.deepEqual(target.db.data(), other.db.data());
    assert.deepEqual(source.list("trades"), [trade]);
    const emptyFiles = new Files(),
      empty = device(emptyFiles),
      fresh = device(emptyFiles);
    try {
      empty.replica.set("automatic", "off");
      await empty.engine.connectLocal("subject", raw);
      assert.equal(empty.engine.status().automatic, true);
      assert.equal(empty.replica.pending(), 0);
      await fresh.sync();
      assert.deepEqual(fresh.db.data(), source.data());
    } finally {
      empty.db.db.close();
      fresh.db.db.close();
    }
  } finally {
    source.db.close();
    target.db.db.close();
    other.db.db.close();
  }
});
test("offline imports of the same broker fill count once and resolve on every device", async () => {
  const files = new Files(),
    a = device(files),
    b = device(files);
  a.db.mutate({ op: "account", row: account });
  await a.sync();
  await b.sync();
  const left = { ...trade, external: "fill-1" },
    right = { ...left, id: id(), amount: "14" };
  a.write(left);
  b.write(right);
  await a.sync();
  await b.sync();
  await a.sync();
  assert.deepEqual(a.row(), b.row());
  assert.equal(a.db.list("trades").length, 1);
  const dup = b.replica.duplicates()[0];
  assert.equal(dup.length, 2);
  await assert.rejects(b.engine.sync("backup"), /conflicts/);
  assert.throws(() => b.replica.chooseFill(dup[0].id, []));
  b.replica.chooseFill(
    dup.find((x) => x.key === right.id)!.id,
    dup.map((x) => x.id),
  );
  await b.sync();
  await a.sync();
  const fresh = device(files);
  await fresh.sync();
  for (const d of [a, b, fresh]) {
    assert.deepEqual(d.db.list("trades"), [right]);
    assert.equal(d.replica.unresolved(), false);
  }
});
test("damaged latest backup falls back to previous history; deleting it leaves the journal intact", async () => {
  const files = new Files(),
    a = device(files);
  a.db.mutate({ op: "account", row: account });
  await a.sync();
  a.write(trade);
  await a.engine.sync("backup");
  const latest = a.engine.status().backups[0];
  files.map.get(latest.id)!.body += "bad";
  const clean = device(files);
  await clean.sync();
  assert.deepEqual(clean.row(), trade);
  await clean.engine.sync("deleteBackup", latest.id);
  assert.equal(files.map.has(latest.id), false);
  assert.deepEqual(clean.row(), trade);
});
const trade = {
  ...blankTrade(account.id),
  amount: "10",
  symbol: "TEST",
  images: ["data:image/png;base64,AAAA"],
};
function device(files: Files, path = ":memory:", owner = "subject") {
  const db = new Store(path),
    replica = new Replica(db, owner),
    engine = new Engine(replica, files, codec);
  return {
    db,
    replica,
    engine,
    sync: () => engine.sync(),
    row: () => db.list("trades")[0],
    write: (t: Trade) => db.mutate({ op: "trades", rows: [t] }),
  };
}
test("two independent SQLite devices merge compatible edits and preserve competing financial edits, deletes and history", async () => {
  const files = new Files(),
    a = device(files),
    b = device(files);
  a.db.mutate({ op: "account", row: account });
  a.write(trade);
  await a.sync();
  await b.sync();
  assert.deepEqual(b.row(), trade);
  const v = { ...blankVersion(), name: "Breakout" };
  b.db.mutate({ op: "version", row: v });
  a.write({ ...trade, amount: "11" });
  b.write({ ...trade, notes: "Phone" });
  await a.sync();
  await b.sync();
  await a.sync();
  assert.equal(a.row().notes, "Phone");
  assert.equal(b.row().amount, "11");
  assert.deepEqual(a.db.list("versions"), [v]);
  a.write({ ...a.row(), amount: "25" });
  b.write({ ...b.row(), amount: "30" });
  await a.sync();
  await b.sync();
  await a.sync();
  const conflict = a.replica.conflicts()[0];
  assert.equal(conflict.length, 2);
  assert.throws(() => a.write(trade), /Resolve/);
  const chosen = conflict.find((o) => (o.value as Trade).amount === "30")!;
  a.replica.resolve(chosen.id, a.replica.heads(chosen));
  await a.sync();
  await b.sync();
  assert.equal(b.replica.conflicts().length, 0);
  assert.equal(a.row().amount, "30");
  b.write({ ...b.row(), notes: "Edited while offline" });
  a.db.mutate({ op: "remove", id: trade.id });
  await a.sync();
  await b.sync();
  await a.sync();
  assert.equal(b.row(), undefined);
  assert.equal(a.row(), undefined);
  const deleted = b.replica.conflicts()[0].find((o) => !o.value)!;
  b.replica.resolve(deleted.id, b.replica.heads(deleted));
  await b.sync();
  await a.sync();
  const clean = device(files);
  await clean.sync();
  assert.equal(clean.row(), undefined);
  assert.equal(clean.replica.conflicts().length, 0);
  const stranger = device(files, ":memory:", "other");
  await stranger.sync();
  assert.equal(stranger.db.list("accounts").length, 0);
  assert.throws(() => new Replica(a.db, "stranger"));
});
test("interrupted push survives restart, backup plus later changes recover, restore protects unsent work", async () => {
  const dir = mkdtempSync(join(tmpdir(), "tnote-queue-")),
    path = join(dir, "user.sqlite"),
    files = new Files();
  let a = device(files, path);
  try {
    a.db.mutate({ op: "account", row: account });
    files.interrupt = true;
    await assert.rejects(a.sync());
    a.db.db.close();
    a = device(files, path);
    assert.equal(a.replica.pending(), 1);
    await a.sync();
    a.write(trade);
    await a.engine.sync("backup");
    const backup = a.engine.status().backups[0];
    a.write({ ...trade, amount: "45" });
    await assert.rejects(a.engine.sync("restore", backup.id), /pending/);
    await a.sync();
    const b = device(files);
    await b.sync();
    assert.equal(b.row().amount, "45");
    await a.engine.sync("restore", backup.id);
    await b.sync();
    assert.deepEqual(b.row(), trade);
    const img = [...files.map.values()].find((x) =>
      x.f.name.includes("-image-"),
    )!;
    img.body += "corrupt";
    const clean = device(files);
    await assert.rejects(clean.sync(), /checksum/);
    assert.equal(clean.row(), undefined);
  } finally {
    a.db.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
test("Drive HTTP adapter confines files, paginates and retries expired access once", async () => {
  const urls: string[] = [],
    tokens: boolean[] = [];
  const api = new Drive(
    async (force) => {
      tokens.push(!!force);
      return "access";
    },
    async (url, opts) => {
      urls.push(String(url));
      if (urls.length === 1) return new Response(null, { status: 401 });
      if (String(url).includes("startPageToken"))
        return Response.json({ startPageToken: "checkpoint" });
      if (opts?.method === "POST") {
        assert.match(String(opts.body), /appDataFolder/);
        return Response.json({ id: "abc", name: "tn2-x", createdTime: now() });
      }
      assert.match(String(url), /spaces=appDataFolder/);
      return Response.json({
        files: [],
        nextPageToken: urls.length === 3 ? "p2" : undefined,
      });
    },
  );
  assert.equal((await api.list()).cursor, "checkpoint");
  assert.equal(tokens[1], true);
  assert.match(urls[3], /pageToken=p2/);
  await api.create("tn2-x", "payload");
});
test("Drive throttling and quota errors remain distinguishable; expired changes tokens fall back to a full index", async () => {
  for (const [status, reason, kind] of [
    [403, "storageQuotaExceeded", Full],
    [429, "too many requests", Throttled],
  ] as const) {
    const api = new Drive(
      async () => "token",
      async () => new Response(reason, { status }),
    );
    await assert.rejects(api.list(), kind);
  }
  const api = new Drive(
    async () => "token",
    async (url) => {
      if (String(url).includes("pageToken=old"))
        return new Response(null, { status: 410 });
      if (String(url).endsWith("startPageToken"))
        return Response.json({ startPageToken: "fresh" });
      return Response.json({ files: [] });
    },
  );
  const list = await api.list("old");
  assert.equal(list.full, true);
  assert.equal(list.cursor, "fresh");
});
test("backup retention prunes only verified snapshots and rejects stale choices", async () => {
  const files = new Files(),
    a = device(files);
  a.replica.set("retention", "3");
  a.db.mutate({ op: "account", row: account });
  a.write(trade);
  for (let i = 0; i < 5; i++) await a.engine.sync("backup");
  const status = a.engine.status();
  assert.equal(status.backups.length, 3);
  assert.equal(
    [...files.map.values()].filter((x) => x.f.name.includes("-image-")).length,
    1,
  );
  const rev = status.history.find((o) => o.entity.startsWith("trades:"))!;
  a.write({ ...trade, amount: "101" });
  assert.throws(() => a.replica.resolve(rev.id, rev.heads), /changed/);
  assert.equal(a.row().amount, "101");
});
test("malformed operation graphs never advance the checkpoint or change balances", async () => {
  const a = device(new Files());
  a.db.mutate({ op: "account", row: account });
  a.write(trade);
  const op = a.replica.ops().find((x) => x.table === "trades")!;
  const key = id();
  assert.throws(
    () =>
      a.replica.accept([{ ...op, id: key, parents: [key] }], () =>
        a.replica.set("cursor", "bad"),
      ),
    /cyclic/,
  );
  assert.equal(a.replica.meta("cursor"), "");
  assert.equal(a.replica.ops().length, 2);
  assert.deepEqual(a.row(), trade);
});
test("parallel strategy versions stay immutable and a preferred successor resolves the fork", async () => {
  const files = new Files(),
    a = device(files),
    b = device(files);
  const first = { ...blankVersion(), name: "Plan" };
  a.db.mutate({ op: "version", row: first });
  await a.sync();
  await b.sync();
  const left = { ...first, id: id(), n: 2, plan: "Left" },
    right = { ...first, id: id(), n: 2, plan: "Right" };
  a.db.mutate({ op: "version", row: left });
  b.db.mutate({ op: "version", row: right });
  await a.sync();
  await b.sync();
  await a.sync();
  assert.equal(a.replica.forks().length, 1);
  a.replica.chooseFork(left.id);
  await a.sync();
  await b.sync();
  assert.equal(b.replica.forks().length, 0);
  assert.equal(b.db.list("versions").find((v) => v.n === 3)?.plan, "Left");
  assert.equal(
    b.db.list("versions").find((v) => v.id === right.id)?.plan,
    "Right",
  );
});

test("a local trade written during backup upload prevents restore from replacing it", async () => {
  const files = new Files(),
    a = device(files);
  a.db.mutate({ op: "account", row: account });
  a.write(trade);
  await a.sync();
  const target = a.engine.status().backups[0];
  a.write({ ...trade, amount: "35" });
  await a.sync();
  const create = files.create.bind(files);
  files.create = async (name, body) => {
    const file = await create(name, body);
    if (name.includes("-snapshot-")) a.write({ ...trade, amount: "51" });
    return file;
  };
  await assert.rejects(a.engine.sync("restore", target.id), /pending/);
  assert.equal(a.row().amount, "51");
  assert.equal(a.replica.pending(), 1);
  files.create = create;
  await a.sync();
  const b = device(files);
  await b.sync();
  assert.equal(b.row().amount, "51");
});

test("an interrupted multi-batch upload recovers without charging a fill twice", async () => {
  const files = new Files(),
    a = device(files),
    b = device(files);
  a.db.mutate({ op: "account", row: account });
  const rows = Array.from({ length: 275 }, (_, i) => ({
    ...trade,
    images: [],
    id: id(),
    external: `fill-${i}`,
  }));
  a.db.mutate({ op: "trades", rows });
  const create = files.create.bind(files);
  let attempt = 0;
  files.create = async (name, body) => {
    if (name.includes("-batch-") && ++attempt === 2)
      throw new Offline("Simulated outage");
    return create(name, body);
  };
  await assert.rejects(a.sync(), /outage/);
  assert.equal(a.replica.pending(), 26);
  await b.sync();
  assert.equal(b.db.list("trades").length, 249);
  await a.sync();
  await b.sync();
  assert.equal(b.db.list("trades").length, 275);
  assert.equal(a.replica.pending(), 0);
  assert.equal(b.replica.unresolved(), false);
});
