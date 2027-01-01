import { digest } from "./hash";
import { trade, type Data } from "./model";

const prefix = "instrument-";
const popular: [string, string][] = [
  ["EURUSD", "Forex"],
  ["GBPUSD", "Forex"],
  ["USDJPY", "Forex"],
  ["AUDUSD", "Forex"],
  ["USDCAD", "Forex"],
  ["XAUUSD", "Metals"],
  ["XAGUSD", "Metals"],
  ["US30", "Indices"],
  ["NAS100", "Indices"],
  ["SPX500", "Indices"],
  ["GER40", "Indices"],
  ["ES", "Futures"],
  ["NQ", "Futures"],
  ["CL", "Futures"],
  ["BTCUSD", "Crypto"],
  ["ETHUSD", "Crypto"],
  ["MSFT", "Stocks"],
  ["NVDA", "Stocks"],
  ["TSLA", "Stocks"],
  ["SPY", "ETFs"],
  ["QQQ", "ETFs"],
];

export function customInstrument(input: string) {
  const value = trade.shape.symbol.safeParse(input.trim().toUpperCase());
  if (!value.success)
    throw Error("Enter a symbol between 1 and 180 characters.");
  return { id: prefix + digest(value.data), value: value.data };
}

export function instrumentOptions(data: Data, selected: string) {
  const saved = data.prefs
    .filter((entry) => entry.id.startsWith(prefix))
    .map((entry): [string, string] => [entry.value, ""]);
  const symbols = new Map([...saved, ...popular]);
  for (const symbol of [...data.trades.map((row) => row.symbol), selected]) {
    if (symbol && !symbols.has(symbol)) symbols.set(symbol, "");
  }
  return [...symbols].map(([symbol, market]) => ({
    symbol,
    label: market ? `${symbol} · ${market}` : symbol,
  }));
}
