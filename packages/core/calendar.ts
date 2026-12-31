import { DateTime } from "luxon";
import { D, type Stats, blankTrade } from "./model";

export const views = ["Day", "Week", "Month", "Year"] as const;
export type CalendarView = (typeof views)[number];

export function monthGrid(first: DateTime) {
  const start = first.startOf("month");
  const offset = start.weekday - 1;
  return Array.from(
    { length: Math.ceil((offset + start.daysInMonth!) / 7) * 7 },
    (_, i) =>
      i >= offset && i < offset + start.daysInMonth!
        ? start.plus({ days: i - offset }).toISODate()!
        : "",
  );
}

export function calendarPeriod(m: Stats, date: string, mode: CalendarView) {
  // Calendar keys are already in the reporting timezone. UTC here keeps the
  // date arithmetic independent of the device's local DST transitions.
  const at = DateTime.fromISO(date, { zone: "utc", locale: "en" });
  const unit = mode.toLowerCase() as "year" | "month" | "week" | "day";
  const start = at.startOf(unit),
    end = at.endOf(unit);
  const from = start.toISODate()!,
    to = end.toISODate()!;
  const label =
    mode === "Week"
      ? `${start.toFormat(start.year === end.year ? "MMM d" : "MMM d, yyyy")} – ${end.toFormat("MMM d, yyyy")}`
      : at.toFormat(
          mode === "Month"
            ? "MMMM yyyy"
            : mode === "Day"
              ? "MMMM d, yyyy"
              : "yyyy",
        );
  const counts = new Map<string, number>(),
    months = new Map<string, D>();
  let gains = new D(0),
    losses = new D(0),
    wins = 0,
    lossCount = 0;
  const trades = m.trades.filter((_, i) => {
    const { date, p } = m.series[i];
    if (date < from || date > to) return false;
    counts.set(date, (counts.get(date) || 0) + 1);
    const month = date.slice(0, 7);
    months.set(month, (months.get(month) || new D(0)).plus(p));
    if (p.gt(0)) {
      gains = gains.plus(p);
      wins++;
    }
    if (p.lt(0)) {
      losses = losses.plus(p);
      lossCount++;
    }
    return true;
  });
  const total = gains.plus(losses);
  const days = [...counts.keys()].map((key) => m.days.get(key)!);
  return {
    at,
    start,
    from,
    to,
    label,
    counts,
    months,
    total,
    gains,
    losses,
    wins,
    lossCount,
    trades,
    avg: days.length ? total.div(days.length) : null,
    high: days.length ? D.max(...days) : null,
    low: days.length ? D.min(...days) : null,
    move: (n: number) => at.plus({ [unit]: n }).toISODate()!,
  };
}

export function tradeOnDate(account: string, date: string, zone: string) {
  const trade = blankTrade(account);
  if (DateTime.fromISO(trade.closed, { zone }).toISODate() === date)
    return trade;
  const instant = DateTime.fromISO(date + "T12:00", { zone })
    .toUTC()
    .toISO()!;
  return { ...trade, opened: instant, closed: instant };
}
