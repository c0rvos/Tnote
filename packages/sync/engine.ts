import { z } from "zod";
import { fromByteArray, toByteArray } from "base64-js";
import { id, now } from "../core/model";
import { digest } from "../core/hash";
import { AuthRequired } from "./auth";
import { Full, Offline, Throttled, type Cloud, type CloudFile } from "./drive";
import { Replica, entity, pack, unpack, type Op } from "./replica";
export type Codec = {
  encode: (json: string) => Uint8Array;
  decode: (bytes: Uint8Array) => string;
};
const envelope = z.object({
  version: z.literal(2),
  owner: z.string(),
  created: z.iso.datetime(),
  records: z.array(z.unknown()),
  attachments: z.array(z.string()),
  batches: z.array(z.string()),
});
const describe = (op: Op) => ({
  id: op.id,
  at: op.at,
  device: op.device.slice(0, 8),
  entity: entity(op),
  value: op.value
    ? JSON.stringify(
        {
          ...op.value,
          ...("images" in op.value
            ? { images: op.value.images.map((img) => digest(img).slice(0, 12)) }
            : {}),
          ...("bars" in op.value ? { bars: op.value.bars.length } : {}),
        },
        null,
        2,
      )
    : "Deleted",
});
export class Engine {
  running = false;
  private failures = 0;
  retryAt = 0;
  private prefix: string;
  private files: CloudFile[];
  private log: string[] = [];
  private failure = "";
  private quota?: { usage: string; limit?: string };
  constructor(
    public replica: Replica,
    private cloud: Cloud,
    private codec: Codec,
    private notify: (changed?: boolean) => void = () => {},
  ) {
    this.prefix = `tn2-${digest(replica.owner).slice(0, 24)}-`;
    this.files = JSON.parse(replica.meta("index") || "[]");
    this.log = JSON.parse(replica.meta("log") || "[]");
  }
  get automatic() {
    return this.replica.meta("automatic") !== "off";
  }
  get retention() {
    return Number(this.replica.meta("retention")) || 7;
  }
  private backups() {
    return this.files
      .filter((f) => f.name.startsWith(this.prefix + "snapshot-"))
      .sort((a, b) => b.createdTime.localeCompare(a.createdTime));
  }
  status() {
    const r = this.replica,
      pending = r.pending(),
      conflicts = r.conflicts(),
      forks = r.forks(),
      duplicates = r.duplicates();
    const activity = this.running
      ? "Synchronizing"
      : this.failure ||
        (conflicts.length || forks.length || duplicates.length
          ? "Conflict detected"
          : pending
            ? "Pending changes"
            : r.meta("success")
              ? "Synchronized"
              : "Ready to sync");
    const recent = r.db
      .prepare("SELECT payload FROM sync_ops ORDER BY rowid DESC LIMIT 50")
      .all()
      .map((x) => JSON.parse(String(x.payload)) as Op);
    const version = (o: Op) => ({ ...describe(o), heads: r.heads(o) });
    return {
      activity,
      last: r.meta("success"),
      pending,
      automatic: this.automatic,
      retention: this.retention,
      device: r.device.slice(0, 8),
      devices: r.db
        .prepare(
          "SELECT DISTINCT json_extract(payload,'$.device') name FROM sync_ops",
        )
        .all()
        .map((x) => String(x.name).slice(0, 8)),
      backups: this.backups(),
      forks,
      duplicates: duplicates.map((group) => group.map(version)),
      conflicts: conflicts.map((group) => group.map(version)),
      history: recent.map(version),
      logs: this.log,
      quota: this.quota,
      requests: "requests" in this.cloud ? Number(this.cloud.requests) : 0,
    };
  }
  private line(s: string) {
    this.log = [`${now()} · ${s}`, ...this.log].slice(0, 30);
    this.replica.set("log", JSON.stringify(this.log));
  }
  private async checked(f: CloudFile) {
    const body = await this.cloud.read(f);
    if (!f.name.endsWith("-" + digest(body)))
      throw Error("Drive file checksum failed.");
    return body;
  }
  private async decode(
    f: CloudFile,
    files: CloudFile[],
    cache: Map<string, string>,
  ) {
    const raw = await this.checked(f);
    const json = f.name.startsWith(this.prefix + "snapshot-")
      ? this.codec.decode(toByteArray(raw))
      : raw;
    const data = envelope.parse(JSON.parse(json));
    if (data.owner !== this.replica.owner) throw Error("Incorrect account.");
    const ops = await unpack(data.records, async (hash) => {
      if (!data.attachments.includes(hash))
        throw Error("Invalid attachment manifest.");
      const img = files.find((x) => x.name === this.prefix + "image-" + hash);
      if (!img) throw Error("Missing screenshot. Retry sync.");
      if (!cache.has(hash)) cache.set(hash, await this.checked(img));
      return cache.get(hash)!;
    });
    return { ops, seen: data.batches };
  }
  private async pull() {
    const r = this.replica,
      cursor = r.meta("cursor");
    const page = await this.cloud.list(cursor || undefined);
    const index = new Map((page.full ? [] : this.files).map((f) => [f.id, f]));
    for (const f of page.files)
      if (f.name.startsWith(this.prefix)) index.set(f.id, f);
    for (const key of page.removed) index.delete(key);
    const files = [...index.values()],
      cache = new Map<string, string>(),
      ops: Op[] = [],
      seen = new Set<string>();
    if (!cursor && !r.latest().length) {
      const candidates = files
        .filter((f) => f.name.startsWith(this.prefix + "snapshot-"))
        .sort((a, b) => b.createdTime.localeCompare(a.createdTime));
      if (candidates.length) {
        for (const f of candidates) {
          try {
            const snapshot = await this.decode(f, files, cache);
            for (const op of snapshot.ops) ops.push(op);
            snapshot.seen.forEach((x) => seen.add(x));
            break;
          } catch (e) {
            if (
              e instanceof Full ||
              e instanceof AuthRequired ||
              e instanceof Offline ||
              e instanceof Throttled
            )
              throw e;
            this.line("Snapshot verification failed. Trying earlier history.");
            if (
              f === candidates.at(-1) &&
              !files.some((x) => x.name.startsWith(this.prefix + "batch-"))
            )
              throw e;
          }
        }
      }
    }
    for (const f of files) {
      if (
        !f.name.startsWith(this.prefix + "batch-") ||
        seen.has(f.id) ||
        r.db.prepare("SELECT id FROM sync_files WHERE id=?").get(f.id)
      )
        continue;
      for (const op of (await this.decode(f, files, cache)).ops) ops.push(op);
      seen.add(f.id);
    }
    r.accept(ops, () => {
      for (const key of seen)
        r.db.prepare("INSERT OR IGNORE INTO sync_files VALUES(?)").run(key);
      r.set("cursor", page.cursor);
      r.set("index", JSON.stringify(files));
    });
    this.files = files;
    if (ops.length) {
      this.line(`Reviewed ${ops.length} downloaded changes`);
      this.notify(true);
    }
  }
  private async send(ops: Op[], backup = false) {
    const r = this.replica,
      { records, images } = pack(ops);
    for (const [hash, img] of images) {
      const name = this.prefix + "image-" + hash;
      if (!this.files.some((f) => f.name === name))
        this.files.push(await this.cloud.create(name, img));
    }
    const envelope = JSON.stringify({
      version: 2,
      owner: r.owner,
      created: now(),
      records,
      attachments: [...images.keys()],
      batches: backup
        ? r.db
            .prepare("SELECT id FROM sync_files")
            .all()
            .map((f) => f.id)
        : [],
    });
    const body = backup ? fromByteArray(this.codec.encode(envelope)) : envelope;
    if (body.length > 128000000) throw Error("Cloud file exceeds 128 MB.");
    const name =
      this.prefix +
      (backup ? "snapshot-" : "batch-") +
      id() +
      "-" +
      digest(body);
    const f = await this.cloud.create(name, body);
    this.files.push(f);
    if (backup) {
      const verified = await this.decode(f, this.files, new Map());
      if (JSON.stringify(verified.ops) !== JSON.stringify(ops))
        throw Error("Backup readback mismatch.");
      r.set("backup", now());
      for (const old of this.backups().slice(this.retention)) {
        await this.cloud.remove(old);
        this.files = this.files.filter((x) => x.id !== old.id);
      }
      this.line("Verified SQLite backup");
    } else {
      r.ack(ops);
      r.db.prepare("INSERT OR IGNORE INTO sync_files VALUES(?)").run(f.id);
      this.line(`Uploaded ${ops.length} changes`);
    }
    r.set("index", JSON.stringify(this.files));
  }
  // The caller has confirmed a specific Google subject. Never use a cached
  // empty listing to decide whether it is safe to seed a Drive journal.
  async connectLocal(owner: string, backup: string) {
    if (owner !== this.replica.owner)
      throw Error("Google account changed. Confirm the destination again.");
    const checkEmpty = () => {
      if (this.replica.db.prepare("SELECT 1 FROM sync_ops LIMIT 1").get())
        throw Error(
          "This Google journal already has history. Nothing was copied. Your original device journal is separate.",
        );
    };
    if (this.running) throw Error("Wait for synchronization to finish.");
    checkEmpty();
    await this.sync();
    checkEmpty();
    this.replica.store.restore(backup);
    this.replica.set("automatic", "on");
    this.notify(true);
    await this.sync();
  }
  async sync(
    action: "sync" | "backup" | "restore" | "deleteBackup" = "sync",
    backupId = "",
  ) {
    if (this.running) throw Error("Sync already in progress.");
    const r = this.replica;
    if (action === "restore" && (r.pending() || r.unresolved()))
      throw Error("Sync pending edits and resolve conflicts first.");
    this.running = true;
    this.notify();
    try {
      await this.pull();
      if (action === "deleteBackup") {
        const target = this.backups().find((f) => f.id === backupId);
        if (!target) throw Error("Backup no longer available.");
        await this.cloud.remove(target);
        this.files = this.files.filter((f) => f.id !== target.id);
        r.set("index", JSON.stringify(this.files));
        this.line("Deleted Drive backup");
        return;
      }
      if (action === "backup" && r.unresolved())
        throw Error("Resolve conflicts before creating a backup.");
      if (action === "restore") {
        const target = this.backups().find((f) => f.id === backupId);
        if (!target) throw Error("Backup no longer available.");
        const { ops } = await this.decode(target, this.files, new Map());
        if (r.pending() || r.unresolved())
          throw Error("Resolve new changes before restoring.");
        await this.send(r.ops(), true);
        r.restore(ops);
        this.notify(true);
      }
      const pending = r.ops(true);
      for (let i = 0; i < pending.length; i += 250)
        await this.send(pending.slice(i, i + 250));
      if (
        !r.unresolved() &&
        !r.pending() &&
        (action === "backup" ||
          (action === "sync" &&
            r.latest().length &&
            (!r.meta("backup") ||
              Date.now() - Date.parse(r.meta("backup")) > 86400000)))
      )
        await this.send(r.ops(), true);
      if (!this.quota || Date.now() - Number(r.meta("quotaAt")) > 3600000) {
        this.quota = await this.cloud.quota();
        r.set("quotaAt", String(Date.now()));
      }
      this.failure = "";
      this.failures = 0;
      this.retryAt = 0;
      r.set("success", now());
      this.line("Sync completed");
    } catch (e) {
      this.failure =
        e instanceof AuthRequired
          ? "Authentication required"
          : e instanceof Full
            ? "Storage full"
            : e instanceof Offline || e instanceof TypeError
              ? "Offline"
              : "Synchronization failed";
      this.retryAt =
        Date.now() +
        Math.min(
          900000,
          (e instanceof Throttled ? 60000 : 5000) * 2 ** this.failures++,
        );
      this.line(this.failure);
      throw Error(
        e instanceof z.ZodError
          ? "Downloaded data failed validation."
          : e instanceof Error
            ? e.message
            : this.failure,
      );
    } finally {
      this.running = false;
      this.notify();
    }
  }
}
export type SyncStatus = ReturnType<Engine["status"]>;
export class Scheduler {
  private timer?: ReturnType<typeof setTimeout>;
  private stopped = false;
  constructor(public engine: Engine) {}
  schedule(delay = 1500) {
    clearTimeout(this.timer);
    if (this.stopped || !this.engine.automatic) return;
    this.timer = setTimeout(
      async () => {
        if (this.engine.running) {
          this.schedule(3000);
          return;
        }
        try {
          await this.engine.sync();
          this.schedule(this.engine.replica.pending() ? 2000 : 180000);
        } catch {
          this.schedule(Math.max(5000, this.engine.retryAt - Date.now()));
        }
      },
      Math.max(delay, this.engine.retryAt - Date.now()),
    );
  }
  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
  }
}
