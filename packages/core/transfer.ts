import {
  blankTrade,
  trade,
  type Trade,
  fingerprint,
  timestamp,
  candle,
} from "./model";
export const columns = [
  "symbol",
  "side",
  "opened",
  "closed",
  "qty",
  "entry",
  "exit",
  "amount",
  "commission",
  "swap",
  "fee",
  "risk",
  "sl",
  "tp",
  "external",
  "position",
  "currency",
  "session",
  "frame",
  "tags",
  "notes",
  "basis",
] as const;
export const ohlc = ["at", "o", "h", "l", "c", "v"] as const;
export type Mapping = Record<string, number>;
const aliases: Record<string, string[]> = {
  symbol: ["item", "instrument", "ticker"],
  side: ["type", "direction", "action"],
  opened: ["opentime", "entrytime", "time"],
  closed: ["closetime", "exittime"],
  qty: ["volume", "size", "lots", "quantity"],
  entry: ["openprice", "price", "entryprice"],
  exit: ["closeprice", "exitprice"],
  amount: ["profit", "gross", "pnl", "net", "grosspnl", "netpnl"],
  fee: ["fees", "taxes"],
  external: ["ticket", "deal", "fillid", "externalid"],
  position: ["positionid"],
  at: ["date", "time", "datetime", "timestamp"],
  o: ["open"],
  h: ["high"],
  l: ["low"],
  c: ["close"],
  v: ["volume"],
};
export const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
export function detect(header: string[], keys: readonly string[]) {
  const h = header.map(clean);
  const map: Mapping = Object.fromEntries(
    keys.map((k) => [
      k,
      h.findIndex((x) => [k, ...(aliases[k] || [])].includes(x)),
    ]),
  );
  if (map.exit === -1 && h.lastIndexOf("price") > map.entry)
    map.exit = h.lastIndexOf("price");
  if (map.closed === -1 && h.lastIndexOf("time") > map.opened)
    map.closed = h.lastIndexOf("time");
  return map;
}
export function parseRows(
  rows: string[][],
  map: Mapping,
  settings: {
    account: string;
    currency: string;
    tz: string;
    basis: string;
    comma: boolean;
    batch: string;
  },
  existing: Trade[],
  candles = false,
) {
  const trades: Trade[] = [],
    errors: string[] = [],
    bars: ReturnType<typeof candle.parse>[] = [];
  const seen = new Set(existing.map(fingerprint));
  rows.forEach((row, i) => {
    try {
      const get = (k: string) => (row[map[k]] || "").trim();
      const decimal = (k: string) => {
        const x = get(k).replace(/[\s\u00a0]/g, "");
        if (settings.comma && x.includes("."))
          throw Error("Remove thousands separators or change decimal format");
        return settings.comma ? x.replace(",", ".") : x;
      };
      if (candles) {
        const bar = candle.parse({
          at: timestamp(get("at"), settings.tz),
          ...Object.fromEntries(ohlc.slice(1).map((k) => [k, decimal(k)])),
        });
        bars.push(bar);
        return;
      }
      const side = get("side").toLowerCase();
      if (
        get("currency") &&
        get("currency").toUpperCase() !== settings.currency
      )
        throw Error("Currency mismatch");
      const t = trade.parse({
        ...blankTrade(settings.account),
        batch: settings.batch,
        ...Object.fromEntries(
          [
            "symbol",
            "external",
            "position",
            "session",
            "frame",
            "tags",
            "notes",
          ].map((k) => [k, get(k)]),
        ),
        symbol: get("symbol").toUpperCase(),
        ...Object.fromEntries(
          [
            "qty",
            "entry",
            "exit",
            "amount",
            "commission",
            "swap",
            "fee",
            "risk",
            "sl",
            "tp",
          ].map((k) => [k, decimal(k)]),
        ),
        opened: timestamp(get("opened"), settings.tz),
        closed: get("closed") ? timestamp(get("closed"), settings.tz) : "",
        side: ["buy", "long"].includes(side)
          ? "Long"
          : ["sell", "short"].includes(side)
            ? "Short"
            : "",
        basis: get("basis") || settings.basis,
      });
      const key = fingerprint(t);
      if (seen.has(key))
        throw Error("Duplicate fill ID or matching trade details");
      seen.add(key);
      trades.push(t);
    } catch (e) {
      errors.push(
        `Row ${i + 2}: ${e instanceof Error ? e.message.slice(0, 250) : String(e)}`,
      );
    }
  });
  return {
    trades,
    errors,
    bars: bars.sort((a, b) => a.at.localeCompare(b.at)),
  };
}
export function safeCell(value: string) {
  return /^[\s]*[=+@-]/.test(value) && !/^-\d+(\.\d+)?$/.test(value)
    ? "'" + value
    : value;
}
