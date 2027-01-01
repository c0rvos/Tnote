import { useState, useEffect, useRef } from "react";
import { DateTime } from "luxon";
import {
  ChartNoAxesCombined,
  Crosshair,
  TrendingUp,
  Wallet,
  Plus,
  Database,
  ChevronRight,
  ChevronLeft,
  ArrowUpRight,
  ArrowDownRight,
  NotebookPen,
  ArrowRight as Forward,
  FileUp,
} from "lucide-react";
import { init, use, graphic } from "echarts/core";
import { LineChart, BarChart } from "echarts/charts";
import {
  GridComponent,
  TooltipComponent,
  LegendComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import {
  D,
  type Stats,
  type Trade,
  metrics,
  performanceShares,
  local,
  blankAccount,
  flow,
} from "./model";
import {
  Card,
  Empty,
  Link,
  Money,
  Tabs,
  go,
  label,
  modal,
  money,
  num,
  pct,
  run,
  useJournal,
  tone,
  pref,
} from "./ui";
import { TradeTable } from "./journal";
import {
  calendarPeriod,
  monthGrid,
  tradeOnDate,
  views,
  type CalendarView,
} from "../packages/core/calendar";
import { cloudAction } from "./cloud";
use([
  LineChart,
  BarChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  CanvasRenderer,
]);
export function Chart({
  labels,
  lines,
  bars = false,
  height = 242,
}: {
  labels: string[];
  lines: { name: string; color: string; values: (D | null)[] }[];
  bars?: boolean;
  height?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const chart = init(ref.current),
      style = getComputedStyle(ref.current);
    const muted = style.getPropertyValue("--muted"),
      border = style.getPropertyValue("--border");
    chart.setOption({
      animation: false,
      grid: {
        top: lines.length > 1 ? 42 : 16,
        bottom: 30,
        left: 55,
        right: 20,
        containLabel: false,
      },
      legend: { show: lines.length > 1, textStyle: { color: muted } },
      tooltip: {
        trigger: "axis",
        renderMode: "richText",
        confine: true,
        backgroundColor: "#161927",
        textStyle: { color: "#fff" },
        valueFormatter: (v: number) => (v == null ? "N/A" : v.toFixed(2)),
      },
      xAxis: {
        type: "category",
        data: labels,
        boundaryGap: bars,
        axisLabel: { color: muted, hideOverlap: true },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      yAxis: {
        type: "value",
        scale: true,
        splitNumber: 4,
        axisLabel: {
          color: muted,
          formatter: (v: number) =>
            Intl.NumberFormat("en", { notation: "compact" }).format(v),
        },
        splitLine: { lineStyle: { color: border, type: "dashed" } },
      },
      series: lines.map(({ name, color, values }) => ({
        name,
        type: bars ? "bar" : "line",
        data: values.map((x) =>
          bars
            ? {
                value: x?.toNumber(),
                itemStyle: {
                  color: x?.lt(0) ? "#f77185" : "#36d6a3",
                  borderRadius: 3,
                },
              }
            : (x?.toNumber() ?? null),
        ),
        barMaxWidth: 28,
        showSymbol: labels.length < 15,
        symbol: "circle",
        symbolSize: 6,
        lineStyle: { width: 2.6 },
        itemStyle: { color },
        areaStyle:
          !bars && lines.length === 1
            ? {
                color: new graphic.LinearGradient(0, 0, 0, 1, [
                  { offset: 0, color: color + "76" },
                  { offset: 1, color: color + "04" },
                ]),
              }
            : undefined,
      })),
    });
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      chart.dispose();
    };
  }, [labels, lines, bars]);
  return (
    <div
      ref={ref}
      role="img"
      aria-label={
        lines.map((l) => l.name).join(", ") + ` · ${labels.length} observations`
      }
      style={{ height }}
    />
  );
}
function KPIs() {
  const { m, currency: c } = useJournal();
  const items = [
    [
      "Net P&L",
      money(m.total, c),
      `${m.count} closed trades`,
      Wallet,
      tone(m.total),
    ],
    [
      "Win rate",
      pct(m.win),
      `${m.wins}W  /  ${m.losses}L  /  ${m.flat} flat`,
      Crosshair,
      "",
    ],
    [
      "Profit factor",
      num(m.pf),
      m.count && !m.losses ? "No losses" : `${m.days.size} trading days`,
      ChartNoAxesCombined,
      "",
    ],
    [
      "Expectancy",
      money(m.expect, c),
      "Average per trade",
      TrendingUp,
      tone(m.expect),
    ],
  ] as const;
  return (
    <div className="metrics">
      {items.map(([k, v, caption, Icon, cls]) => (
        <section className="card kpi" key={k}>
          <div className="between">
            <span>{k}</span>
            <Icon />
          </div>
          <b className={"number " + cls}>{v}</b>
          <small>{caption}</small>
        </section>
      ))}
    </div>
  );
}
function Curve() {
  const { m, currency, d, tz, accounts, f } = useJournal();
  const [tab, choose] = useState("P&L");
  const dd = tab === "Drawdown",
    eq = tab === "Balance";
  const items = [
    ...m.trades.map((t, i) => ({ at: t.closed, change: m.series[i].p })),
    ...d.cash
      .filter((c) => accounts.some((a) => a.id === c.account))
      .map((c) => ({ at: c.at, change: flow(c) })),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  let balance = accounts.reduce((s, a) => s.plus(a.initial), new D(0));
  const values = eq
    ? [balance, ...items.map((item) => (balance = balance.plus(item.change)))]
    : [new D(0), ...m.series.map((s) => (dd ? s.drawdown : s.total))];
  const full = !Object.entries(f).some(([k, v]) => k !== "account" && v);
  const labels = [
    "Start",
    ...(eq ? items : m.series).map((s) => local(s.at, tz).toFormat("MMM d")),
  ];
  return (
    <Card
      title={
        (eq ? "Realized balance" : dd ? "Drawdown" : "Cumulative P&L") +
        " · " +
        currency
      }
      action={
        <Tabs
          items={full ? ["P&L", "Balance", "Drawdown"] : ["P&L", "Drawdown"]}
          value={tab}
          change={choose}
        />
      }
    >
      {m.count || (eq && items.length) ? (
        <Chart
          labels={labels}
          lines={[{ name: tab, values, color: dd ? "#ff6069" : "#10c6b4" }]}
        />
      ) : (
        <Empty text="No realized performance yet" />
      )}
    </Card>
  );
}
function Daily() {
  const { m } = useJournal();
  return (
    <Card title="Daily P&L" action={<Link to="Calendar">Calendar</Link>}>
      {m.count ? (
        <Chart
          labels={[...m.days.keys()].map((d) =>
            DateTime.fromISO(d).toFormat("MMM d"),
          )}
          lines={[
            { name: "Net P&L", values: [...m.days.values()], color: "#30ce98" },
          ]}
          bars
          height={227}
        />
      ) : (
        <Empty />
      )}
    </Card>
  );
}
function Outcomes() {
  const { m } = useJournal();
  const a = (m.wins / (m.count || 1)) * 100,
    b = a + (m.losses / (m.count || 1)) * 100;
  return (
    <Card title="Trade outcomes">
      <div
        className="ring"
        style={{
          background: `conic-gradient(var(--green) ${a}%, var(--red) ${a}% ${b}%, var(--border) ${b}%)`,
        }}
      >
        <div>
          <b>{pct(m.win)}</b>
          <small>Win rate</small>
        </div>
      </div>
      {["Wins", "Losses", "Break-even"].map((name, i) => (
        <div key={name} className="between outcome">
          <span>
            <i
              style={{
                background: ["var(--green)", "var(--red)", "var(--muted)"][i],
              }}
            />
            {name}
          </span>
          <strong>{[m.wins, m.losses, m.flat][i]}</strong>
        </div>
      ))}
    </Card>
  );
}
function PerformanceRings() {
  const { m, currency } = useJournal();
  const shares = performanceShares(m);
  const cards = [
    {
      title: "Net P&L",
      ...shares.amount,
      value: money(m.total, currency),
      caption: "Profit share of gains and losses",
    },
    {
      title: "Win rate",
      ...shares.trades,
      value: `${m.wins}W / ${m.losses}L / ${m.flat} flat`,
      caption: "Closed trades",
    },
    {
      title: "Profitable days",
      ...shares.days,
      value: `${shares.days.profitable} of ${m.days.size}`,
      caption: "Trading days",
    },
  ];
  return (
    <div className="grid3 statsRings">
      {cards.map(({ title, ratio, loss, value, caption }) => {
        const won = (ratio?.toNumber() || 0) * 100;
        return (
          <section key={title} className="card">
            <h3>{title}</h3>
            <div
              className="ring"
              style={{
                background: `conic-gradient(var(--green) ${won}%,var(--red) ${won}% ${won + loss * 100}%,var(--border) ${won + loss * 100}%)`,
              }}
            >
              <div>
                <b>{pct(ratio)}</b>
              </div>
            </div>
            <small>{caption}</small>
            <span className="number">{value}</span>
          </section>
        );
      })}
    </div>
  );
}
export function Dashboard() {
  const { d, cloud, profile, p, m, add, f, tz, currency } = useJournal();
  const [skip, proceed] = useState(false);
  const simple = p.mode !== "Advanced";
  const groups = d.versions
    .map((v) => ({
      v,
      s: metrics(
        m.trades.filter((t) => t.version === v.id),
        tz,
      ),
    }))
    .filter((x) => x.s.count)
    .sort((a, b) => b.s.total.cmp(a.s.total));
  const best = groups[0];
  if (!d.accounts.length)
    return (
      <section className="onboarding">
        <div className="dayView">
          <div className="stack">
            <h1>
              {skip ? "Create your first trading account" : "Welcome to Tnote"}
            </h1>
            <p>
              Track trades, compare strategies and review your performance.
              <br />
              {profile
                ? "Your personal Drive journal is open."
                : cloud.available
                  ? "Start locally. You can connect your own Google Drive later."
                  : "Start locally. Set up Google Drive folder backups in Settings."}
            </p>
            <div className="row">
              {!skip && !profile && cloud.available && (
                <button onClick={() => cloudAction("connectLocal")}>
                  Connect Google Drive
                </button>
              )}
              <button className="link" onClick={() => go("Settings")}>
                <Database />
                Restore a Tnote backup
              </button>
              {!skip && (
                <button className="link" onClick={() => proceed(true)}>
                  Skip introduction
                </button>
              )}
            </div>
          </div>
          <div className="entryPanel stack">
            <button
              className="newEntry"
              onClick={() => modal({ kind: "account", row: blankAccount() })}
            >
              <span>Create account</span>
              <Plus />
            </button>
          </div>
        </div>
        {!skip && (
          <div className="steps">
            {[
              [
                "01",
                "Set up an account",
                "Choose your currency, starting balance and risk limits.",
              ],
              [
                "02",
                "Record trades",
                "Enter trades or import your broker history.",
              ],
              [
                "03",
                "Review results",
                "See daily P&L, drawdown and strategy rankings.",
              ],
            ].map(([n, h, t]) => (
              <div key={n}>
                <b>{n}</b>
                <h3>{h}</h3>
                <p>{t}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    );
  if (!m.count)
    return (
      <Card title="No realized performance yet">
        <p>Close a trade or import your history to see your results.</p>
        <div className="row">
          <button onClick={add}>Add trade</button>
          <button onClick={() => go("Import & export")}>Import history</button>
          <button onClick={() => go("Trades")}>Review trades</button>
        </div>
      </Card>
    );
  return (
    <div className="stack">
      {simple ? (
        <div className="highlights simpleStats">
          {Object.entries({
            "Profit or loss": money(m.total, currency),
            "Win rate": pct(m.win),
            "Closed trades": String(m.count),
          }).map(([k, v]) => (
            <div key={k} className="card">
              <small>{k}</small>
              <h1 className={k === "Profit or loss" ? tone(m.total) : ""}>
                {v}
              </h1>
            </div>
          ))}
        </div>
      ) : (
        <KPIs />
      )}
      <div className={simple && p.outcomes !== "On" ? "stack" : "split"}>
        <Curve key={JSON.stringify(f)} />
        {(!simple || p.outcomes === "On") && <Outcomes />}
      </div>
      {best && (
        <div className="between">
          <span>
            Highest profit this period ·{" "}
            <strong>
              {groups
                .filter((x) => x.s.total.eq(best.s.total))
                .map((x) => x.v.name)
                .join(", ")}
            </strong>{" "}
            · <Money v={best.s.total} c={currency} />
          </span>
          <Link to="Strategies">Compare</Link>
        </div>
      )}
      <div
        className={
          p.layout === "stack" || (simple && p.daily !== "On")
            ? "stack"
            : "split lower"
        }
      >
        <Card title="Recent trades" action={<Link to="Trades">View all</Link>}>
          <TradeTable rows={m.trades} compact />
        </Card>
        {(!simple || p.daily === "On") && <Daily />}
      </div>
      {m.costs < m.count && (
        <small>
          {m.count - m.costs} trades have incomplete cost records. Blank amounts
          count as zero.
        </small>
      )}
    </div>
  );
}
function ResultCards({
  total,
  count,
  wins,
  lossCount,
  gains,
  losses,
}: {
  total: D;
  count: number;
  wins: number;
  lossCount: number;
  gains: D;
  losses: D;
}) {
  const { currency } = useJournal();
  return (
    <div className="resultCards">
      <section className="card wide">
        <div className="between">
          <strong>Realized P&L</strong>
          <small>
            {count} closed trade{count === 1 ? "" : "s"}
          </small>
        </div>
        <Money v={total} c={currency} />
      </section>
      <section className="card gain">
        <strong>Profits ({wins})</strong>
        <Money v={gains} c={currency} />
      </section>
      <section className="card loss">
        <strong>Losses ({lossCount})</strong>
        <Money v={losses} c={currency} />
      </section>
    </div>
  );
}

export function Calendar() {
  const {
    m,
    tz,
    currency,
    today,
    d,
    f,
    source,
    add,
    p: preferences,
  } = useJournal();
  const [mode, choose] = useState<CalendarView>("Month");
  const [date, select] = useState(
    f.to || m.series.at(-1)?.date || f.from || today,
  );
  const p = calendarPeriod(m, date, mode);
  const open = (key: string, view: CalendarView = "Day") => {
    select(key);
    choose(view);
  };
  const note = d.notes.find((x) => x.id === date);
  const cells = monthGrid(p.start);
  const previous = () => select(p.move(-1)),
    next = () => select(p.move(1));
  const nav = (
    <div className="between period">
      <button className="icon" aria-label="Previous" onClick={previous}>
        <ChevronLeft />
      </button>
      <h2>{p.label}</h2>
      <button className="icon" aria-label="Next" onClick={next}>
        <ChevronRight />
      </button>
    </div>
  );
  const journal = () => modal({ kind: "day", date });
  const create = () =>
    source && !source.archived
      ? modal({
          kind: "trade",
          row: {
            ...tradeOnDate(source.id, date, tz),
            symbol: f.symbol,
            version: d.versions.find((v) => v.id === f.version)?.id || null,
          },
        })
      : add();
  const detail = () => {
    const from = f.from && f.from > p.from ? f.from : p.from,
      to = f.to && f.to < p.to ? f.to : p.to;
    if (from <= to) go("Analytics", { from, to });
    else go("Analytics");
  };
  return (
    <div className="stack pnlCalendar">
      <div className="between calTools">
        <Tabs
          items={views}
          value={mode}
          change={(v) => choose(v as CalendarView)}
        />
        <div className="row">
          <button onClick={() => select(today)}>Today</button>
          <input
            type="date"
            aria-label="Date"
            max="9999-12-31"
            value={date}
            onChange={(e) => {
              if (e.target.value && e.target.validity.valid)
                select(e.target.value);
            }}
          />
        </div>
      </div>
      {mode === "Day" ? (
        <>
          <div className="dayView">
            <div className="stack">
              {nav}
              <ResultCards {...p} count={p.trades.length} />
              <div className="between">
                <h2>Activity on {p.at.toFormat("MMM d")}</h2>
                <button className="link" onClick={journal}>
                  <NotebookPen />
                  Daily journal
                </button>
              </div>
              {note && (
                <div className="card">
                  <strong>{note.goal}</strong>
                  <p>{note.notes}</p>
                  {!!note.images.length && (
                    <small>{note.images.length} screenshots</small>
                  )}
                </div>
              )}
              {!p.trades.length && (
                <p>
                  No closed trades for this day. Add a trade or import your
                  history to review realized results.
                </p>
              )}
            </div>
            <div className="entryPanel stack">
              <button className="newEntry" onClick={create}>
                <span>
                  {source && !source.archived
                    ? "Add trade manually"
                    : "Create account"}
                </span>
                <Plus />
              </button>
              {source && (
                <button
                  className="primary"
                  onClick={() => go("Import & export")}
                >
                  <FileUp />
                  Import trades
                </button>
              )}
              <small>Reporting timezone · {tz}</small>
            </div>
          </div>
          {!!p.trades.length && (
            <Card>
              <TradeTable rows={p.trades} />
            </Card>
          )}
        </>
      ) : (
        <div className="calendarBody">
          <div className="stack">
            {nav}
            {mode === "Year" ? (
              <div className="yearGrid">
                {Array.from({ length: 12 }, (_, i) => {
                  const start = p.start.plus({ months: i }),
                    key = start.toISODate()!,
                    prefix = key.slice(0, 7),
                    total = p.months.get(prefix);
                  return (
                    <button
                      key={key}
                      className={
                        "monthTile " + (today.startsWith(prefix) ? "today" : "")
                      }
                      aria-label={start.toFormat("MMMM yyyy")}
                      onClick={() => open(key, "Month")}
                    >
                      <strong>{start.toFormat("MMM")}</strong>
                      <span className="heatmap">
                        {monthGrid(start).map((k, j) => (
                          <span
                            key={j}
                            className={
                              k
                                ? m.days.has(k)
                                  ? tone(m.days.get(k)) || "flat"
                                  : "neutral"
                                : "void"
                            }
                            title={
                              k && preferences.privacy !== "On"
                                ? `${k} · ${m.days.has(k) ? money(m.days.get(k), currency) : "No trades"}`
                                : k
                            }
                          />
                        ))}
                      </span>
                      {total ? (
                        <Money v={total} c={currency} />
                      ) : (
                        <span className="number">—</span>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : mode === "Week" ? (
              <div className="weekRows">
                {Array.from({ length: 7 }, (_, i) => {
                  const at = p.start.plus({ days: i }),
                    key = at.toISODate()!,
                    v = m.days.get(key);
                  return (
                    <div className="row" key={key}>
                      <div className="dayName">
                        <strong>{at.day}</strong>
                        <small>{at.toFormat("ccc")}</small>
                      </div>
                      <button
                        className={`weekRow ${key === today ? "today" : ""}`}
                        onClick={() => open(key)}
                      >
                        <div className={"weekAmount " + tone(v)}>
                          <small>P&L</small>
                          {v ? (
                            <Money v={v} c={currency} />
                          ) : (
                            <span className="number">—</span>
                          )}
                        </div>
                        <small>
                          Number of trades: {p.counts.get(key) || 0}
                        </small>
                        <div className="row">
                          {d.notes.some((n) => n.id === key) && <NotebookPen />}
                          {v?.gt(0) ? (
                            <ArrowUpRight className="gain" />
                          ) : v?.lt(0) ? (
                            <ArrowDownRight className="loss" />
                          ) : (
                            <ChevronRight />
                          )}
                        </div>
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="calendar">
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun", "Week"].map(
                  (x) => (
                    <small key={x}>{x}</small>
                  ),
                )}
                {cells.flatMap((key, i) => {
                  const v = m.days.get(key),
                    n = p.counts.get(key) || 0;
                  const cell = key ? (
                    <button
                      key={key}
                      aria-label={key}
                      className={`cell ${tone(v)} ${key === today ? "today" : ""}`}
                      onClick={() => open(key)}
                    >
                      <span className="between">
                        {+key.slice(-2)}
                        {d.notes.some((x) => x.id === key) && <NotebookPen />}
                      </span>
                      {v && (
                        <>
                          <Money v={v} c={currency} />
                          <small>
                            {n} trade{n === 1 ? "" : "s"}
                          </small>
                        </>
                      )}
                    </button>
                  ) : (
                    <div key={i} />
                  );
                  if (i % 7 !== 6) return [cell];
                  const keys = cells.slice(i - 6, i + 1).filter(Boolean);
                  const total = keys.reduce(
                    (a, k) => a.plus(m.days.get(k) || 0),
                    new D(0),
                  );
                  const count = keys.reduce(
                    (a, k) => a + (p.counts.get(k) || 0),
                    0,
                  );
                  return [
                    cell,
                    <button
                      key={`total${i}`}
                      className="cell weekTotal"
                      title="View full week"
                      onClick={() => open(keys[0], "Week")}
                    >
                      <small>Week {Math.floor(i / 7) + 1}</small>
                      {count > 0 && (
                        <>
                          <Money v={total} c={currency} />
                          <small>
                            {count} trade{count === 1 ? "" : "s"}
                          </small>
                        </>
                      )}
                    </button>,
                  ];
                })}
              </div>
            )}
          </div>
          <div className="stack calSummary">
            <Card>
              <strong>Total P&L</strong>
              <Money v={p.total} c={currency} />
              <small>
                {p.trades.length} closed trade{p.trades.length === 1 ? "" : "s"}{" "}
                · {currency}
              </small>
            </Card>
            <Card title="Quick stats">
              {(
                [
                  ["Daily average P&L", p.avg],
                  ["Highest daily P&L", p.high],
                  ["Lowest daily P&L", p.low],
                ] as const
              ).map(([k, v]) => (
                <div className="between" key={k}>
                  <small>{k}</small>
                  <Money v={v} c={currency} />
                </div>
              ))}
              <div className="between">
                <small>Trading days</small>
                <b>{p.counts.size}</b>
              </div>
              <button className="link" onClick={detail}>
                See detailed analytics <Forward />
              </button>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
export function Summary({ s, c }: { s: Stats; c: string }) {
  const entries = {
    "Net P&L": money(s.total, c),
    "Closed trades": s.count,
    "Wins / losses / flat": `${s.wins} / ${s.losses} / ${s.flat}`,
    "Win rate": pct(s.win),
    "Winning P&L": money(s.positive, c),
    "Losing P&L": money(s.negative.neg(), c),
    "Profit factor": num(s.pf),
    Expectancy: money(s.expect, c),
    "Average R": num(s.avgR),
    "Max drawdown": money(s.dd, c, false),
    Recovery: num(s.recovery),
    "Avg hold (min)": num(s.hold, 1),
    "Profitable days": pct(s.consistency),
    "Active days": s.days.size,
    "Max W / L streak": `${s.maxWin} / ${s.maxLoss}`,
    Adherence: pct(s.adherence),
    "Risk recorded": `${s.eligible}/${s.count}`,
    "Costs complete": `${s.costs}/${s.count}`,
  };
  return (
    <div>
      {Object.entries(entries).map(([k, v]) => (
        <div className="between outcome" key={k}>
          <small>{k}</small>
          <span className="number">{v}</span>
        </div>
      ))}
    </div>
  );
}
export function Analytics({ report = false }: { report?: boolean }) {
  const { m, tz, currency: c, vs, d, f, accounts, p } = useJournal();
  const [dim, group] = useState("Symbol"),
    [selected, inspect] = useState(""),
    [notes, write] = useState(p.report || "");
  const dimensions: Record<string, (t: Trade) => string> = {
    Symbol: (t) => t.symbol,
    Strategy: (t) => label(vs(t.version)),
    Session: (t) => t.session,
    Weekday: (t) => local(t.closed, tz).toFormat("cccc"),
    Month: (t) => local(t.closed, tz).toFormat("yyyy-MM"),
    Hour: (t) => local(t.closed, tz).toFormat("HH:00"),
    Direction: (t) => t.side,
    Timeframe: (t) => t.frame,
    Rating: (t) => t.rating,
    Emotion: (t) => t.emotion,
    Tags: (t) => t.tags,
    Mistakes: (t) => t.mistakes,
  };
  const groups = new Map<string, Trade[]>();
  for (const t of m.trades) {
    const val = dimensions[dim](t) || "Unknown";
    for (const k of new Set(
      dim === "Tags" ? val.split(",").map((x) => x.trim()) : [val],
    )) {
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(t);
    }
  }
  return (
    <div className="stack">
      {report && (
        <Card
          title="Performance report"
          action={
            <div className="row noprint">
              <button onClick={() => pref("report", notes)}>Save notes</button>
              <button onClick={() => run({ op: "pdf" })}>Export PDF</button>
            </div>
          }
        >
          <p>
            {accounts.map((a) => a.name).join(", ")} · {c} ·{" "}
            {f.from || "Beginning"} – {f.to || "Latest"} · {tz} ·{" "}
            {[
              f.side,
              f.symbol,
              f.frame,
              f.session,
              f.version && label(vs(f.version)),
            ]
              .filter(Boolean)
              .join(" / ")}
          </p>
          <textarea
            className="noprint"
            placeholder="Review notes…"
            value={notes}
            onChange={(e) => write(e.target.value)}
          />
          <div className="print">{notes}</div>
          <small>
            Net P&L includes signed costs. Win rate uses all closed results.
            Profit factor divides gains by absolute losses. Drawdown measures
            realized decline from peak. R uses initial monetary risk.
          </small>
        </Card>
      )}
      {report || !m.count ? <KPIs /> : <PerformanceRings />}
      <div className="split">
        <div className="stack">
          <Curve key={JSON.stringify(f)} />
          <Daily />
        </div>
        <Card title="Performance">
          <Summary s={m} c={c} />
        </Card>
      </div>
      <Card
        title={"By " + dim.toLowerCase()}
        action={
          <select
            aria-label="Breakdown"
            value={dim}
            onChange={(e) => {
              group(e.target.value);
              inspect("");
            }}
          >
            {Object.keys(dimensions).map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        }
      >
        {!m.count ? (
          <Empty />
        ) : (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {[
                    dim,
                    "Trades",
                    "Win rate",
                    "Net P&L",
                    "PF",
                    "Avg R",
                    "Drawdown",
                    "Expectancy",
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...groups].map(([k, ts]) => {
                  const s = metrics(ts, tz, d.versions);
                  return (
                    <tr
                      key={k}
                      onClick={() => inspect(selected === k ? "" : k)}
                    >
                      <td>{k}</td>
                      <td>{s.count}</td>
                      <td>{pct(s.win)}</td>
                      <td>
                        <Money v={s.total} c={c} />
                      </td>
                      <td>{num(s.pf)}</td>
                      <td>{num(s.avgR)}</td>
                      <td>{money(s.dd, c, false)}</td>
                      <td>
                        <Money v={s.expect} c={c} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {groups.has(selected) && (
        <Card title={selected}>
          <TradeTable rows={groups.get(selected)!} />
        </Card>
      )}
    </div>
  );
}
