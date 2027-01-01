import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FolderBackups } from "../electron/folder";
import { Store } from "../electron/store";
import { blankAccount } from "../packages/core/model";

test("folder backups verify, retain seven versions, and resume after the destination goes offline", async () => {
  const dir = mkdtempSync(join(tmpdir(), "tnote-folder-"));
  const settings = join(dir, "folder.json");
  const parent = join(dir, "drive");
  mkdirSync(parent);
  const source = new Store(":memory:"),
    restored = new Store(":memory:");
  const account = { ...blankAccount(), name: "Local" };
  source.mutate({ op: "account", row: account });
  const snapshot = () => source.backup();
  let folder = new FolderBackups(settings, snapshot, () => {});
  try {
    await folder.choose(parent);
    const path = folder.status().path;
    const files = () =>
      readdirSync(path).filter((name) => name.endsWith(".tnote"));
    assert.equal(files().length, 1);
    await folder.write(false);
    assert.equal(files().length, 1);
    const foreign = join(path, "unrelated.tnote");
    writeFileSync(foreign, "keep");
    for (let i = 1; i <= 8; i++) {
      source.mutate({ op: "account", row: { ...account, name: `Local ${i}` } });
      await folder.write(false);
    }
    assert.equal(files().length, 8);
    assert.equal(readFileSync(foreign, "utf8"), "keep");
    const moved = join(dir, "offline");
    renameSync(parent, moved);
    await folder.write(false);
    assert.equal(folder.status().pending, true);
    assert.match(folder.status().error, /Backup pending/);
    folder.pause();
    folder = new FolderBackups(settings, snapshot, () => {});
    renameSync(moved, parent);
    source.mutate({
      op: "account",
      row: { ...account, name: "While offline" },
    });
    await folder.write(false);
    const {
      files: [latest],
    } = JSON.parse(readFileSync(settings, "utf8"));
    restored.restore(readFileSync(join(path, latest), "utf8"));
    assert.deepEqual(restored.data(), source.data());
    assert.equal(folder.status().error, "");
    await folder.disable();
    assert.equal(folder.status().path, "");
    assert.equal(files().length, 8);
  } finally {
    folder.pause();
    source.db.close();
    restored.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
