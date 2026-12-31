import type { SQL } from "../core/journal";
export function writeSnapshot(db: SQL, payload: string) {
  db.exec(
    "PRAGMA user_version=2; CREATE TABLE snapshot(payload TEXT NOT NULL) STRICT",
  );
  db.prepare("INSERT INTO snapshot VALUES(?)").run(payload);
  verify(db);
}
function verify(db: SQL) {
  db.exec("PRAGMA trusted_schema=OFF");
  if (
    db.prepare("PRAGMA integrity_check").get()?.integrity_check !== "ok" ||
    Number(db.prepare("PRAGMA user_version").get()?.user_version) !== 2
  )
    throw Error("Invalid SQLite backup.");
}
export function readSnapshot(db: SQL) {
  db.exec("PRAGMA query_only=ON");
  verify(db);
  const rows = db.prepare("SELECT payload FROM snapshot LIMIT 2").all();
  if (rows.length !== 1 || typeof rows[0].payload !== "string")
    throw Error("Missing backup data.");
  return rows[0].payload;
}
