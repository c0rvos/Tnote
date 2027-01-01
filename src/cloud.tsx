import { Cloud, CloudOff } from "lucide-react";
import { useJournal, run, Card, go, Field } from "./ui";
import type { Cmd } from "./model";
export const cloudAction = (
  action: Extract<Cmd, { op: "cloud" }>["action"],
  value?: string,
  heads?: string[],
) => run({ op: "cloud", action, value, heads });
export function Indicator() {
  const { cloud } = useJournal(),
    s = cloud.status;
  return (
    <button
      className="icon"
      title={
        s?.activity ||
        cloud.folder?.error ||
        (cloud.folder?.path
          ? "Folder backups enabled"
          : "Google Drive settings")
      }
      aria-label="Cloud settings"
      onClick={() => go("Settings")}
    >
      {s || cloud.folder?.path ? <Cloud /> : <CloudOff />}
      {!s && cloud.folder?.error && (
        <small className="warn">Check backup</small>
      )}
      {s && s.activity !== "Synchronized" && <small>{s.activity}</small>}
    </button>
  );
}
export function CloudSettings() {
  const { cloud, profile } = useJournal(),
    s = cloud.status,
    current = cloud.accounts.find((a) => a.sub === profile);
  const version = (o: NonNullable<typeof s>["history"][number]) => (
    <details key={o.id}>
      <summary>
        {o.entity.split(":")[0]} · {new Date(o.at).toLocaleString()} ·{" "}
        {o.device}
      </summary>
      <pre>{o.value}</pre>
      <button
        onClick={() =>
          confirm("Use this revision on all devices?") &&
          cloudAction("resolve", o.id, o.heads)
        }
      >
        Keep this version
      </button>
    </details>
  );
  return (
    <>
      <Card title="Google Drive · Private sync">
        <div className="stack">
          <p>
            {current
              ? `${current.email} · Personal Google Drive`
              : "Keep working offline. When connected, Tnote syncs your local changes with private Google Drive app storage."}
          </p>
          <div className="row wrap">
            {cloud.available ? (
              <>
                {!profile && (
                  <button
                    className="primary"
                    onClick={() => cloudAction("connectLocal")}
                  >
                    Sync this journal with Google Drive
                  </button>
                )}
                <button onClick={() => cloudAction("login")}>
                  {current ? "Switch Google account" : "Open a Google journal"}
                </button>
              </>
            ) : (
              <small>
                Private sync needs Tnote’s Google OAuth registration. Folder
                backups work without Google Sign-In in Tnote.
              </small>
            )}
            {cloud.accounts
              .filter((a) => a.sub !== profile)
              .map((a) => (
                <button
                  key={a.sub}
                  onClick={() => cloudAction("select", a.sub)}
                >
                  Switch to {a.email}
                </button>
              ))}
            {current && (
              <>
                <button onClick={() => cloudAction("local")}>
                  Device journal
                </button>
                <button
                  onClick={() =>
                    confirm("Sign out? Unsent changes stay on this device.") &&
                    cloudAction("logout")
                  }
                >
                  Sign out
                </button>
              </>
            )}
          </div>
          {s && (
            <>
              <div className="between">
                <strong>
                  {s.activity} · {s.pending} pending
                </strong>
                <small>
                  {s.last
                    ? `Last sync: ${new Date(s.last).toLocaleString()}`
                    : "No successful sync yet"}
                </small>
              </div>
              <div className="row wrap">
                <label className="row">
                  <input
                    type="checkbox"
                    checked={s.automatic}
                    onChange={() =>
                      cloudAction("automatic", s.automatic ? "off" : "on")
                    }
                  />
                  Automatic sync
                </label>
                <button
                  disabled={s.activity === "Synchronizing"}
                  onClick={() => cloudAction("sync")}
                >
                  Sync now
                </button>
                <button onClick={() => cloudAction("backup")}>
                  Back up now
                </button>
                {s.last && !s.history.length && current && (
                  <button
                    onClick={() =>
                      confirm(
                        `Copy the original device journal into ${current.email} and enable automatic sync?`,
                      ) && cloudAction("copy", current.sub)
                    }
                  >
                    Copy device journal and sync
                  </button>
                )}
              </div>
              {s.conflicts.map((g) => (
                <div key={g[0].id}>
                  <h3>Conflicting revisions · choose one</h3>
                  {g.map(version)}
                </div>
              ))}
              {s.duplicates.map((g) => (
                <div key={g[0].id}>
                  <h3>Duplicate broker fill</h3>
                  <p>
                    Only the first entry counts toward totals until you choose
                    one.
                  </p>
                  {g.map((o) => (
                    <details key={o.id}>
                      <summary>
                        {o.device} · {new Date(o.at).toLocaleString()}
                      </summary>
                      <pre>{o.value}</pre>
                      <button
                        onClick={() =>
                          confirm(
                            "Keep this fill and remove the other copies?",
                          ) &&
                          cloudAction(
                            "fill",
                            o.id,
                            g.map((x) => x.id),
                          )
                        }
                      >
                        Keep this fill
                      </button>
                    </details>
                  ))}
                </div>
              ))}
              {s.forks.map((g) => (
                <div key={g[0].id}>
                  <h3>Concurrent strategy versions</h3>
                  <p>
                    Publish a preferred version. Both original versions and
                    their trades will stay available.
                  </p>
                  {g.map((v) => (
                    <details key={v.id}>
                      <summary>
                        {v.name} v{v.n} · {v.id.slice(0, 8)}
                      </summary>
                      <pre>{JSON.stringify(v, null, 2)}</pre>
                      <button
                        onClick={() =>
                          confirm("Publish these rules as the next version?") &&
                          cloudAction("fork", v.id)
                        }
                      >
                        Use these rules
                      </button>
                    </details>
                  ))}
                </div>
              ))}
              <details>
                <summary>Backup & recovery</summary>
                <p>
                  Drive usage:{" "}
                  {s.quota
                    ? `${(Number(s.quota.usage) / 1e9).toFixed(2)} GB${s.quota.limit ? " of " + (Number(s.quota.limit) / 1e9).toFixed(1) + " GB" : ""}`
                    : "Unavailable"}
                </p>
                <Field
                  title="Backups to keep"
                  value={String(s.retention)}
                  options={["3", "7", "14", "30"]}
                  onChange={(v) => cloudAction("retention", v)}
                />
                {s.backups.map((f) => (
                  <div className="row" key={f.id}>
                    <button
                      onClick={() =>
                        confirm(
                          "Restore this version across devices? A recovery snapshot will be made first.",
                        ) && cloudAction("restore", f.id)
                      }
                    >
                      Restore {new Date(f.createdTime).toLocaleString()}
                    </button>
                    <button
                      onClick={() =>
                        confirm(
                          "Permanently delete this Drive backup? Journal history stays intact.",
                        ) && cloudAction("deleteBackup", f.id)
                      }
                    >
                      Delete backup
                    </button>
                  </div>
                ))}
              </details>
              <details>
                <summary>Recent history & recovery</summary>
                {s.history.map(version)}
              </details>
              <details>
                <summary>Devices & sync activity</summary>
                <p>
                  Current device: {s.device} · Devices seen:{" "}
                  {s.devices.join(", ")} · {s.requests} API calls this session
                </p>
                {s.logs.map((x, i) => (
                  <p key={i}>{x}</p>
                ))}
                <button
                  onClick={() =>
                    confirm(
                      "Revoke access for this Google account? Other devices may need to sign in again.",
                    ) && cloudAction("disconnect")
                  }
                >
                  Disconnect Google account
                </button>
              </details>
            </>
          )}
        </div>
      </Card>
      {cloud.folder && (
        <Card title="Google Drive · Folder backups">
          <p>
            Choose a private folder in Google Drive for desktop. Tnote saves up
            to seven visible, unencrypted .tnote backups of this device journal.
            Anyone with access to that folder can read your records and
            screenshots.
          </p>
          <p>
            Drive for desktop handles uploads. Check its status to confirm they
            finished. To use a backup on another device, restore the file there.
          </p>
          {cloud.folder.path && (
            <>
              <strong style={{ overflowWrap: "anywhere" }}>
                {cloud.folder.path}
              </strong>
              <p>
                {cloud.folder.writing
                  ? "Writing backup…"
                  : cloud.folder.pending
                    ? "Backup pending"
                    : "Automatic folder backups on"}
                {cloud.folder.last
                  ? ` · Last written ${new Date(cloud.folder.last).toLocaleString()}`
                  : ""}
              </p>
            </>
          )}
          {cloud.folder.error && <p role="alert">{cloud.folder.error}</p>}
          <div className="row wrap">
            <button
              className="primary"
              disabled={cloud.folder.writing}
              onClick={() => run({ op: "folderBackup", action: "choose" })}
            >
              {cloud.folder.path
                ? "Change backup folder"
                : "Choose Google Drive folder"}
            </button>
            {cloud.folder.path && (
              <>
                <button
                  disabled={cloud.folder.writing}
                  onClick={() => run({ op: "folderBackup", action: "write" })}
                >
                  Back up to folder now
                </button>
                <button
                  disabled={cloud.folder.writing}
                  onClick={() =>
                    confirm(
                      "Stop automatic backups? Existing files will stay in the folder.",
                    ) && run({ op: "folderBackup", action: "stop" })
                  }
                >
                  Stop folder backups
                </button>
              </>
            )}
          </div>
        </Card>
      )}
    </>
  );
}
