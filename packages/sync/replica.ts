import { z } from "zod";
import { id, now, schema, type Data } from "../core/model";
import { Journal, tables } from "../core/journal";
import { digest } from "../core/hash";
type Row = Data[keyof Data][number];
const wire = z.object({
  id: z.uuid(),
  device: z.uuid(),
  at: z.iso.datetime(),
  table: z.enum(tables),
  key: z.string().regex(/^[\w-]{1,100}$/),
  parents: z.array(z.uuid()).max(100),
  value: z.record(z.string(), z.unknown()).nullable(),
});
export type Op = Omit<z.infer<typeof wire>, "value"> & { value: Row | null };
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
export const entity = (op: Op) => `${op.table}:${op.key}`;
export const opSchema = wire.transform((o): Op => {
  const value = o.value === null ? null : schema[o.table].parse(o.value);
  if (value && value.id !== o.key) throw Error("Record identity mismatch");
  return { ...o, value };
});
const parse = (s: unknown) => JSON.parse(String(s)) as Op;
export function pack(ops: Op[]) {
  const images = new Map<string, string>();
  const records = ops.map((o) => {
    if (!o.value || !("images" in o.value)) return o;
    return {
      ...o,
      value: {
        ...o.value,
        images: o.value.images.map((img) => {
          const hash = digest(img);
          images.set(hash, img);
          return hash;
        }),
      },
    };
  });
  return { records, images };
}
export async function unpack(
  raw: unknown,
  get: (key: string) => Promise<string>,
) {
  const records = z.array(wire).parse(raw),
    ops: Op[] = [];
  for (const o of records) {
    if (o.value && "images" in o.value) {
      const images: string[] = [];
      for (const key of z
        .array(z.string().regex(/^[a-f0-9]{64}$/))
        .max(6)
        .parse(o.value.images)) {
        const img = await get(key);
        if (digest(img) !== key) throw Error("Screenshot checksum failed");
        images.push(img);
      }
      o.value.images = images;
    }
    ops.push(opSchema.parse(o));
  }
  return ops;
}
// A field merge is safe only for siblings. Keep related execution fields together.
function merge(heads: Op[], all: Map<string, Op>): Row | null | undefined {
  const first = heads[0];
  if (heads.every((x) => same(x.value, first.value))) return first.value;
  if (
    first.table === "versions" ||
    first.parents.length !== 1 ||
    !heads.every((x) => x.value && same(x.parents, first.parents))
  )
    return;
  const base = all.get(first.parents[0])?.value;
  if (!base) return;
  const merged: Record<string, unknown> = { ...base };
  const changes = new Map<string, unknown>();
  const finance = new Set(
    "account symbol side opened closed qty entry exit sl tp basis amount commission swap fee risk actual external position currency initial kind archived".split(
      " ",
    ),
  );
  let financial: unknown, assignment: unknown;
  for (const op of heads) {
    const fields = Object.entries(op.value!).filter(
      ([k, v]) => !same(v, Reflect.get(base, k)),
    );
    if (fields.some(([k]) => finance.has(k))) {
      const next = fields.filter(([k]) => finance.has(k));
      if (financial && !same(financial, next)) return;
      financial = next;
    }
    if (fields.some(([k]) => k === "version" || k === "checks")) {
      const next = fields.filter(([k]) => k === "version" || k === "checks");
      if (assignment && !same(assignment, next)) return;
      assignment = next;
    }
    for (const [k, v] of fields) {
      if (changes.has(k) && !same(changes.get(k), v)) return;
      changes.set(k, v);
      merged[k] = v;
    }
  }
  return schema[first.table].safeParse(merged).data;
}
export class Replica {
  device: string;
  constructor(
    public store: Journal,
    public owner: string,
  ) {
    if (!owner || (this.meta("owner") && this.meta("owner") !== owner))
      throw Error("This journal belongs to a different Google account.");
    this.device = this.meta("device") || id();
    this.set("device", this.device);
    this.set("owner", owner);
    store.onCommit = () => this.capture();
    store.transaction(() => {});
  }
  get db() {
    return this.store.db;
  }
  meta(key: string) {
    return String(
      this.db.prepare("SELECT value FROM sync_meta WHERE id=?").get(key)
        ?.value || "",
    );
  }
  set(key: string, value: string) {
    this.db
      .prepare("INSERT OR REPLACE INTO sync_meta VALUES(?,?)")
      .run(key, value);
  }
  private current(k: string): string[] {
    return JSON.parse(
      String(
        this.db.prepare("SELECT heads FROM sync_heads WHERE entity=?").get(k)
          ?.heads || "[]",
      ),
    );
  }
  private update(k: string, heads: string[]) {
    this.db
      .prepare("INSERT OR REPLACE INTO sync_heads VALUES(?,?)")
      .run(k, JSON.stringify(heads.sort()));
  }
  private insert(op: Op, pending: boolean) {
    this.db
      .prepare(`INSERT INTO sync_ops VALUES(?,?,?,${pending ? 1 : 0})`)
      .run(op.id, entity(op), JSON.stringify(op));
  }
  private local(
    table: keyof Data,
    key: string,
    parents: string[],
    value: Row | null,
  ) {
    const op = {
      id: id(),
      device: this.device,
      at: now(),
      table,
      key,
      parents,
      value,
    };
    this.insert(op, true);
    this.update(entity(op), [op.id]);
    return op;
  }
  private capture() {
    const blocked = new Set(
      this.duplicates()
        .flat()
        .map((o) => entity(o)),
    );
    for (const { entity } of this.db
      .prepare("SELECT entity FROM sync_dirty")
      .all()) {
      const [table, key] = String(entity).split(":") as [keyof Data, string];
      if (!tables.includes(table)) throw Error("Unknown table");
      const parents = this.current(String(entity));
      if (
        blocked.has(String(entity)) ||
        (parents.length > 1 && !this.equalHeads(parents))
      )
        throw Error(
          "Resolve this record's conflict in Settings before editing.",
        );
      const row = this.db
        .prepare(`SELECT payload FROM ${table} WHERE id=?`)
        .get(key);
      if (!row && !parents.length) continue;
      const value = row
        ? schema[table].parse(JSON.parse(String(row.payload)))
        : null;
      if (parents.length && same(this.op(parents[0]).value, value)) continue;
      if (parents.length && this.op(parents[0]).value === null && value)
        throw Error("This record was deleted. Restore it from history first.");
      this.local(table, key, parents, value);
    }
    this.db.exec("DELETE FROM sync_dirty");
  }
  op(key: string) {
    const p = this.db
      .prepare("SELECT payload FROM sync_ops WHERE id=?")
      .get(key);
    if (!p) throw Error("Missing record revision");
    return parse(p.payload);
  }
  ops(onlyPending = false) {
    return this.db
      .prepare(
        "SELECT payload FROM sync_ops " +
          (onlyPending ? "WHERE pending=1 " : "") +
          "ORDER BY rowid",
      )
      .all()
      .map((r) => parse(r.payload));
  }
  pending() {
    return Number(
      this.db.prepare("SELECT count(*) n FROM sync_ops WHERE pending=1").get()!
        .n,
    );
  }
  ack(ops: Op[]) {
    this.store.transaction(() => {
      for (const o of ops)
        this.db.prepare("UPDATE sync_ops SET pending=0 WHERE id=?").run(o.id);
    }, true);
  }
  private equalHeads(ids: string[]) {
    const value = this.op(ids[0]).value;
    return ids.every((id) => same(this.op(id).value, value));
  }
  conflicts() {
    return this.db
      .prepare("SELECT heads FROM sync_heads WHERE json_array_length(heads)>1")
      .all()
      .map((r) => JSON.parse(String(r.heads)) as string[])
      .filter((ids) => !this.equalHeads(ids))
      .map((ids) => ids.map((h) => this.op(h)));
  }
  // Two devices can assign different local IDs to the same broker fill.
  // Keep both revisions, but materialize exactly one in the journal.
  duplicates(): Op[][] {
    const groups: string[][] = JSON.parse(this.meta("duplicates") || "[]");
    return groups.map((ids) => ids.map((key) => this.op(key)));
  }
  private materializeTrades(ops: Op[]) {
    const grouped = new Map<string, Op[]>();
    for (const o of ops)
      this.db.prepare("DELETE FROM trades WHERE id=?").run(o.key);
    for (const o of ops) {
      if (!o.value) continue;
      if (!("external" in o.value) || !o.value.external) {
        this.apply(o);
        continue;
      }
      const { account, external } = o.value;
      const key = JSON.stringify([account, external]);
      let group = grouped.get(key);
      if (!group) {
        group = [];
        const existing = this.db
          .prepare(
            "SELECT id FROM trades WHERE accountId=? AND json_extract(payload,'$.external')=? AND json_extract(payload,'$.external')!=''",
          )
          .get(account, external);
        if (existing) {
          const other = this.op(this.current(`trades:${existing.id}`)[0]);
          group.push(other);
          this.db.prepare("DELETE FROM trades WHERE id=?").run(other.key);
        }
        grouped.set(key, group);
      }
      group.push(o);
    }
    const duplicates: string[][] = [];
    for (const group of grouped.values()) {
      group.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
      this.apply(group[0]);
      if (group.length > 1) duplicates.push(group.map((o) => o.id));
    }
    this.set("duplicates", JSON.stringify(duplicates));
  }
  chooseFill(revision: string, expected: string[]) {
    const groups = this.duplicates();
    const group = groups.find((g) => g.some((o) => o.id === revision));
    if (
      !group ||
      !same(group.map((o) => o.id).sort(), [...expected].sort()) ||
      group.some((o) => !same(this.heads(o), [o.id]))
    )
      throw Error(
        "Review the latest versions and resolve any trade edits first.",
      );
    this.store.transaction(() => {
      for (const o of group) {
        this.db.prepare("DELETE FROM trades WHERE id=?").run(o.key);
        this.local("trades", o.key, [o.id], o.id === revision ? o.value : null);
      }
      this.apply(this.op(revision));
      this.set(
        "duplicates",
        JSON.stringify(
          groups.filter((g) => g !== group).map((g) => g.map((o) => o.id)),
        ),
      );
      this.db.exec("DELETE FROM sync_dirty");
    }, true);
  }
  unresolved() {
    return !!(
      this.conflicts().length ||
      this.duplicates().length ||
      this.forks().length
    );
  }
  forks() {
    const groups = new Map<string, Data["versions"]>();
    for (const v of this.store.list("versions")) {
      const k = v.parent + ":" + v.n;
      const list = groups.get(k) || [];
      list.push(v);
      groups.set(k, list);
    }
    const resolved = this.store.list("prefs");
    return [...groups.values()].filter(
      (group) =>
        group.length > 1 &&
        !resolved.some(
          (p) =>
            p.id === this.forkKey(group) && group.some((v) => v.id === p.value),
        ),
    );
  }
  private forkKey(group: Data["versions"]) {
    return (
      "fork-" +
      digest(
        group
          .map((v) => v.id)
          .sort()
          .join(":"),
      )
    );
  }
  chooseFork(value: string) {
    const group = this.forks().find((g) => g.some((v) => v.id === value));
    const selected = group?.find((v) => v.id === value);
    if (!selected || !group) throw Error("The versions changed. Review again.");
    const next =
      Math.max(
        ...this.store
          .list("versions")
          .filter((v) => v.parent === selected.parent)
          .map((v) => v.n),
      ) + 1;
    this.store.transaction(() => {
      const v = {
        ...selected,
        id: id(),
        at: now(),
        n: next,
        changes: `Selected from concurrent v${selected.n} (${value})`,
      };
      this.db
        .prepare("INSERT INTO versions VALUES(?,?)")
        .run(v.id, JSON.stringify(v));
      const key = this.forkKey(group);
      this.db
        .prepare("INSERT INTO prefs VALUES(?,?)")
        .run(key, JSON.stringify({ id: key, value }));
    });
  }
  latest() {
    return this.db
      .prepare("SELECT heads FROM sync_heads")
      .all()
      .map((r) => this.op(JSON.parse(String(r.heads))[0]));
  }
  restore(ops: Op[]) {
    if (this.pending() || this.unresolved())
      throw Error("Sync pending edits and resolve conflicts before restoring.");
    const parents = new Set(ops.flatMap((o) => o.parents));
    const versions = new Map<string, Op>();
    for (const op of ops) {
      if (!same(this.op(op.id), op))
        throw Error("Backup does not match journal history.");
      if (parents.has(op.id)) continue;
      const prev = versions.get(entity(op));
      if (prev && !same(prev.value, op.value))
        throw Error("Backup contains unresolved versions.");
      versions.set(entity(op), op);
    }
    this.store.transaction(() => {
      this.db.exec("PRAGMA defer_foreign_keys=ON");
      const latest = this.latest();
      for (const o of latest)
        if (
          o.table === "trades" &&
          !same(versions.get(entity(o))?.value ?? null, o.value)
        )
          this.db.prepare("DELETE FROM trades WHERE id=?").run(o.key);
      for (const current of latest) {
        const target = versions.get(entity(current))?.value ?? null;
        if (!same(target, current.value))
          this.apply(
            this.local(current.table, current.key, this.heads(current), target),
          );
      }
      this.db.exec("DELETE FROM sync_dirty");
    }, true);
  }
  private apply(op: Op) {
    if (op.value)
      this.db
        .prepare(
          `INSERT INTO ${op.table}(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload`,
        )
        .run(op.key, JSON.stringify(op.value));
    else this.db.prepare(`DELETE FROM ${op.table} WHERE id=?`).run(op.key);
  }
  resolve(revision: string, expected: string[]) {
    const chosen = this.op(revision),
      heads = this.current(entity(chosen));
    if (!same(heads, [...expected].sort()))
      throw Error("This record has changed. Review it again.");
    this.store.transaction(() => {
      const next = this.local(chosen.table, chosen.key, heads, chosen.value);
      if (chosen.table === "trades")
        this.materializeTrades([
          ...this.duplicates()
            .flat()
            .filter((o) => o.key !== chosen.key),
          next,
        ]);
      else this.apply(next);
      this.db.exec("DELETE FROM sync_dirty");
    }, true);
  }
  heads(op: Op) {
    return this.current(entity(op));
  }
  accept(input: Op[], checkpoint: () => void = () => {}) {
    this.store.transaction(() => {
      this.db.exec("PRAGMA defer_foreign_keys=ON");
      const touched = new Set<string>();
      for (const raw of input) {
        const o = opSchema.parse(raw);
        const found = this.db
          .prepare("SELECT payload FROM sync_ops WHERE id=?")
          .get(o.id);
        if (found) {
          if (!same(parse(found.payload), o))
            throw Error("Conflicting operation ID");
          continue;
        }
        this.insert(o, false);
        touched.add(entity(o));
      }
      const trades = this.duplicates()
        .flat()
        .filter((o) => !touched.has(entity(o)));
      const apply = (o: Op) => {
        if (o.table === "trades") trades.push(o);
        else this.apply(o);
      };
      for (const k of touched) {
        const list = this.db
          .prepare("SELECT payload FROM sync_ops WHERE entity=?")
          .all(k)
          .map((r) => parse(r.payload));
        const all = new Map(list.map((o) => [o.id, o]));
        const parents = new Set(list.flatMap((o) => o.parents));
        const heads = list
          .filter((o) => !parents.has(o.id))
          .sort((a, b) => a.id.localeCompare(b.id));
        const visiting = new Set<string>(),
          verified = new Set<string>();
        function check(key: string) {
          if (verified.has(key)) return;
          if (!all.has(key) || visiting.has(key))
            throw Error("Incomplete or cyclic revision history. Retry sync.");
          visiting.add(key);
          all.get(key)!.parents.forEach(check);
          visiting.delete(key);
          verified.add(key);
        }
        list.forEach((o) => check(o.id));
        const value = merge(heads, all),
          h = heads[0];
        if (heads.length === 1) {
          apply(h);
          this.update(k, [h.id]);
        } else if (heads.every((o) => same(o.value, h.value))) {
          apply(h);
          this.update(
            k,
            heads.map((o) => o.id),
          );
        } else if (value !== undefined)
          apply(
            this.local(
              h.table,
              h.key,
              heads.map((o) => o.id),
              value,
            ),
          );
        else {
          // A concurrent deletion hides the row until an explicit choice.
          apply(heads.find((o) => !o.value) || h);
          this.update(
            k,
            heads.map((o) => o.id),
          );
        }
      }
      if (touched.size && trades.length) this.materializeTrades(trades);
      this.db.exec("DELETE FROM sync_dirty");
      checkpoint();
    }, true);
  }
}
