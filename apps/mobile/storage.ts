import {
  openDatabaseSync,
  deserializeDatabaseSync,
  type SQLiteDatabase,
} from "expo-sqlite";
import * as Secure from "expo-secure-store";
import { GoogleSignin } from "@react-native-google-signin/google-signin";
import { Platform, AppState, Alert } from "react-native";
import { create } from "zustand";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import * as Picker from "expo-document-picker";
import { Journal, type SQL } from "../../packages/core/journal";
import { digest } from "../../packages/core/hash";
import { type Cmd, type Data } from "@tnote/core";
import { ZodError } from "zod";
import {
  identity,
  AuthRequired,
  driveScope,
  profile,
  type Profile,
} from "../../packages/sync/auth";
import { Replica } from "../../packages/sync/replica";
import { Drive } from "../../packages/sync/drive";
import { Engine, Scheduler, type SyncStatus } from "../../packages/sync/engine";
import { writeSnapshot, readSnapshot } from "../../packages/sync/snapshot";

const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
export const enabled =
  !!webClientId && (Platform.OS !== "ios" || !!iosClientId);
if (enabled)
  GoogleSignin.configure({ webClientId, iosClientId, scopes: [driveScope] });
function sql(db: SQLiteDatabase): SQL {
  return {
    exec: (q) => db.execSync(q),
    close: () => db.closeSync(),
    prepare: (q) => ({
      all: (...args) => db.getAllSync<Record<string, unknown>>(q, ...args),
      get: (...args) =>
        db.getFirstSync<Record<string, unknown>>(q, ...args) ?? undefined,
      run: (...args) => db.runSync(q, ...args),
    }),
  };
}
export const useStore = create<{
  data?: Data;
  user?: Profile;
  status?: SyncStatus;
  error: string;
  account: string;
}>(() => ({ error: "", account: "" }));
let db: Journal, engine: Engine | undefined, scheduler: Scheduler | undefined;
const set = useStore.setState;
export const report = (e: unknown) =>
  Alert.alert(
    "Tnote",
    e instanceof ZodError
      ? e.issues
          .slice(0, 2)
          .map(
            (issue) =>
              `${String(issue.path.at(-1) ?? "Details")}: ${issue.message}`,
          )
          .join("\n")
      : e instanceof Error
        ? e.message.slice(0, 260)
        : "Please try again.",
  );
export function confirmAction(message: string, action: () => unknown) {
  Alert.alert("Please confirm", message, [
    { text: "Cancel", style: "cancel" },
    {
      text: "Continue",
      style: "destructive",
      onPress: () => {
        void Promise.resolve().then(action).catch(report);
      },
    },
  ]);
}
function confirmDriveAccount(email: string) {
  return new Promise<boolean>((resolve) => {
    Alert.alert(
      `Sync this journal with ${email}?`,
      "If Drive is empty, Tnote will copy your entries and screenshots to private app storage and enable automatic sync. Otherwise it will open the existing Google journal without combining records. Your original device journal stays separate.",
      [
        { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
        { text: "Connect and sync", onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
function refresh() {
  set({ data: db.data(), status: engine?.status() });
}
function open(user?: Profile, startSync = true) {
  if (engine?.running) throw Error("Wait for sync to finish before switching.");
  const next = new Journal(
    sql(
      openDatabaseSync(user ? `${digest(user.sub)}.sqlite` : "local.sqlite", {
        useNewConnection: true,
      }),
    ),
  );
  scheduler?.stop();
  db?.db.close();
  db = next;
  engine = undefined;
  scheduler = undefined;
  if (user) {
    let current = "";
    const access = async (force = false) => {
      try {
        if (!GoogleSignin.getCurrentUser()) await GoogleSignin.signInSilently();
        if (GoogleSignin.getCurrentUser()?.user.id !== user.sub)
          throw new AuthRequired();
        if (force && current && Platform.OS === "android")
          await GoogleSignin.clearCachedAccessToken(current);
        const token = (await GoogleSignin.getTokens()).accessToken;
        if (token !== current && (await identity(token)).sub !== user.sub)
          throw new AuthRequired();
        return (current = token);
      } catch (e) {
        if (e instanceof TypeError) throw e;
        throw new AuthRequired();
      }
    };
    engine = new Engine(
      new Replica(db, user.sub),
      new Drive(access),
      {
        encode(json) {
          const tmp = openDatabaseSync(":memory:", { useNewConnection: true });
          try {
            writeSnapshot(sql(tmp), json);
            return tmp.serializeSync();
          } finally {
            tmp.closeSync();
          }
        },
        decode(bytes) {
          const tmp = deserializeDatabaseSync(bytes);
          try {
            return readSnapshot(sql(tmp));
          } finally {
            tmp.closeSync();
          }
        },
      },
      refresh,
    );
    scheduler = new Scheduler(engine);
    if (startSync) scheduler.schedule(50);
  }
  set({
    user,
    account: "",
    error: "",
    data: db.data(),
    status: engine?.status(),
  });
}
export function init() {
  try {
    const data = Secure.getItem("tnote.subject");
    open(data ? profile.parse(JSON.parse(data)) : undefined);
  } catch (e) {
    set({ error: String(e) });
  }
  const sub = AppState.addEventListener("change", (state) => {
    if (state === "active") scheduler?.schedule(500);
  });
  return () => {
    sub.remove();
    scheduler?.stop();
  };
}
let switching = false;
async function switchProfile(work: () => Promise<void>) {
  if (switching || engine?.running)
    throw Error("Finish syncing or signing in first.");
  switching = true;
  const previous = scheduler;
  previous?.stop();
  try {
    await work();
  } finally {
    switching = false;
    if (previous === scheduler && engine) {
      scheduler = new Scheduler(engine);
      scheduler.schedule();
    }
  }
}
export async function login(copy = false) {
  try {
    await switchProfile(async () => {
      if (!enabled || engine?.running)
        throw Error("Sign-in unavailable or sync still active.");
      if (copy && useStore.getState().user)
        throw Error("Open the device journal first.");
      if (Platform.OS === "android") await GoogleSignin.hasPlayServices();
      if (GoogleSignin.getCurrentUser()) await GoogleSignin.signOut();
      const result = await GoogleSignin.signIn();
      if (result.type !== "success") return;
      const user = await identity((await GoogleSignin.getTokens()).accessToken);
      if (user.sub !== result.data.user.id) throw new AuthRequired();
      if (copy && !(await confirmDriveAccount(user.email))) {
        await GoogleSignin.signOut();
        return;
      }
      const backup = copy ? db.backup() : undefined;
      Secure.setItem("tnote.subject", JSON.stringify(user), {
        keychainAccessible: Secure.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      });
      open(user, !copy);
      if (backup) {
        try {
          await engine!.connectLocal(user.sub, backup);
        } finally {
          scheduler?.schedule(5000);
        }
      }
    });
  } catch (e) {
    report(e);
  }
}
export async function logout(disconnect = false) {
  await switchProfile(async () => {
    if (engine?.running) throw Error("Please finish syncing first.");
    const user = useStore.getState().user;
    if (disconnect && user) {
      if (!GoogleSignin.getCurrentUser()) await GoogleSignin.signInSilently();
      if (GoogleSignin.getCurrentUser()?.user.id !== user.sub)
        throw new AuthRequired();
      await GoogleSignin.revokeAccess();
    }
    await GoogleSignin.signOut();
    await Secure.deleteItemAsync("tnote.subject");
    open();
  });
}
export function save(c: Cmd, original?: { id: string }, table?: keyof Data) {
  try {
    if (switching) throw Error("Finish switching Google accounts first.");
    if (
      table &&
      original &&
      JSON.stringify(db.list(table).find((t) => t.id === original.id)) !==
        JSON.stringify(original)
    )
      throw Error(
        "This record changed while you were editing. Reopen it to review the latest version.",
      );
    db.mutate(c);
    refresh();
    scheduler?.schedule();
    return true;
  } catch (e) {
    report(e);
    return false;
  }
}
export function settings(id: string, value: string) {
  save({ op: "prefs", rows: [{ id, value }] });
}
export function selectAccount(account: string) {
  set({ account });
}
export async function sync(
  action: "sync" | "backup" | "restore" | "deleteBackup" = "sync",
  key = "",
) {
  try {
    if (switching) throw Error("Finish switching accounts first.");
    await engine?.sync(action, key);
  } catch (e) {
    report(e);
  }
}
export function config(key: "automatic" | "retention", value: string) {
  engine?.replica.set(key, value);
  scheduler?.schedule();
  refresh();
}
export function resolve(id: string, heads: string[]) {
  engine?.replica.resolve(id, heads);
  refresh();
  scheduler?.schedule();
}
export function fork(id: string) {
  engine?.replica.chooseFork(id);
  refresh();
  scheduler?.schedule();
}
export function chooseFill(id: string, heads: string[]) {
  engine?.replica.chooseFill(id, heads);
  refresh();
  scheduler?.schedule();
}
export async function exportLocal() {
  try {
    const journal = db;
    if (!(await Sharing.isAvailableAsync()))
      throw Error("The system share menu is unavailable.");
    if (journal !== db || switching) throw Error("Workspace changed.");
    const file = new File(
      Paths.cache,
      `Tnote-${new Date().toISOString().replaceAll(":", "-")}.tnote`,
    );
    file.write(db.backup());
    await Sharing.shareAsync(file.uri, {
      dialogTitle: "Save Tnote backup to Google Drive",
      mimeType: "application/octet-stream",
      UTI: "public.data",
    });
  } catch (e) {
    report(e);
  }
}
export async function restoreLocal() {
  if (engine || switching)
    throw Error("Switch to the device journal before restoring a local file.");
  const journal = db;
  const pick = await Picker.getDocumentAsync({ copyToCacheDirectory: true });
  if (pick.canceled) return;
  const file = new File(pick.assets[0].uri);
  if (!pick.assets[0].name.toLowerCase().endsWith(".tnote"))
    throw Error("Choose a Tnote backup (.tnote).");
  if (file.size > 400_000_000) throw Error("Backup exceeds 400 MB.");
  const body = await file.text();
  if (db !== journal || switching) throw Error("Workspace changed.");
  const previous = new File(
    Paths.document,
    "recovery-" + Date.now() + ".tnote",
  );
  previous.write(db.backup());
  db.restore(body);
  refresh();
  Alert.alert("Restored", "A recovery copy was saved in Documents.");
}
export async function copyLocal(subject: string) {
  await switchProfile(async () => {
    if (!engine || engine.replica.owner !== subject)
      throw Error("Confirm the selected Google account again.");
    const local = new Journal(
      sql(openDatabaseSync("local.sqlite", { useNewConnection: true })),
    );
    try {
      await engine.connectLocal(subject, local.backup());
    } finally {
      local.db.close();
    }
  });
}
