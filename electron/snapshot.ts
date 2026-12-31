import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { readSnapshot, writeSnapshot } from "../packages/sync/snapshot";
import type { Codec } from "../packages/sync/engine";
function temp<T>(work: (path: string) => T) {
  const dir = mkdtempSync(join(tmpdir(), "tnote-snapshot-"));
  try {
    return work(join(dir, "snapshot.sqlite"));
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}
export const codec: Codec = {
  encode(json) {
    return temp((path) => {
      const db = new DatabaseSync(path);
      try {
        writeSnapshot(db, json);
      } finally {
        db.close();
      }
      return readFileSync(path);
    });
  },
  decode(bytes) {
    return temp((path) => {
      writeFileSync(path, bytes);
      const db = new DatabaseSync(path, { readOnly: true });
      try {
        return readSnapshot(db);
      } finally {
        db.close();
      }
    });
  },
};
