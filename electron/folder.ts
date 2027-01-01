import { join, isAbsolute } from "node:path";
import { readFileSync, existsSync } from "node:fs";
import {
  mkdir,
  readFile,
  writeFile,
  rename,
  rm,
  lstat,
} from "node:fs/promises";
import { z } from "zod";
import { id, now } from "../packages/core/model";
import { digest } from "../packages/core/hash";

// The destination is installation-specific. Never import it from a journal,
// sync it as a preference, or allow the renderer to supply a directory.
const binding = z.object({
  path: z.string().refine(isAbsolute),
  key: z.uuid(),
  last: z.string(),
  hash: z.string(),
  files: z.array(z.string().regex(/^Tnote-[0-9TZ.-]+-[a-f0-9-]{36}\.tnote$/)),
});
type Binding = z.infer<typeof binding>;
const marker = "Tnote-folder-id.txt";
export class FolderBackups {
  private target?: Binding;
  private timer?: ReturnType<typeof setTimeout>;
  private pending = false;
  private error = "";
  private active = true;
  writing = false;
  constructor(
    private config: string,
    private snapshot: () => string,
    private notify: () => void,
  ) {
    if (existsSync(config)) {
      try {
        this.target = binding.parse(JSON.parse(readFileSync(config, "utf8")));
      } catch {
        this.error =
          "Backup settings could not be read. Choose the folder again.";
      }
    }
  }
  status() {
    return {
      path: this.target?.path || "",
      last: this.target?.last || "",
      pending: this.pending,
      writing: this.writing,
      error: this.error,
    };
  }
  pause() {
    clearTimeout(this.timer);
    this.active = false;
  }
  resume() {
    this.active = true;
    this.schedule();
  }
  schedule(delay = 2000) {
    if (!this.target || !this.active) return;
    this.pending = true;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.write(false), delay);
  }
  private async persist(target: Binding) {
    await writeFile(this.config + ".tmp", JSON.stringify(target), {
      mode: 0o600,
    });
    await rename(this.config + ".tmp", this.config);
    this.target = target;
  }
  async choose(parent: string) {
    if (this.writing) throw Error("A backup is in progress.");
    clearTimeout(this.timer);
    const key = id(),
      path = join(parent, `Tnote backups ${key.slice(0, 8)}`);
    try {
      await mkdir(path);
      await writeFile(join(path, marker), key, { flag: "wx" });
      await this.persist({ path, key, last: "", hash: "", files: [] });
    } catch (e) {
      this.schedule();
      throw e;
    }
    await this.write();
  }
  async disable() {
    if (this.writing) throw Error("A backup is in progress.");
    clearTimeout(this.timer);
    await rm(this.config, { force: true });
    this.target = undefined;
    this.error = "";
    this.pending = false;
  }
  private async check(t: Binding) {
    if (
      (await lstat(t.path)).isSymbolicLink() ||
      (await readFile(join(t.path, marker), "utf8")) !== t.key
    )
      throw Error("The selected folder changed.");
  }
  async write(force = true) {
    const t = this.target;
    if (!t || !this.active) return;
    if (this.writing) {
      this.schedule();
      return;
    }
    clearTimeout(this.timer);
    this.pending = false;
    this.writing = true;
    this.notify();
    try {
      const raw = this.snapshot();
      if (Buffer.byteLength(raw) > 400_000_000)
        throw Error("Backup exceeds the restore limit.");
      const hash = digest(
        JSON.stringify(JSON.parse(JSON.parse(raw).body).data),
      );
      await this.check(t);
      this.error = "";
      if (!force && t.hash === hash && t.files[0]) {
        try {
          const previous = JSON.parse(
            await readFile(join(t.path, t.files[0]), "utf8"),
          );
          if (
            digest(previous.body) === previous.sha256 &&
            digest(JSON.stringify(JSON.parse(previous.body).data)) === hash
          )
            return;
        } catch {
          /* Replace a missing or corrupt snapshot with a new version. */
        }
      }
      const last = now(),
        name = `Tnote-${last.replaceAll(":", "-")}-${id()}.tnote`;
      const file = join(t.path, name),
        temp = file + ".partial";
      try {
        await writeFile(temp, raw, { flag: "wx" });
        if ((await readFile(temp, "utf8")) !== raw)
          throw Error("Backup readback mismatch.");
        await this.check(t);
        await rename(temp, file);
      } catch (e) {
        await rm(temp, { force: true }).catch(() => {});
        throw e;
      }
      const files = [name, ...t.files];
      await this.persist({ ...t, files: files.slice(0, 7), last, hash });
      // Only prune names previously recorded by this installation.
      for (const old of files.slice(7)) {
        await this.check(t);
        await rm(join(t.path, old), { force: true }).catch(() => {
          this.error = "Backup saved. An older file could not be removed.";
        });
      }
    } catch {
      this.error =
        "Backup pending. Check the selected folder, available space and Drive for desktop. Tnote will retry.";
      this.schedule(60000);
    } finally {
      this.writing = false;
      if (this.active) this.notify();
    }
  }
}
