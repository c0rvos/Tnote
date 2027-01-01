import { z } from "zod";
import { DateTime, IANAZone } from "luxon";
import { Decimal as D } from "decimal.js";
D.set({ precision: 48 });
export { D };
const key = z.string().regex(/^[\w-]{1,100}$/),
  text = z.string().max(20000),
  name = z.string().trim().min(1).max(180);
const dec = z
  .string()
  .regex(/^-?\d{1,16}(\.\d{1,12})?$/, "Enter a decimal number");
const num = dec.or(z.literal("")),
  limit = dec
    .refine((v) => +v > 0, "Enter a positive amount")
    .or(z.literal(""));
const utc = z.iso.datetime(),
  zone = name.refine(
    (v) => IANAZone.isValidZone(v),
    "Use an IANA timezone such as America/New_York",
  );
export const account = z.object({
  id: key,
  name,
  kind: z.enum(["Live", "Demo", "Prop", "Backtest"]),
  currency: z.string().regex(/^[A-Z]{3}$/),
  broker: text,
  initial: dec,
  zone,
  start: z.iso.date(),
  daily: limit,
  drawdown: limit,
  perTrade: limit,
  openRisk: limit,
  goal: limit,
  mode: z.enum(["Static", "Trailing"]),
  archived: z.boolean(),
});
export const version = z.object({
  id: key,
  parent: key,
  n: z.int().positive(),
  name,
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  description: text,
  scope: text,
  plan: text,
  notes: text,
  changes: text,
  status: z.enum(["Active", "Draft", "Archived"]),
  rules: z
    .array(
      z.object({
        label: name,
        stage: name,
        required: z.boolean(),
        group: z.enum(["AND", "OR"]),
      }),
    )
    .max(100),
  at: utc,
});
const picture = z
  .string()
  .max(7000000)
  .regex(/^data:image\/(png|jpeg|webp);base64,[\w+/=]+$/);
export const trade = z
  .object({
    id: key,
    account: key,
    symbol: name,
    side: z.enum(["Long", "Short"]),
    opened: utc,
    closed: utc.or(z.literal("")),
    qty: dec.refine((v) => +v > 0, "Quantity must be positive"),
    entry: num,
    exit: num,
    sl: num,
    tp: num,
    basis: z.enum(["Gross", "Net"]),
    amount: num,
    commission: num,
    swap: num,
    fee: num,
    risk: limit,
    actual: num,
    version: key.nullable(),
    session: text,
    frame: text,
    tags: text,
    rating: text,
    plan: text,
    notes: text,
    emotion: text,
    mistakes: text,
    review: text,
    correction: text,
    checks: z.array(z.enum(["Met", "Failed", "Unknown", "N/A"])),
    images: z.array(picture).max(6),
    external: text,
    position: text,
    batch: key.nullable(),
    archived: z.boolean(),
  })
  .superRefine((t, c) => {
    if (t.closed && Date.parse(t.closed) < Date.parse(t.opened))
      c.addIssue({ code: "custom", message: "Close must follow entry" });
    if (t.closed && !t.amount)
      c.addIssue({ code: "custom", message: "Realized P&L is required" });
    if (!t.closed && t.amount)
      c.addIssue({
        code: "custom",
        message: "Remove realized P&L on an open position",
      });
  });
const cash = z
  .object({
    id: key,
    account: key,
    at: utc,
    kind: z.enum(["Deposit", "Withdrawal", "Adjustment"]),
    amount: dec,
    notes: text,
  })
  .refine(
    (c) => c.kind === "Adjustment" || +c.amount > 0,
    "Use a positive deposit or withdrawal",
  );
const note = z.object({
  id: key,
  notes: text,
  goal: text,
  images: z.array(picture).max(6),
});
export const candle = z
  .object({ at: utc, o: dec, h: dec, l: dec, c: dec, v: num })
  .refine(
    (b) => +b.h >= Math.max(+b.c, +b.o, +b.l) && +b.l <= Math.min(+b.c, +b.o),
    "Invalid candle range",
  );
const feed = z
  .object({
    id: key,
    name,
    symbol: name,
    frame: name,
    zone,
    bars: z.array(candle).min(1).max(200000),
  })
  .refine(
    (f) =>
      f.bars.every(
        (b, i) => !i || Date.parse(b.at) > Date.parse(f.bars[i - 1].at),
      ),
    "Candles must be unique and chronological",
  );
export const observation = z.object({
  eventId: key,
  source: name,
  strategyId: key,
  versionId: key,
  symbol: name,
  timeframe: name,
  timestampUtc: utc,
  eventType: name,
  zoneId: text.optional(),
  zoneLow: num.optional(),
  zoneHigh: num.optional(),
  externalTradeId: text.optional(),
  conditionResults: z.array(
    z.object({ label: name, status: z.enum(["Met", "Failed", "Unknown"]) }),
  ),
});
const batch = z.object({
  id: key,
  account: key,
  name,
  hash: name,
  at: utc,
  count: z.int(),
  errors: z.array(text),
  rolled: z.boolean(),
  changed: z.boolean(),
});
const pref = z
  .object({ id: key, value: text })
  .superRefine(({ id, value }, ctx) => {
    if (id === "zone" && !IANAZone.isValidZone(value))
      ctx.addIssue({ code: "custom", message: "Invalid reporting timezone" });
  });
export const schema = {
  accounts: account,
  versions: version,
  batches: batch,
  trades: trade,
  cash,
  notes: note,
  feeds: feed,
  events: observation.extend({ id: key }),
  prefs: pref,
};
export type Data = {
  [K in keyof typeof schema]: z.infer<(typeof schema)[K]>[];
};
export type Account = Data["accounts"][number];
export type Trade = Data["trades"][number];
export type Version = Data["versions"][number];
export type Note = Data["notes"][number];
export type Feed = Data["feeds"][number];
export type Bar = Feed["bars"][number];
export const command = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("cloud"),
    action: z.enum([
      "login",
      "connectLocal",
      "select",
      "local",
      "logout",
      "disconnect",
      "sync",
      "backup",
      "restore",
      "resolve",
      "automatic",
      "retention",
      "copy",
      "fork",
      "fill",
      "deleteBackup",
    ]),
    value: z.string().max(200).optional(),
    heads: z.array(z.uuid()).max(100).optional(),
  }),
  z.object({
    op: z.literal("folderBackup"),
    action: z.enum(["choose", "write", "stop"]),
  }),
  z.object({ op: z.literal("load") }),
  z.object({ op: z.literal("account"), row: account }),
  z.object({ op: z.literal("version"), row: version }),
  z.object({
    op: z.literal("trades"),
    rows: z.array(trade).min(1).max(25000),
    batch: batch.optional(),
  }),
  z.object({ op: z.literal("remove"), id: key }),
  z.object({ op: z.literal("cash"), row: cash }),
  z.object({ op: z.literal("note"), row: note }),
  z.object({ op: z.literal("feed"), row: feed }),
  z.object({
    op: z.literal("events"),
    rows: z.array(observation).min(1).max(25000),
  }),
  z.object({ op: z.literal("prefs"), rows: z.array(pref) }),
  z.object({ op: z.literal("rollback"), id: key }),
  z.object({ op: z.enum(["backup", "restore", "pdf"]) }),
  z.object({
    op: z.literal("save"),
    format: z.enum(["csv", "xlsx", "json", "png"]),
    data: z.string().max(100000000),
  }),
]);
export type Cmd = z.infer<typeof command>;
export type Snapshot = {
  data: Data;
  profile: string;
  path: string;
  epoch: string;
  cloud: {
    available: boolean;
    folder?: {
      path: string;
      last: string;
      pending: boolean;
      writing: boolean;
      error: string;
    };
    accounts: { sub: string; email: string }[];
    status?: import("../sync/engine").SyncStatus;
  };
};
export type Result =
  | { ok: true; snapshot?: Snapshot; message?: string }
  | { ok: false; error: string; code: string };
declare global {
  interface Window {
    tnote: {
      run: (c: Cmd, epoch?: string) => Promise<Result>;
      onRefresh: (fn: () => void) => () => void;
    };
  }
}
let uuid = () => globalThis.crypto.randomUUID() as string;
export function useUuid(fn: () => string) {
  uuid = fn;
}
export const id = () => uuid();
export const now = () => new Date().toISOString();
export const local = (iso: string, tz: string) =>
  DateTime.fromISO(iso, { zone: tz });
export function timestamp(value: string, tz: string) {
  const s = value
    .trim()
    .replace(/^(\d{4})[./](\d\d)[./](\d\d)/, "$1-$2-$3")
    .replace(" ", "T");
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(s))
    throw Error("Date and time required (YYYY-MM-DD HH:mm)");
  const d = DateTime.fromISO(s, { zone: tz, setZone: true });
  if (
    !d.isValid ||
    (!/(Z|[+-]\d\d:?\d\d)$/.test(s) &&
      (d.getPossibleOffsets().length > 1 ||
        !d.toISO()!.startsWith(s.slice(0, 16))))
  )
    throw Error(
      `Invalid or ambiguous time: ${value}. Supply an ISO time with UTC offset.`,
    );
  return d.toUTC().toISO()!;
}
export const blankTrade = (account: string): Trade => ({
  account,
  id: id(),
  symbol: "",
  side: "Long",
  opened: now(),
  closed: now(),
  qty: "1",
  entry: "",
  exit: "",
  sl: "",
  tp: "",
  basis: "Gross",
  amount: "",
  commission: "",
  swap: "",
  fee: "",
  risk: "",
  actual: "",
  version: null,
  session: "",
  frame: "",
  tags: "",
  rating: "",
  plan: "",
  notes: "",
  emotion: "",
  mistakes: "",
  review: "",
  correction: "",
  checks: [],
  images: [],
  external: "",
  position: "",
  batch: null,
  archived: false,
});
export const blankAccount = (): Account => ({
  id: id(),
  name: "",
  kind: "Live",
  broker: "",
  currency: "USD",
  initial: "0",
  zone: DateTime.local().zoneName!,
  start: DateTime.local().toISODate()!,
  archived: false,
  mode: "Trailing",
  daily: "",
  drawdown: "",
  perTrade: "",
  openRisk: "",
  goal: "",
});
export const blankVersion = (): Version => ({
  id: id(),
  parent: id(),
  n: 1,
  at: now(),
  name: "",
  description: "",
  scope: "",
  notes: "",
  changes: "",
  plan: "",
  rules: [],
  color: "#9975ff",
  status: "Active",
});
export const net = (t: Trade) =>
  t.basis === "Net"
    ? new D(t.amount || 0)
    : [t.commission, t.swap, t.fee].reduce(
        (v, x) => v.plus(x || 0),
        new D(t.amount || 0),
      );
export const realizedR = (t: Trade) =>
  t.risk && t.closed ? net(t).div(t.risk) : null;
export const flow = (c: Data["cash"][number]) =>
  new D(c.amount).mul(c.kind === "Withdrawal" ? -1 : 1);
export const ordered = (rows: Trade[]) =>
  rows
    .filter((t) => t.closed && !t.archived)
    .sort(
      (a, b) =>
        Date.parse(a.closed) - Date.parse(b.closed) ||
        Date.parse(a.opened) - Date.parse(b.opened) ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
export function metrics(rows: Trade[], tz: string, versions: Version[] = []) {
  const trades = ordered(rows),
    count = trades.length,
    days = new Map<string, D>();
  let total = new D(0),
    positive = new D(0),
    negative = new D(0),
    peak = new D(0),
    dd = new D(0),
    r = new D(0);
  let wins = 0,
    losses = 0,
    eligible = 0,
    minutes = 0,
    met = 0,
    failed = 0,
    unknown = 0,
    costs = 0,
    ws = 0,
    ls = 0,
    maxWin = 0,
    maxLoss = 0;
  const series = trades.map((t) => {
    const p = net(t),
      multiple = realizedR(t),
      date = local(t.closed, tz).toISODate()!;
    days.set(date, (days.get(date) || new D(0)).plus(p));
    if (p.gt(0)) {
      wins++;
      positive = positive.plus(p);
    } else if (p.lt(0)) {
      losses++;
      negative = negative.minus(p);
    }
    ws = p.gt(0) ? ws + 1 : 0;
    ls = p.lt(0) ? ls + 1 : 0;
    maxWin = Math.max(ws, maxWin);
    maxLoss = Math.max(ls, maxLoss);
    if (multiple) {
      eligible++;
      r = r.plus(multiple);
    }
    if (t.basis === "Net" || [t.commission, t.swap, t.fee].every(Boolean))
      costs++;
    versions
      .find((v) => v.id === t.version)
      ?.rules.forEach((rule, i) => {
        if (!rule.required) return;
        const check = t.checks[i];
        if (check === "Met") met++;
        else if (check === "Failed") failed++;
        else if (check !== "N/A") unknown++;
      });
    minutes += (Date.parse(t.closed) - Date.parse(t.opened)) / 60000;
    total = total.plus(p);
    peak = D.max(peak, total);
    dd = D.max(dd, peak.minus(total));
    return {
      date,
      at: t.closed,
      total,
      drawdown: total.minus(peak),
      r: multiple ? r : null,
      p,
    };
  });
  const ratio = (a: D | number, b: D | number) =>
    new D(b).isZero() ? null : new D(a).div(b);
  return {
    trades,
    count,
    total,
    wins,
    losses,
    flat: count - wins - losses,
    positive,
    negative,
    dd,
    peak,
    days,
    series,
    eligible,
    costs,
    unknown,
    met,
    failed,
    maxWin,
    maxLoss,
    win: ratio(wins, count),
    pf: ratio(positive, negative),
    expect: ratio(total, count),
    avgR: ratio(r, eligible),
    recovery: ratio(total, dd),
    adherence: ratio(met, met + failed),
    hold: ratio(minutes, count),
    consistency: ratio(
      [...days.values()].filter((x) => x.gt(0)).length,
      days.size,
    ),
  };
}
export type Stats = ReturnType<typeof metrics>;
// Each ring reserves its remaining segment for break-even or missing results.
export function performanceShares(m: Stats) {
  const gross = m.positive.plus(m.negative);
  const days = [...m.days.values()];
  return {
    amount: {
      ratio: gross.isZero() ? null : m.positive.div(gross),
      loss: gross.isZero() ? 0 : m.negative.div(gross).toNumber(),
    },
    trades: { ratio: m.win, loss: m.losses / (m.count || 1) },
    days: {
      ratio: m.consistency,
      loss: days.filter((v) => v.lt(0)).length / (days.length || 1),
      profitable: days.filter((v) => v.gt(0)).length,
    },
  };
}
export function fingerprint(t: Trade) {
  return JSON.stringify([
    t.account,
    ...(t.external
      ? ["id", t.external]
      : [
          t.symbol,
          t.side,
          t.opened,
          t.closed,
          t.position,
          ...[t.qty, t.entry, t.exit].map((x) =>
            x ? new D(x).toString() : "",
          ),
          net(t).toString(),
        ]),
  ]);
}
