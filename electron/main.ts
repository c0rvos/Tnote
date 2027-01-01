import { app, BrowserWindow, dialog, ipcMain } from "electron";
import { join } from "node:path";
import { readFileSync, writeFileSync, statSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { Store } from "./store";
import { command, id, type Result } from "../src/model";
import { GoogleAccounts } from "./google";
import { FolderBackups } from "./folder";
import { digest } from "../packages/core/hash";
import { Engine, Scheduler } from "../packages/sync/engine";
import { Replica } from "../packages/sync/replica";
import { Drive } from "../packages/sync/drive";
import { codec } from "./snapshot";
import { ZodError } from "zod";

if (!app.isPackaged && process.env.TNOTE_TEST)
  app.setPath("userData", process.env.TNOTE_TEST);
const root = app.getPath("userData"),
  page = join(__dirname, "index.html");
let store: Store,
  auth: GoogleAccounts,
  folder: FolderBackups | undefined,
  scheduler: Scheduler | undefined,
  engine: Engine | undefined,
  profile = "",
  path = "",
  epoch = id(),
  win: BrowserWindow,
  busy = false;
function open() {
  const account = auth.current;
  const name = account ? digest(account.sub) : "";
  const filename = join(root, name ? `${name}.sqlite` : "journal.sqlite");
  const next = new Store(filename);
  const sync = account
    ? new Engine(
        new Replica(next, account.sub),
        new Drive(auth.access(account)),
        codec,
        (changed) => {
          if (changed) epoch = id();
          if (!win.isDestroyed()) win.webContents.send("refresh");
        },
      )
    : undefined;
  scheduler?.stop();
  if (account) folder?.pause();
  store?.db.close();
  store = next;
  if (!account) {
    folder ??= new FolderBackups(
      join(root, "drive-folder.json"),
      () => store.backup(),
      () => {
        if (!win.isDestroyed()) win.webContents.send("refresh");
      },
    );
    folder.resume();
  }
  path = filename;
  profile = account?.sub || "";
  epoch = id();
  engine = sync;
  scheduler = sync ? new Scheduler(sync) : undefined;
  scheduler?.schedule(200);
}
async function connectLocal(subject: string) {
  if (!engine || profile !== subject)
    throw Error("Confirm the selected Google account again.");
  const local = new Store(join(root, "journal.sqlite"));
  scheduler?.stop();
  try {
    await engine.connectLocal(subject, local.backup());
    return "Device journal copied. Automatic Google Drive sync is on.";
  } catch (e) {
    return (
      (e instanceof Error ? e.message : "Connection failed.") +
      " Check Drive status in Settings."
    );
  } finally {
    local.db.close();
    scheduler = new Scheduler(engine);
    scheduler.schedule(5000);
  }
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    win?.restore();
    win?.focus();
  });
  app
    .whenReady()
    .then(async () => {
      win = new BrowserWindow({
        width: 1470,
        height: 950,
        minWidth: 1000,
        minHeight: 690,
        autoHideMenuBar: true,
        backgroundColor: "#000000",
        webPreferences: {
          sandbox: true,
          nodeIntegration: false,
          contextIsolation: true,
          preload: join(__dirname, "preload.cjs"),
        },
      });
      win.setMenu(null);
      win.on("focus", () => scheduler?.schedule(1500));
      win.on("restore", () => scheduler?.schedule(500));
      win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      win.webContents.on("will-navigate", (e) => e.preventDefault());
      win.webContents.session.setPermissionRequestHandler((_, __, cb) =>
        cb(false),
      );
      await win.loadFile(page);
    })
    .catch((e) => dialog.showErrorBox("Tnote", String(e)));
  app.on("window-all-closed", () => app.quit());
}
ipcMain.handle("journal", async (event, input, expected): Promise<Result> => {
  if (
    event.senderFrame !== win.webContents.mainFrame ||
    event.senderFrame?.url !== pathToFileURL(page).href
  )
    return { ok: false, code: "DENIED", error: "Unauthorized sender" };
  if (busy)
    return {
      ok: false,
      code: "BUSY",
      error: "Finish the current operation first",
    };
  busy = true;
  try {
    const c = command.parse(input);
    let message: string | undefined;
    if (c.op !== "load" && epoch !== expected)
      throw Error(
        "The journal changed. Reopen the record to review the latest data.",
      );
    if (c.op === "load") {
      if (!auth) auth = new GoogleAccounts(join(root, "accounts.bin"));
      if (!store) open();
    } else if (c.op === "folderBackup") {
      if (!folder || profile)
        throw Error("Open the device journal to manage folder backups.");
      if (c.action === "choose") {
        const pick = await dialog.showOpenDialog(win, {
          title: "Choose a private folder in Google Drive for desktop",
          buttonLabel: "Use for automatic backups",
          properties: ["openDirectory", "createDirectory"],
        });
        if (pick.canceled || !pick.filePaths[0]) return { ok: true };
        await folder.choose(pick.filePaths[0]);
      } else if (c.action === "stop") await folder.disable();
      else await folder.write();
      const status = folder.status();
      message =
        status.error ||
        (status.path
          ? "Backup written to the selected folder. Check Drive for upload status."
          : "Folder backups stopped. Existing files were kept.");
    } else if (c.op === "cloud") {
      if (engine?.running) throw Error("Please finish syncing first.");
      const { action, value = "" } = c;
      if (
        [
          "login",
          "connectLocal",
          "select",
          "local",
          "logout",
          "disconnect",
        ].includes(action)
      ) {
        if (action === "connectLocal" && profile)
          throw Error("Open the device journal first.");
        if (folder?.writing)
          throw Error("Wait for the folder backup to finish.");
        scheduler?.stop();
        try {
          if (action === "connectLocal") {
            const approved = await auth.login(
              async (email) =>
                (
                  await dialog.showMessageBox(win, {
                    type: "question",
                    buttons: ["Cancel", "Connect and sync"],
                    defaultId: 0,
                    cancelId: 0,
                    message: `Sync this device journal with ${email}?`,
                    detail:
                      "If Drive is empty, Tnote will copy your entries and screenshots into private app storage and enable automatic sync. Otherwise it will open the existing Google journal without combining records. The original device journal stays separate.",
                  })
                ).response === 1,
            );
            if (!approved) return { ok: true };
          } else if (action === "login") await auth.login();
          else if (action === "select" || action === "local")
            auth.select(action === "local" ? "" : value);
          else await auth.disconnect(action === "disconnect");
          open();
          if (action === "connectLocal") message = await connectLocal(profile);
        } catch (e) {
          open();
          win.webContents.send("refresh");
          throw e;
        }
      } else {
        if (!engine) throw Error("Sign in to use Drive.");
        const r = engine.replica;
        if (
          action === "sync" ||
          action === "restore" ||
          action === "backup" ||
          action === "deleteBackup"
        ) {
          await engine.sync(action, value);
        } else {
          if (action === "resolve") r.resolve(value, c.heads || []);
          if (action === "fork") r.chooseFork(value);
          if (action === "fill") r.chooseFill(value, c.heads || []);
          if (action === "automatic")
            r.set("automatic", value === "off" ? "off" : "on");
          if (action === "retention" && ["3", "7", "14", "30"].includes(value))
            r.set("retention", value);
          if (action === "copy") {
            message = await connectLocal(value);
          }
          scheduler?.schedule();
        }
      }
    } else if (c.op === "save" || c.op === "backup" || c.op === "pdf") {
      const ext = c.op === "save" ? c.format : c.op === "pdf" ? "pdf" : "tnote";
      const { filePath } = await dialog.showSaveDialog(win, {
        defaultPath: `Tnote-${new Date().toISOString().slice(0, 10)}.${ext}`,
        filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
      });
      if (!filePath) return { ok: true };
      if (!filePath.toLowerCase().endsWith("." + ext))
        throw Error("Invalid file extension");
      const data =
        c.op === "save"
          ? ["xlsx", "png"].includes(ext)
            ? Buffer.from(c.data, "base64")
            : c.data
          : c.op === "pdf"
            ? await win.webContents.printToPDF({
                printBackground: true,
                preferCSSPageSize: true,
              })
            : store.backup();
      writeFileSync(filePath, data);
      return { ok: true, message: `Saved ${filePath}` };
    } else if (c.op === "restore") {
      if (engine)
        throw Error("Switch to your device journal to restore a local file.");
      const { filePaths } = await dialog.showOpenDialog(win, {
        properties: ["openFile"],
        filters: [{ name: "Tnote backup", extensions: ["tnote"] }],
      });
      if (!filePaths.length) return { ok: true };
      if (statSync(filePaths[0]).size > 400_000_000)
        throw Error("Backup exceeds 400 MB");
      const raw = readFileSync(filePaths[0], "utf8");
      const recovery = join(root, `recovery-${Date.now()}.tnote`);
      writeFileSync(recovery, store.backup(), { flag: "wx" });
      store.restore(raw);
      folder?.schedule();
      message = `Restored. Previous workspace saved to ${recovery}`;
    } else {
      message = store.mutate(c);
      folder?.schedule();
      scheduler?.schedule();
    }
    if (c.op !== "load") epoch = id();
    return {
      ok: true,
      snapshot: {
        data: store.data(),
        profile,
        path,
        epoch,
        cloud: {
          available: auth.available,
          folder: profile ? undefined : folder?.status(),
          accounts: auth.state.accounts.map(({ sub, email }) => ({
            sub,
            email,
          })),
          status: engine?.status(),
        },
      },
      message,
    };
  } catch (e) {
    return {
      ok: false,
      code: e instanceof ZodError ? "VALIDATION" : "JOURNAL",
      error:
        e instanceof ZodError
          ? e.issues
              .slice(0, 3)
              .map((x) => x.path.join(".") + ": " + x.message)
              .join("; ")
          : String(e),
    };
  } finally {
    busy = false;
  }
});
