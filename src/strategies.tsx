import { useState } from "react";
import { Plus, Trash2, ArrowUp, Copy } from "lucide-react";
import {
  type Version,
  type Stats,
  blankVersion,
  id,
  now,
  version,
  metrics,
  D,
  local,
} from "./model";
import {
  useJournal,
  Card,
  Empty,
  Dialog,
  Tabs,
  Field,
  useForm,
  modal,
  fail,
  run,
  label,
  money,
  num,
  pct,
  pref,
} from "./ui";
import { TradeTable } from "./journal";
import { Chart, Summary } from "./performance";
import { exportRows } from "./transfer";

export function VersionForm({ row }: { row: Version }) {
  const { d } = useJournal();
  const { r, field, edit } = useForm(row);
  const existing = d.versions.some((v) => v.id === row.id);
  const next =
    Math.max(
      0,
      ...d.versions.filter((v) => v.parent === r.parent).map((v) => v.n),
    ) + 1;
  function change(i: number, patch: Partial<Version["rules"][number]>) {
    edit({ rules: r.rules.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  }
  return (
    <Dialog
      title={existing ? `New version · v${next}` : "New strategy"}
      submit={existing ? "Save version" : "Create strategy"}
      save={() =>
        run({ op: "version", row: { ...r, n: next, id: id(), at: now() } })
      }
    >
      <div className="grid2">
        {field("name", "Strategy name", { required: true })}
        {field("status", "Status", {
          options: ["Draft", "Active", "Archived"],
        })}
        {field("color", "Color", { type: "color" })}
        {field("scope", "Instruments, sessions & timeframes")}
        {field("description", "Description & entry rationale", {
          type: "area",
        })}
        {field("plan", "Stop, risk, exits & invalidation", { type: "area" })}
      </div>
      <div className="between">
        <h3>Condition checklist</h3>
        <button
          type="button"
          onClick={() =>
            edit({
              rules: [
                ...r.rules,
                { stage: "Entry", label: "", group: "AND", required: true },
              ],
            })
          }
        >
          <Plus />
          Condition
        </button>
      </div>
      {r.rules.map((rule, i) => (
        <div className="rule" key={i}>
          <Field
            title="Stage"
            value={rule.stage}
            onChange={(stage) => change(i, { stage })}
          />
          <Field
            title="Condition"
            required
            value={rule.label}
            onChange={(label) => change(i, { label })}
          />
          <Field
            title="Join"
            value={rule.group}
            options={["AND", "OR"]}
            onChange={(group) => change(i, { group: group as "AND" | "OR" })}
          />
          <label>
            <input
              type="checkbox"
              checked={rule.required}
              onChange={() => change(i, { required: !rule.required })}
            />
            Required
          </label>
          <button
            type="button"
            aria-label="Move up"
            disabled={!i}
            onClick={() => {
              const rules = [...r.rules];
              rules.splice(i - 1, 0, ...rules.splice(i, 1));
              edit({ rules });
            }}
          >
            <ArrowUp />
          </button>
          <button
            type="button"
            aria-label="Delete condition"
            onClick={() => edit({ rules: r.rules.filter((_, j) => i !== j) })}
          >
            <Trash2 />
          </button>
        </div>
      ))}
      <small>
        Join labels describe the checklist. Adherence counts individual required
        observations. No signals are generated.
      </small>
      {field("notes", "Journal & improvements", { type: "area" })}
      {field("changes", "Change notes", { required: existing })}
    </Dialog>
  );
}
const ranks = [
  "Net P&L",
  "Trades",
  "Wins",
  "Win rate",
  "Profit factor",
  "Expectancy",
  "Avg R",
  "Drawdown",
  "Recovery",
  "Adherence",
  "Consistency",
] as const;
type Rank = (typeof ranks)[number];
export const metric = (m: Stats, key: Rank) =>
  m.count
    ? {
        "Net P&L": m.total,
        Trades: new D(m.count),
        Wins: new D(m.wins),
        "Win rate": m.win,
        "Profit factor": m.pf,
        Expectancy: m.expect,
        "Avg R": m.avgR,
        Drawdown: m.dd,
        Recovery: m.recovery,
        Adherence: m.adherence,
        Consistency: m.consistency,
      }[key]
    : null;
function display(m: Stats, k: Rank, c: string) {
  const v = metric(m, k);
  if (!v) return "N/A";
  return ["Trades", "Wins"].includes(k)
    ? v.toString()
    : ["Consistency", "Adherence", "Win rate"].includes(k)
      ? pct(v)
      : ["Net P&L", "Expectancy", "Drawdown"].includes(k)
        ? money(v, c, k !== "Drawdown")
        : num(v);
}
type Entry = { v: Version; s: Stats };
export function ranked(rows: Entry[], k: Rank, reverse = false) {
  return [...rows].sort((a, b) => {
    const x = metric(a.s, k),
      y = metric(b.s, k);
    if (!x || !y) return x ? -1 : y ? 1 : 0;
    return x.cmp(y) * (k === "Drawdown" ? 1 : -1) * (reverse ? -1 : 1);
  });
}
function Compare({ rows, c }: { rows: Entry[]; c: string }) {
  const [curve, select] = useState("Net P&L");
  if (rows.length < 2)
    return (
      <Empty text="Select two to five versions on the leaderboard">
        <span />
      </Empty>
    );
  const key =
    curve === "Net P&L" ? "total" : curve === "Drawdown" ? "drawdown" : "r";
  return (
    <>
      <Card
        title="Comparison by trade number"
        action={
          <Tabs
            items={["Net P&L", "Drawdown", "Cumulative R"]}
            value={curve}
            change={select}
          />
        }
      >
        <Chart
          labels={Array.from(
            { length: Math.max(...rows.map((r) => r.s.count)) },
            (_, i) => String(i + 1),
          )}
          lines={rows.map(({ v, s }, i) => ({
            name: label(v),
            color: ["#13cbdc", "#33cf9c", "#62afff", "#edb255", "#ea7398"][i],
            values: s.series.map((t) => t[key]),
          }))}
        />
      </Card>
      {(["Net P&L", "Drawdown", "Consistency"] as Rank[]).map((k) => {
        const sorted = ranked(rows, k),
          best = metric(sorted[0].s, k);
        if (!best) return null;
        return (
          <p key={k}>
            {sorted
              .filter((x) => metric(x.s, k)?.eq(best))
              .map((x) => label(x.v))
              .join(", ")}{" "}
            ·{" "}
            {k === "Drawdown"
              ? "smallest decline from a peak"
              : k === "Consistency"
                ? "highest share of profitable days"
                : "highest historical profit"}
            : {display(sorted[0].s, k, c)}
          </p>
        );
      })}
      <div className="compare">
        {rows.map(({ v, s }) => (
          <Card key={v.id} title={label(v)}>
            <Summary s={s} c={c} />
          </Card>
        ))}
      </div>
    </>
  );
}
export function Strategies() {
  const { d, m, active, tz, currency: c, p, f } = useJournal();
  const [tab, choose] = useState("Leaderboard"),
    [sort, sortBy] = useState<Rank>("Net P&L"),
    [reverse, flip] = useState(false),
    [ids, pick] = useState<string[]>(
      (p.compare || "").split(",").filter(Boolean),
    ),
    [detail, view] = useState("");
  const rows = ranked(
    d.versions
      .filter((v) => !f.version || f.version === v.id)
      .map((v) => ({
        v,
        s: metrics(
          m.trades.filter((t) => t.version === v.id),
          tz,
          d.versions,
        ),
      })),
    sort,
    reverse,
  );
  const chosen = rows.filter((x) => ids.includes(x.v.id)),
    unassigned = active.filter((t) => !t.version),
    selected = rows.find((x) => x.v.id === detail);
  const open = (v: Version) => modal({ kind: "version", row: v });
  function order(k: Rank) {
    flip(k === sort ? !reverse : false);
    sortBy(k);
  }
  const threshold = Number(p.threshold) || 30;
  return (
    <div className="stack">
      <div className="between">
        <Tabs
          items={[
            "Leaderboard",
            "Library",
            `Compare (${chosen.length})`,
            "Unassigned",
          ]}
          value={tab.startsWith("Compare") ? `Compare (${chosen.length})` : tab}
          change={(x) => {
            choose(x);
            view("");
          }}
        />
        <div className="row">
          <button onClick={() => open(blankVersion())} className="primary">
            <Plus />
            New strategy
          </button>
        </div>
      </div>
      {tab === "Unassigned" ? (
        <Card title={`${unassigned.length} unassigned trades`}>
          <TradeTable rows={unassigned} />
        </Card>
      ) : tab === "Library" ? (
        <>
          <Card title="Import strategy as a new definition">
            <input
              aria-label="Strategy JSON"
              type="file"
              accept=".json"
              onChange={async (e) => {
                try {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 1000000) throw Error("File too large");
                  open({
                    ...version.parse(JSON.parse(await file.text())),
                    parent: id(),
                    id: id(),
                    n: 1,
                  });
                } catch (e) {
                  fail(e);
                }
              }}
            />
          </Card>
          {d.versions
            .filter(
              (v) =>
                !d.versions.some((x) => x.parent === v.parent && x.n > v.n),
            )
            .map((v) => (
              <Card
                key={v.id}
                title={label(v) + " · " + v.status}
                action={
                  <div className="row">
                    <button
                      onClick={() =>
                        open({
                          ...v,
                          name: v.name + " copy",
                          id: id(),
                          parent: id(),
                          n: 1,
                        })
                      }
                    >
                      <Copy />
                      Duplicate
                    </button>
                    <button onClick={() => open(v)}>New version</button>
                    <button
                      onClick={() =>
                        run({
                          op: "save",
                          format: "json",
                          data: JSON.stringify(v, null, 2),
                        })
                      }
                    >
                      Export JSON
                    </button>
                  </div>
                }
              >
                <p>
                  {v.description} {v.scope}
                </p>
                <p>{v.plan}</p>
                <small>
                  Strategy {v.parent} · Version {v.id}
                </small>
                {d.versions
                  .filter((x) => x.parent === v.parent)
                  .reverse()
                  .map((x) => (
                    <details key={x.id}>
                      <summary>
                        v{x.n} · {local(x.at, tz).toFormat("yyyy-MM-dd")} ·{" "}
                        {x.changes || "Initial definition"}
                      </summary>
                      <p>
                        {x.description} · {x.plan}
                      </p>
                      {x.rules.map((r, i) => (
                        <p key={i}>
                          {r.stage} / {r.group} / {r.label}{" "}
                          {r.required ? "*" : ""}
                        </p>
                      ))}
                      <p>{x.notes}</p>
                      <small>{x.id}</small>
                    </details>
                  ))}
              </Card>
            ))}
        </>
      ) : tab.startsWith("Compare") ? (
        <>
          <div className="row">
            <button onClick={() => pref("compare", ids.join(","))}>
              Save selection
            </button>
            <button onClick={() => pick([])}>Clear selection</button>
          </div>
          <Compare rows={chosen} c={c} />
        </>
      ) : !rows.length ? (
        <Empty text="No strategies in this view">
          <button onClick={() => open(blankVersion())}>Create strategy</button>
        </Empty>
      ) : p.mode !== "Advanced" ? (
        <>
          <p>
            Select two to five strategies to compare historical results.{" "}
            {unassigned.length} unassigned trades excluded.
          </p>
          <div className="compare">
            {rows.map(({ v, s }) => (
              <Card key={v.id} title={label(v)}>
                {s.count ? (
                  <>
                    <h2>{money(s.total, c)}</h2>
                    <p>
                      {s.count} trades · {pct(s.win)} win rate
                    </p>
                    <p>
                      <span title="Total gains divided by the absolute value of losses">
                        Profit factor {num(s.pf)}
                      </span>{" "}
                      ·{" "}
                      <span title="Largest decline from a previous peak in closed trading profit">
                        Drawdown {money(s.dd, c, false)}
                      </span>
                    </p>
                  </>
                ) : (
                  <p>No closed trades yet.</p>
                )}
                <div className="between">
                  <label className="row">
                    <input
                      type="checkbox"
                      aria-label={"Compare " + label(v)}
                      checked={ids.includes(v.id)}
                      disabled={!ids.includes(v.id) && ids.length >= 5}
                      onChange={(e) =>
                        pick(
                          e.target.checked
                            ? [...ids, v.id]
                            : ids.filter((i) => i !== v.id),
                        )
                      }
                    />
                    Compare
                  </label>
                  <button onClick={() => view(detail === v.id ? "" : v.id)}>
                    Details
                  </button>
                </div>
              </Card>
            ))}
          </div>
          {selected && <StrategyDetail key={selected.v.id} entry={selected} />}
        </>
      ) : (
        <>
          <div className="highlights">
            {(["Net P&L", "Avg R", "Drawdown"] as Rank[]).map((k) => {
              const sorted = ranked(rows, k),
                best = metric(sorted[0].s, k),
                winners = best
                  ? sorted.filter((x) => metric(x.s, k)?.eq(best))
                  : [];
              return (
                <Card key={k}>
                  <small>
                    {k === "Drawdown" ? "Lowest drawdown" : "Highest " + k}
                  </small>
                  <h3>{winners.map((x) => label(x.v)).join(" · ") || "N/A"}</h3>
                  <span className="number">{display(sorted[0].s, k, c)}</span>
                  <small>
                    {" "}
                    · {winners.map((x) => x.s.count).join("/")} trades
                  </small>
                </Card>
              );
            })}
          </div>
          <Card
            title="Strategy leaderboard"
            action={
              <div className="row">
                <select
                  aria-label="Rank by"
                  value={sort}
                  onChange={(e) => order(e.target.value as Rank)}
                >
                  {ranks.map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
                {(["csv", "xlsx"] as const).map((format) => (
                  <button
                    key={format}
                    onClick={() =>
                      exportRows(
                        rows.map(({ v, s }) => ({
                          Strategy: label(v),
                          Currency: c,
                          ...Object.fromEntries(
                            ranks.map((k) => [
                              k,
                              metric(s, k)?.toString() || "N/A",
                            ]),
                          ),
                        })),
                        format,
                      )
                    }
                  >
                    {format.toUpperCase()}
                  </button>
                ))}
              </div>
            }
          >
            <p>
              {unassigned.length} unassigned excluded · Amber marks fewer than{" "}
              {threshold} closed trades. Historical results only.
            </p>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Compare</th>
                    <th>Strategy</th>
                    {ranks.map((k) => (
                      <th key={k} onClick={() => order(k)}>
                        {k} {sort === k ? (reverse ? "↑" : "↓") : ""}
                      </th>
                    ))}
                    <th>Risk / costs recorded</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ v, s }) => (
                    <tr
                      key={v.id}
                      className={v.id === detail ? "selected" : ""}
                      onClick={() => view(v.id)}
                    >
                      <td onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          aria-label={"Compare " + label(v)}
                          checked={ids.includes(v.id)}
                          disabled={!ids.includes(v.id) && ids.length >= 5}
                          onChange={(e) =>
                            pick(
                              e.target.checked
                                ? [...ids, v.id]
                                : ids.filter((i) => i !== v.id),
                            )
                          }
                        />
                      </td>
                      <td>
                        <i style={{ background: v.color }} />
                        {label(v)} · {v.status}
                      </td>
                      {ranks.map((k) => (
                        <td
                          key={k}
                          className={
                            k === "Trades" && s.count < threshold
                              ? "warn"
                              : k === "Net P&L" && s.count
                                ? s.total.lt(0)
                                  ? "loss"
                                  : "gain"
                                : ""
                          }
                        >
                          {display(s, k, c)}
                        </td>
                      ))}
                      <td>
                        {s.eligible} / {s.costs} of {s.count}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          {selected && <StrategyDetail key={selected.v.id} entry={selected} />}
        </>
      )}
    </div>
  );
}
function StrategyDetail({ entry: { v, s } }: { entry: Entry }) {
  const { currency: c, active, d } = useJournal(),
    [tab, show] = useState("Overview");
  return (
    <Card
      title={label(v)}
      action={
        <button onClick={() => modal({ kind: "version", row: v })}>
          New version
        </button>
      }
    >
      <Tabs
        items={[
          "Overview",
          "Trades",
          "Rules",
          "Conditions",
          "Journal",
          "Observations",
        ]}
        value={tab}
        change={show}
      />
      {tab === "Overview" ? (
        <div className="split">
          <Chart
            labels={s.series.map((t) => t.date)}
            lines={[
              {
                name: "P&L",
                color: v.color,
                values: s.series.map((x) => x.total),
              },
            ]}
          />
          <Summary s={s} c={c} />
        </div>
      ) : tab === "Trades" ? (
        <TradeTable rows={active.filter((t) => t.version === v.id)} />
      ) : tab === "Journal" ? (
        <>
          <p>{v.notes || "No strategy notes"}</p>
          {s.trades
            .filter((t) => t.notes || t.images.length)
            .map((t) => (
              <button
                key={t.id}
                onClick={() => modal({ kind: "trade", row: t })}
              >
                {t.symbol} · {t.notes} · {t.images.length} images
              </button>
            ))}
        </>
      ) : tab === "Observations" ? (
        <>
          <p>Imported events · excluded from trading P&L</p>
          {d.events
            .filter((e) => e.versionId === v.id)
            .map((e) => (
              <p key={e.id}>
                {e.timestampUtc} · {e.symbol} · {e.eventType} ·{" "}
                {e.externalTradeId || "No fill reference"} ·{" "}
                {e.conditionResults
                  .map((x) => `${x.label}: ${x.status}`)
                  .join(", ")}
              </p>
            ))}
        </>
      ) : (
        <>
          <p>
            {v.plan || "No risk plan recorded"} · {s.unknown} unknown required
            observations
          </p>
          {v.rules.map((r, i) => (
            <div key={i} className="outcome">
              <strong>
                {r.stage} · {r.group} · {r.label} {r.required ? "*" : ""}
              </strong>
              {tab === "Conditions" && (
                <p>
                  {["Met", "Failed", "Unknown", "N/A"]
                    .map((status) => {
                      const ts = s.trades.filter(
                        (t) => (t.checks[i] || "Unknown") === status,
                      );
                      return `${status}: ${ts.length} (${money(metrics(ts, "UTC").total, c)})`;
                    })
                    .join(" · ")}
                </p>
              )}
            </div>
          ))}
        </>
      )}
    </Card>
  );
}
