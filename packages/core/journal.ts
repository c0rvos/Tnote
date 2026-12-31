import { z } from "zod";
import {
  type Cmd,
  type Data,
  command,
  fingerprint,
  now,
  schema,
} from "./model";
import { digest } from "./hash";

export const tables = Object.keys(schema) as (keyof Data)[];
export type SQL = {
  exec: (sql: string) => void;
  prepare: (sql: string) => {
    all: (...args: string[]) => Record<string, unknown>[];
    get: (...args: string[]) => Record<string, unknown> | undefined;
    run: (...args: string[]) => unknown;
  };
  close: () => void;
};
const fk = (field: string, target: string) =>
  `, ${field}Id TEXT GENERATED ALWAYS AS (json_extract(payload,'$.${field}')) REFERENCES ${target}(id)`;
export class Journal {
  db: SQL;
  constructor(db: SQL) {
    this.db = db;
    this.db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;");
    const v = Number(
      this.db.prepare("PRAGMA user_version").get()!.user_version,
    );
    if (v > 2) throw Error("A newer version of Tnote is required");
    if (v === 0)
      this.transaction(() => {
        for (const table of tables) {
          let extra = ["cash", "trades", "batches"].includes(table)
            ? fk("account", "accounts")
            : "";
          if (table === "trades")
            extra += fk("version", "versions") + fk("batch", "batches");
          if (table === "events") extra += fk("versionId", "versions");
          this.db.exec(
            `CREATE TABLE ${table}(id TEXT PRIMARY KEY,payload TEXT NOT NULL CHECK(json_valid(payload))${extra}) STRICT`,
          );
        }
        this.db
          .exec(`CREATE UNIQUE INDEX versions_num ON versions(json_extract(payload,'$.parent'),json_extract(payload,'$.n'));
   CREATE UNIQUE INDEX external_id ON trades(accountId,json_extract(payload,'$.external')) WHERE json_extract(payload,'$.external')!='';
   CREATE INDEX closed ON trades(accountId,json_extract(payload,'$.closed'));
   CREATE INDEX linked ON trades(versionId); PRAGMA user_version=1`);
      });
    if (v < 2)
      this.transaction(() => {
        this.db
          .exec(`CREATE TABLE sync_meta(id TEXT PRIMARY KEY,value TEXT NOT NULL);
       CREATE TABLE sync_ops(id TEXT PRIMARY KEY, entity TEXT NOT NULL, payload TEXT NOT NULL, pending INTEGER NOT NULL);
       CREATE INDEX sync_entity ON sync_ops(entity);
       CREATE INDEX sync_queue ON sync_ops(pending);
       CREATE TABLE sync_dirty(entity TEXT PRIMARY KEY);
       CREATE TABLE sync_heads(entity TEXT PRIMARY KEY, heads TEXT NOT NULL);
       CREATE TABLE sync_files(id TEXT PRIMARY KEY);
       DROP INDEX versions_num;
       CREATE INDEX versions_parent ON versions(json_extract(payload,'$.parent'));
       PRAGMA user_version=2;`);
        for (const k of tables) {
          this.db.exec(`INSERT INTO sync_dirty SELECT '${k}:'||id FROM ${k};
        CREATE TRIGGER ${k}_insert AFTER INSERT ON ${k} BEGIN INSERT INTO sync_dirty VALUES('${k}:'||new.id) ON CONFLICT DO NOTHING; END;
        CREATE TRIGGER ${k}_update AFTER UPDATE ON ${k} WHEN new.payload<>old.payload BEGIN INSERT INTO sync_dirty VALUES('${k}:'||new.id) ON CONFLICT DO NOTHING; END;
        CREATE TRIGGER ${k}_delete AFTER DELETE ON ${k} BEGIN INSERT INTO sync_dirty VALUES('${k}:'||old.id) ON CONFLICT DO NOTHING; END;`);
        }
      });
  }
  onCommit?: () => void;
  transaction(work: () => void, remote = false) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      work();
      if (!remote) this.onCommit?.();
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  list<K extends keyof Data>(k: K): Data[K] {
    return this.db
      .prepare(`SELECT payload FROM ${k} ORDER BY rowid`)
      .all()
      .map((r) => JSON.parse(String(r.payload))) as Data[K];
  }
  data() {
    return Object.fromEntries(tables.map((k) => [k, this.list(k)])) as Data;
  }
  private put<K extends keyof Data>(
    k: K,
    row: Data[K][number],
    insert = false,
  ) {
    this.db
      .prepare(
        `INSERT INTO ${k}(id,payload) VALUES(?,?) ${insert ? "" : "ON CONFLICT(id) DO UPDATE SET payload=excluded.payload"}`,
      )
      .run(row.id, JSON.stringify(row));
  }
  private dirty(id: string | null) {
    if (!id) return;
    const batch = this.list("batches").find((b) => b.id === id);
    if (batch && !batch.changed)
      this.put("batches", { ...batch, changed: true });
  }
  mutate(input: Cmd) {
    const c = command.parse(input);
    let message = "Saved";
    this.transaction(() => {
      switch (c.op) {
        case "account": {
          const old = this.list("accounts").find((a) => a.id === c.row.id);
          if (
            old &&
            (old.currency !== c.row.currency || old.kind !== c.row.kind) &&
            [
              ...this.list("trades"),
              ...this.list("cash"),
              ...this.list("batches"),
            ].some((t) => t.account === old.id)
          )
            throw Error("Currency and account type are locked after activity");
          this.put("accounts", c.row);
          break;
        }
        case "version": {
          const n = Math.max(
            0,
            ...this.list("versions")
              .filter((v) => v.parent === c.row.parent)
              .map((v) => v.n),
          );
          if (c.row.n !== n + 1)
            throw Error("Version has changed. Reopen the strategy.");
          this.put("versions", c.row, true);
          break;
        }
        case "cash":
          this.put("cash", c.row, true);
          break;
        case "note":
          this.put("notes", c.row);
          break;
        case "feed":
          this.put("feeds", c.row, true);
          break;
        case "events": {
          let added = 0;
          const versions = this.list("versions"),
            seen = new Map(this.list("events").map((e) => [e.id, e]));
          for (const e of c.rows) {
            if (
              !versions.some(
                (v) => v.id === e.versionId && v.parent === e.strategyId,
              )
            )
              throw Error("Unknown strategy or version");
            const row = { ...e, id: e.eventId },
              old = seen.get(row.id);
            if (old) {
              if (JSON.stringify(old) !== JSON.stringify(row))
                throw Error("Conflicting event ID");
              continue;
            }
            this.put("events", row, true);
            seen.set(row.id, row);
            added++;
          }
          message = `${added} new observations saved`;
          break;
        }
        case "prefs":
          c.rows.forEach((r) => this.put("prefs", r));
          break;
        case "remove": {
          const t = this.list("trades").find((t) => t.id === c.id);
          if (!t) throw Error("Trade not found");
          this.dirty(t.batch);
          this.db.prepare("DELETE FROM trades WHERE id=?").run(c.id);
          message = "Trade deleted";
          break;
        }
        case "trades": {
          const current = this.list("trades"),
            existing = new Map(current.map((t) => [t.id, t])),
            seen = new Set(current.map(fingerprint));
          const versions = this.list("versions");
          if (c.batch) {
            if (
              c.batch.rolled ||
              c.batch.changed ||
              c.batch.count !== c.rows.length
            )
              throw Error("Invalid batch");
            this.put("batches", c.batch, true);
          }
          for (const row of c.rows) {
            const old = existing.get(row.id);
            if (
              row.checks.length >
              (versions.find((v) => v.id === row.version)?.rules.length || 0)
            )
              throw Error("Checklist mismatch");
            if (c.batch) {
              if (
                row.batch !== c.batch.id ||
                row.account !== c.batch.account ||
                seen.has(fingerprint(row))
              )
                throw Error("Duplicate or inconsistent import");
              seen.add(fingerprint(row));
            } else {
              if (
                row.batch !== (old?.batch ?? null) ||
                (old && old.account !== row.account)
              )
                throw Error("Account and batch cannot be reassigned");
              this.dirty(row.batch);
            }
            this.put("trades", row, !!c.batch);
          }
          message = c.batch
            ? `Imported ${c.rows.length} trades`
            : "Trades saved";
          break;
        }
        case "rollback": {
          const b = this.list("batches").find((b) => b.id === c.id);
          if (!b || b.changed || b.rolled)
            throw Error("This batch cannot be rolled back safely");
          this.db.prepare("DELETE FROM trades WHERE batchId=?").run(b.id);
          this.put("batches", { ...b, rolled: true });
          message = "Import rolled back";
          break;
        }
        default:
          throw Error("Unknown operation");
      }
    });
    return message;
  }
  backup() {
    const body = JSON.stringify({
      version: 1,
      created: now(),
      data: this.data(),
    });
    return JSON.stringify({ body, sha256: digest(body) });
  }
  restore(raw: string) {
    const { body, sha256 } = JSON.parse(raw);
    if (typeof body !== "string" || sha256 !== digest(body))
      throw Error("Snapshot checksum failed");
    const { version, data } = JSON.parse(body);
    if (version !== 1) throw Error("Unsupported snapshot version");
    this.transaction(() => {
      for (const k of [...tables].reverse()) this.db.exec(`DELETE FROM ${k}`);
      for (const k of tables)
        for (const row of z.array(schema[k]).parse(data[k]))
          this.put(k, row, true);
      if (this.db.prepare("PRAGMA foreign_key_check").get())
        throw Error("Inconsistent snapshot");
    });
  }
}
