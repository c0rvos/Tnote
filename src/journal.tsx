import { useState } from "react";
import { DateTime } from "luxon";
import {
  customInstrument,
  instrumentOptions,
} from "../packages/core/instruments";
import {
  ArrowDownUp,
  ArrowLeft,
  ArrowRight,
  Copy,
  Plus,
  Trash2,
  Play,
} from "lucide-react";
import {
  type Trade,
  type Account,
  type Note,
  local,
  timestamp,
  net,
  realizedR,
  now,
  id,
  blankAccount,
  flow,
  metrics,
  D,
} from "./model";
import {
  useJournal,
  Dialog,
  Field,
  useForm,
  run,
  fail,
  modal,
  Money,
  label,
  num,
  pct,
  go,
  set,
  Card,
  Empty,
  Tabs,
  Pictures,
  money,
  pref,
} from "./ui";

export function AccountForm({ row }: { row: Account }) {
  const { r, edit, field } = useForm(row),
    { d } = useJournal();
  const creating = !d.accounts.some((a) => a.id === row.id);
  return (
    <Dialog
      title={creating ? "Create account" : "Edit account"}
      submit={creating ? "Create account" : "Save changes"}
      save={async () => {
        if (
          (await run({
            op: "account",
            row: { ...r, currency: r.currency.trim().toUpperCase() },
          })) &&
          creating
        )
          go("Dashboard", { account: r.id });
      }}
    >
      <div className="grid2">
        {field("name", "Account name", {
          required: true,
          placeholder: "Main account",
        })}
        {field("kind", "Account type", {
          options: ["Live", "Demo", "Prop", "Backtest"],
        })}
        {field("broker", "Broker")}
        {field("currency", "Currency (ISO code)", { required: true })}
        {field("initial", "Initial balance", { required: true })}
        {field("start", "Start date", { type: "date" })}
        {field("zone", "Reset timezone", { wide: true })}
      </div>
      <details>
        <summary>Risk limits · optional, in account currency</summary>
        <div className="grid2">
          {field("daily", "Maximum daily loss")}
          {field("drawdown", "Maximum drawdown")}
          {field("mode", "Drawdown basis", { options: ["Static", "Trailing"] })}
          {field("perTrade", "Risk per trade")}
          {field("openRisk", "Maximum open risk")}
          {field("goal", "Profit goal")}
        </div>
      </details>
      {!creating && (
        <label className="row">
          <input
            type="checkbox"
            checked={r.archived}
            onChange={() => edit({ archived: !r.archived })}
          />
          Archive account and retain history
        </label>
      )}
    </Dialog>
  );
}
export function CashForm({ row }: { row: Account }) {
  const { r, field } = useForm({
    kind: "Deposit" as "Deposit" | "Withdrawal" | "Adjustment",
    amount: "",
    notes: "",
    at: DateTime.now().setZone(row.zone).toFormat("yyyy-MM-dd'T'HH:mm:ss"),
  });
  return (
    <Dialog
      title={"Cash movement · " + row.name}
      save={() =>
        run({
          op: "cash",
          row: {
            ...r,
            account: row.id,
            at: timestamp(r.at, row.zone),
            id: id(),
          },
        })
      }
    >
      {field("kind", "Type", {
        options: ["Deposit", "Withdrawal", "Adjustment"],
      })}
      {field(
        "amount",
        row.currency + " amount · use positive amounts for withdrawals",
        { required: true },
      )}
      {field("at", row.zone, { type: "datetime-local" })}
      {field("notes", "Reference")}
    </Dialog>
  );
}
function InstrumentField({
  value,
  change,
}: {
  value: string;
  change: (symbol: string) => void;
}) {
  const { d } = useJournal();
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const instruments = instrumentOptions(d, value);
  const add = async () => {
    try {
      const row = customInstrument(draft);
      if (
        !instruments.some(({ symbol }) => symbol === row.value) &&
        !(await pref(row.id, row.value))
      )
        return;
      change(row.value);
      setAdding(false);
    } catch (e) {
      fail(e);
    }
  };
  return (
    <div className="stack">
      <Field
        title="Instrument"
        required
        value={adding ? "add" : value ? `symbol:${value}` : ""}
        options={[
          ["", "Select an instrument"],
          ["add", "+ Add instrument"],
          ...instruments.map(({ symbol, label }): [string, string] => [
            `symbol:${symbol}`,
            label,
          ]),
        ]}
        onChange={(next) => {
          setAdding(next === "add");
          setDraft("");
          if (next !== "add") change(next.slice("symbol:".length));
        }}
      />
      {adding && (
        <div
          className="stack"
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
              e.preventDefault();
              void add();
            }
          }}
        >
          <Field title="New symbol" value={draft} onChange={setDraft} />
          <div className="row">
            <button type="button" onClick={add}>
              Add instrument
            </button>
            <button type="button" onClick={() => setAdding(false)}>
              Cancel adding
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function TradeForm({ row }: { row: Trade }) {
  const { d, tz, acc, vs, p } = useJournal(),
    { r, edit, field } = useForm<Trade>(
      !d.trades.some((t) => t.id === row.id) &&
        p.mode !== "Advanced" &&
        !row.amount
        ? { ...row, basis: "Net" }
        : row,
    );
  const existing = d.trades.some((t) => t.id === row.id),
    v = vs(r.version),
    currency = acc(r.account).currency;
  const [tab, change] = useState("Execution");
  const [advanced, expand] = useState(p.mode === "Advanced" || !row.closed);
  const dt = (k: "opened" | "closed", title: string) => (
    <Field
      type="datetime-local"
      title={title}
      value={r[k] ? local(r[k], tz).toFormat("yyyy-MM-dd'T'HH:mm:ss.SSS") : ""}
      onChange={(x) => {
        try {
          edit({ [k]: x ? timestamp(x, tz) : "" });
        } catch (e) {
          fail(e);
        }
      }}
    />
  );
  const save = (t: Trade) => {
    if (
      existing &&
      row.closed &&
      ["amount", "commission", "swap", "fee", "basis"].some(
        (k) => r[k as keyof Trade] !== row[k as keyof Trade],
      ) &&
      !r.correction.trim()
    )
      return fail("Enter a correction reason in Advanced details → Review");
    return run({
      op: "trades",
      rows: [{ ...t, symbol: r.symbol.toUpperCase().trim() }],
    });
  };
  return (
    <Dialog
      title={
        existing
          ? `${row.symbol} · ${row.closed ? "Trade details" : "Open position"}`
          : "Add trade"
      }
      save={() => save(r)}
      submit={existing ? "Save changes" : "Save trade"}
      footer={
        existing && (
          <>
            <button
              type="button"
              aria-label="Delete trade"
              className="loss"
              onClick={() =>
                confirm(
                  "Delete this trade and its screenshots from the journal? Synced history and backups may retain copies.",
                ) && run({ op: "remove", id: r.id })
              }
            >
              <Trash2 />
            </button>
            <button
              type="button"
              aria-label="Duplicate"
              title="Duplicate"
              onClick={() =>
                modal({
                  kind: "trade",
                  row: { ...r, id: id(), external: "", batch: null },
                })
              }
            >
              <Copy />
            </button>
            <button
              type="button"
              onClick={() =>
                confirm(
                  "Change archive status? Archived trades are excluded from metrics.",
                ) && save({ ...r, archived: !r.archived })
              }
            >
              {r.archived ? "Restore" : "Archive"}
            </button>
          </>
        )
      }
    >
      {!advanced && (
        <>
          <div className="grid2">
            {field("account", "Account", {
              disabled: existing,
              options: d.accounts
                .filter((a) => !a.archived || a.id === r.account)
                .map((a) => [a.id, `${a.name} · ${a.currency}`]),
            })}
            <InstrumentField
              value={r.symbol}
              change={(symbol) => edit({ symbol })}
            />
            {field("side", "Direction", {
              options: [
                ["Long", "Buy"],
                ["Short", "Sell"],
              ],
            })}
            <Field
              title="Date"
              type="date"
              value={local(r.closed || r.opened, tz).toISODate()!}
              onChange={(value) => {
                if (!value) return;
                try {
                  const closed = timestamp(
                    value +
                      " " +
                      local(r.closed || r.opened, tz).toFormat("HH:mm:ss.SSS"),
                    tz,
                  );
                  const delta =
                    Date.parse(closed) - Date.parse(r.closed || r.opened);
                  edit({
                    closed,
                    opened: new Date(
                      Date.parse(r.opened) + delta,
                    ).toISOString(),
                  });
                } catch (e) {
                  fail(e);
                }
              }}
            />
            {field("entry", "Entry price")}
            {field("exit", "Exit price")}
            {field(
              "amount",
              `Profit or loss · ${currency} (${r.basis === "Net" ? "after costs" : "before costs"})`,
              { required: true, placeholder: "Use a minus sign for a loss" },
            )}
            {field("version", "Strategy", {
              options: [
                ["", "Unassigned"],
                ...d.versions.map((v) => [v.id, label(v)] as [string, string]),
              ],
              onChange: (x) => edit({ version: x || null, checks: [] }),
            })}
            {field("notes", "Notes", { type: "area", wide: true })}
          </div>
          <button type="button" onClick={() => expand(true)}>
            Advanced details
          </button>
        </>
      )}
      {advanced && (
        <>
          <div className="between">
            <Tabs
              items={["Execution", "Review", "Checklist", "Screenshots"]}
              value={tab}
              change={change}
            />
            {existing && (
              <button
                type="button"
                onClick={() => {
                  set({ replayTrade: row.id });
                  go("Replay");
                }}
              >
                <Play />
                Replay
              </button>
            )}
          </div>
          {tab === "Execution" && (
            <>
              <div className="grid2">
                {field("account", "Account", {
                  options: d.accounts
                    .filter((a) => !a.archived || a.id === r.account)
                    .map((a) => [a.id, a.name + " · " + a.currency]),
                  disabled: existing,
                })}
                <Field
                  title="Status"
                  options={["Closed", "Open"]}
                  value={r.closed ? "Closed" : "Open"}
                  onChange={(x) =>
                    edit({
                      closed: x === "Closed" ? now() : "",
                      amount: "",
                      exit: "",
                    })
                  }
                />
                <InstrumentField
                  value={r.symbol}
                  change={(symbol) => edit({ symbol })}
                />
                {field("side", "Direction", { options: ["Long", "Short"] })}
                {dt("opened", `Opened · ${tz}`)}
                {r.closed && dt("closed", "Closed")}
                {field("qty", "Quantity")}
                {field("entry", "Entry price")}
                {r.closed && field("exit", "Exit price")}
                {field("sl", "Stop loss")}
                {field("tp", "Take profit")}
                {field("risk", `Initial risk · ${currency}`)}
                {r.closed && (
                  <>
                    {field("basis", "P&L basis", { options: ["Gross", "Net"] })}
                    {field("amount", `${r.basis} P&L · ${currency}`, {
                      required: true,
                    })}
                  </>
                )}
                {field("commission", "Commission")}
                {field("swap", "Swap")}
                {field("fee", "Other fees")}
                {field("actual", "Actual risk")}
              </div>
              <small>
                Use signed costs (e.g. −2.50).{" "}
                {r.basis === "Net"
                  ? "Net already includes all costs."
                  : "Signed costs are added to gross P&L."}{" "}
                Blank costs count as zero and are flagged incomplete.
              </small>
              <div className="grid2">
                {field("version", "Strategy version", {
                  options: [
                    ["", "Unassigned"],
                    ...d.versions.map(
                      (v) => [v.id, label(v)] as [string, string],
                    ),
                  ],
                  onChange: (x) => edit({ version: x || null, checks: [] }),
                })}
                {field("session", "Session")}
                {field("frame", "Timeframe")}
                {field("tags", "Tags, comma separated")}
                {field("external", "External fill ID")}
                {field("position", "Position ID")}
              </div>
              {existing && (
                <small>
                  ID {r.id} · {r.batch ? "Imported" : "Manual"} ·{" "}
                  {local(row.opened, tz).toFormat("MMM d HH:mm")} →{" "}
                  {row.closed
                    ? local(row.closed, tz).toFormat("MMM d HH:mm")
                    : "Open"}
                </small>
              )}
            </>
          )}
          {tab === "Review" && (
            <>
              {field("plan", "Trading plan & rationale", { type: "area" })}
              {field("notes", "Notes", { type: "area" })}
              <div className="grid2">
                {field("emotion", "Emotion")}
                {field("mistakes", "Mistakes")}
                {field("rating", "Rating", {
                  options: [["", "Unrated"], "1", "2", "3", "4", "5"],
                })}
                {field("correction", "Correction reason")}
              </div>
              {field("review", "Post-trade review", { type: "area" })}
            </>
          )}
          {tab === "Checklist" &&
            (v?.rules.length ? (
              v.rules.map((rule, i) => (
                <Field
                  key={i}
                  title={`${rule.stage} · ${rule.label}${rule.required ? " *" : ""}`}
                  options={["Unknown", "Met", "Failed", "N/A"]}
                  value={r.checks[i] || "Unknown"}
                  onChange={(x) =>
                    edit({
                      checks: v.rules.map((_, j) =>
                        i === j
                          ? (x as Trade["checks"][number])
                          : r.checks[j] || "Unknown",
                      ),
                    })
                  }
                />
              ))
            ) : (
              <p>Choose a strategy version with rules under Execution.</p>
            ))}
          {tab === "Screenshots" && (
            <Pictures images={r.images} change={(images) => edit({ images })} />
          )}
        </>
      )}
    </Dialog>
  );
}
export function Accounts({ risk = false }: { risk?: boolean }) {
  const { d } = useJournal();
  return (
    <div className="stack">
      <div className="between">
        <p>Full account history · realized balances only</p>
        <button onClick={() => modal({ kind: "account", row: blankAccount() })}>
          <Plus />
          New account
        </button>
      </div>
      {!d.accounts.length && (
        <Empty text="Create your first trading account">
          <button
            onClick={() => modal({ kind: "account", row: blankAccount() })}
          >
            Create account
          </button>
        </Empty>
      )}
      {d.accounts.map((a) => {
        const ts = d.trades.filter((t) => t.account === a.id && !t.archived),
          m = metrics(ts, a.zone),
          flows = d.cash.filter((c) => c.account === a.id),
          cash = flows.reduce((s, c) => s.plus(flow(c)), new D(0)),
          balance = m.total.plus(a.initial).plus(cash);
        const open = ts.filter((t) => !t.closed),
          exposure = open.reduce((v, t) => v.plus(t.risk || 0), new D(0)),
          today =
            m.days.get(DateTime.now().setZone(a.zone).toISODate()!) || new D(0);
        const limits: [string, string, D][] = [
          ["Daily loss", a.daily, today.neg()],
          [
            "Drawdown · " + a.mode,
            a.drawdown,
            (a.mode === "Trailing" ? m.peak : new D(0)).minus(m.total),
          ],
          ["Open risk", a.openRisk, exposure],
          [
            "Largest open risk",
            a.perTrade,
            D.max(0, ...open.map((t) => t.risk || 0)),
          ],
        ];
        const cashLabel = (v: D | string, s = false) => money(v, a.currency, s);
        return (
          <Card
            key={a.id}
            title={a.name + (a.archived ? " · Archived" : "")}
            action={
              <div className="row">
                {!risk && !a.archived && (
                  <button onClick={() => modal({ kind: "cash", row: a })}>
                    Cash movement
                  </button>
                )}
                <button onClick={() => modal({ kind: "account", row: a })}>
                  {risk ? "Configure limits" : "Edit account"}
                </button>
              </div>
            }
          >
            <p>
              {[a.kind, a.currency, a.broker, a.zone, "Since " + a.start]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {risk ? (
              <>
                <div className="metrics">
                  {limits.map(([k, l, used]) => (
                    <div key={k}>
                      <small>{k}</small>
                      <h3 className={l && used.gte(l) ? "loss" : ""}>
                        {l
                          ? cashLabel(new D(l).minus(used)) + " left"
                          : "No limit"}
                      </h3>
                      <small>Limit {l ? cashLabel(l) : "—"}</small>
                    </div>
                  ))}
                </div>
                <p>
                  Today {cashLabel(today, true)} · Open risk{" "}
                  {cashLabel(exposure)} · {open.filter((t) => !t.risk).length}{" "}
                  missing estimates ·{" "}
                  {a.goal
                    ? `${cashLabel(new D(a.goal).minus(m.total))} to goal`
                    : "No goal set"}
                </p>
                <small>
                  Based on realized trading P&L. Missing risk estimates are
                  excluded. No floating equity or automatic enforcement.
                </small>
              </>
            ) : (
              <>
                <div className="metrics">
                  {Object.entries({
                    "Realized balance": cashLabel(balance),
                    "Initial balance": cashLabel(a.initial),
                    "Trading P&L": cashLabel(m.total, true),
                    "Cash flows": cashLabel(cash, true),
                    "Win rate": pct(m.win),
                    "Profit factor": num(m.pf),
                    "Max drawdown": cashLabel(m.dd),
                    "Closed trades": m.count,
                  }).map(([k, v]) => (
                    <div key={k}>
                      <small>{k}</small>
                      <h3 className="number">{v}</h3>
                    </div>
                  ))}
                </div>
                {flows.map((c) => (
                  <p key={c.id}>
                    {local(c.at, a.zone).toFormat("yyyy-MM-dd HH:mm")} ·{" "}
                    {c.kind} · {cashLabel(flow(c), true)} {c.notes}
                  </p>
                ))}
              </>
            )}
          </Card>
        );
      })}
    </div>
  );
}
export function TradeTable({
  rows,
  compact = false,
}: {
  rows: Trade[];
  compact?: boolean;
}) {
  const { tz, vs, acc, currency, d, p } = useJournal();
  const [sort, sortBy] = useState("Time"),
    [desc, reverse] = useState(true),
    [page, move] = useState(0),
    [selected, select] = useState<string[]>([]),
    [tag, setTag] = useState(""),
    [strategy, assign] = useState("");
  const headers = [
    "Time",
    "Symbol",
    "Side",
    "Strategy",
    "Net P&L",
    "R",
    "Account",
    "Qty",
    "Entry",
    "Exit",
    "Stop",
    "Target",
    "Gross",
    "Opened",
    "Session",
    "Status",
    "Tags",
    "Rating",
    "Risk",
    "Actual risk",
    "ID",
    "Position",
    "Fill ID",
  ];
  const hidden = (
    p.hidden ?? "Stop,Target,Opened,ID,Position,Fill ID,Actual risk"
  ).split(",");
  const cols = compact
    ? headers.slice(0, 6)
    : headers.filter((k) => !hidden.includes(k));
  function values(t: Trade): Record<string, string> {
    return {
      Time: t.closed || t.opened,
      Opened: t.opened,
      Symbol: t.symbol,
      Side: t.side,
      Strategy: label(vs(t.version)),
      "Net P&L": t.closed ? net(t).toString() : "",
      R: realizedR(t)?.toString() || "",
      Account: acc(t.account).name,
      Qty: t.qty,
      Entry: t.entry,
      Exit: t.exit,
      Stop: t.sl,
      Target: t.tp,
      Gross: t.basis === "Gross" ? t.amount : "",
      Session: t.session,
      Status: t.archived ? "Archived" : t.closed ? "Closed" : "Open",
      Tags: t.tags,
      Rating: t.rating,
      Risk: t.risk,
      "Actual risk": t.actual,
      ID: t.id,
      Position: t.position,
      "Fill ID": t.external,
    };
  }
  const sorted = rows
    .map((t) => ({ t, x: values(t) }))
    .sort((a, b) => {
      const x = a.x[sort],
        y = b.x[sort];
      return (
        (desc ? -1 : 1) *
        (x &&
        y &&
        [
          "Net P&L",
          "R",
          "Qty",
          "Entry",
          "Exit",
          "Gross",
          "Risk",
          "Actual risk",
          "Stop",
          "Target",
        ].includes(sort)
          ? new D(x).cmp(y)
          : x.localeCompare(y))
      );
    });
  const current = Math.min(page, Math.max(0, Math.ceil(rows.length / 25) - 1)),
    visible = compact
      ? sorted.slice(0, 6)
      : sorted.slice(current * 25, current * 25 + 25),
    picked = rows.filter((t) => selected.includes(t.id));
  if (!rows.length) return <Empty />;
  return (
    <>
      {!compact && (
        <div className="between head">
          <div className="row">
            <small>{picked.length} selected</small>
            {!!picked.length && (
              <>
                <input
                  aria-label="Bulk tag"
                  placeholder="Add tag"
                  value={tag}
                  onChange={(e) => setTag(e.target.value)}
                />
                <select
                  aria-label="Bulk strategy"
                  value={strategy}
                  onChange={(e) => assign(e.target.value)}
                >
                  <option value="">Keep strategy</option>
                  {d.versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {label(v)}
                    </option>
                  ))}
                </select>
                <button
                  disabled={!tag.trim() && !strategy}
                  onClick={async () => {
                    if (
                      strategy &&
                      picked.some((t) => t.version && t.version !== strategy) &&
                      !confirm(
                        "Replace strategy assignments and clear affected checklists?",
                      )
                    )
                      return;
                    if (
                      await run({
                        op: "trades",
                        rows: picked.map((t) => ({
                          ...t,
                          tags: [t.tags, tag.trim()].filter(Boolean).join(", "),
                          version: strategy || t.version,
                          checks:
                            strategy && strategy !== t.version ? [] : t.checks,
                        })),
                      })
                    )
                      select([]);
                  }}
                >
                  Apply
                </button>
              </>
            )}
          </div>
          <details>
            <summary>Columns</summary>
            <div className="popover grid2">
              {headers.slice(1).map((k) => (
                <label className="row" key={k}>
                  <input
                    type="checkbox"
                    checked={!hidden.includes(k)}
                    onChange={() =>
                      pref(
                        "hidden",
                        (hidden.includes(k)
                          ? hidden.filter((h) => h !== k)
                          : [...hidden, k]
                        ).join(","),
                      )
                    }
                  />
                  {k}
                </label>
              ))}
            </div>
          </details>
        </div>
      )}
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {!compact && (
                <th>
                  <input
                    aria-label="Select page"
                    type="checkbox"
                    checked={visible.every(({ t }) => selected.includes(t.id))}
                    onChange={(e) =>
                      select(
                        e.target.checked ? visible.map(({ t }) => t.id) : [],
                      )
                    }
                  />
                </th>
              )}
              {cols.map((k) => (
                <th
                  key={k}
                  onClick={() => {
                    sortBy(k);
                    reverse(k === sort ? !desc : true);
                    move(0);
                  }}
                >
                  {k} {sort === k && <ArrowDownUp size={12} />}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map(({ t, x }) => (
              <tr
                key={t.id}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter") modal({ kind: "trade", row: t });
                }}
                onClick={() => modal({ kind: "trade", row: t })}
              >
                {!compact && (
                  <td onClick={(e) => e.stopPropagation()}>
                    <input
                      aria-label={"Select " + t.symbol}
                      type="checkbox"
                      checked={selected.includes(t.id)}
                      onChange={(e) =>
                        select(
                          e.target.checked
                            ? [...selected, t.id]
                            : selected.filter((i) => i !== t.id),
                        )
                      }
                    />
                  </td>
                )}
                {cols.map((k) => (
                  <td
                    key={k}
                    className={
                      [
                        "Gross",
                        "Risk",
                        "Actual risk",
                        "Entry",
                        "Exit",
                        "Stop",
                        "Target",
                        "Qty",
                        "R",
                      ].includes(k)
                        ? "financial"
                        : undefined
                    }
                  >
                    {k === "Net P&L" ? (
                      t.closed ? (
                        <Money v={x[k]} c={currency} />
                      ) : (
                        "Open"
                      )
                    ) : k === "R" ? (
                      x[k] ? (
                        num(x[k]) + "R"
                      ) : (
                        "—"
                      )
                    ) : k === "Time" || k === "Opened" ? (
                      local(x[k], tz).toFormat(p.date || "MMM d, HH:mm")
                    ) : k === "Side" ? (
                      <span className={"pill " + t.side}>{x[k]}</span>
                    ) : k === "Symbol" ? (
                      <strong>{x[k]}</strong>
                    ) : (
                      x[k] || "—"
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!compact && (
        <div className="between foot">
          <small>
            {rows.length} trade{rows.length === 1 ? "" : "s"} · {tz}
          </small>
          <div className="row">
            <button disabled={!current} onClick={() => move(current - 1)}>
              <ArrowLeft />
            </button>
            {current + 1} / {Math.ceil(rows.length / 25)}
            <button
              disabled={(current + 1) * 25 >= rows.length}
              onClick={() => move(current + 1)}
            >
              <ArrowRight />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
export function Trades() {
  const { rows, p, f } = useJournal();
  const [q, search] = useState(""),
    [status, choose] = useState("All");
  const list = rows.filter(
    (t) =>
      (status === "Archived"
        ? t.archived
        : !t.archived &&
          (status === "All" || (status === "Closed") === !!t.closed)) &&
      [
        t.symbol,
        t.tags,
        t.notes,
        t.external,
        t.id,
        t.position,
        t.session,
        t.mistakes,
        t.review,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  return (
    <Card
      title={
        <Tabs
          value={status}
          items={["All", "Open", "Closed", "Archived"]}
          change={choose}
        />
      }
      action={
        <div className="row">
          <input
            placeholder="Search trades…"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
          <button
            onClick={() => pref("view", JSON.stringify({ q, status, f }))}
          >
            Save view
          </button>
          {p.view && (
            <button
              onClick={() => {
                try {
                  const x = JSON.parse(p.view);
                  search(x.q);
                  choose(x.status);
                  set({ filters: x.f });
                } catch (e) {
                  fail(e);
                }
              }}
            >
              Load view
            </button>
          )}
        </div>
      }
    >
      <TradeTable rows={list} />
    </Card>
  );
}
export function DayForm({ date }: { date: string }) {
  const { d, m, tz, currency, vs } = useJournal();
  const { r, edit, field } = useForm<Note>(
    d.notes.find((n) => n.id === date) || {
      id: date,
      notes: "",
      goal: "",
      images: [],
    },
  );
  const trades = m.trades.filter(
      (t) => local(t.closed, tz).toISODate() === date,
    ),
    s = metrics(trades, tz);
  return (
    <Dialog
      title={DateTime.fromISO(date).toFormat("cccc, MMMM d, yyyy")}
      save={() => run({ op: "note", row: r })}
      submit="Save journal"
    >
      <div className="between">
        <h2>
          <Money v={s.total} c={currency} />
        </h2>
        <p>
          {s.wins} wins · {s.losses} losses · {s.flat} flat · {tz}
        </p>
      </div>
      {trades.map((t) => (
        <button
          type="button"
          className="between"
          key={t.id}
          onClick={() => modal({ kind: "trade", row: t })}
        >
          {t.symbol} · {label(vs(t.version))}
          <Money v={net(t)} c={currency} />
        </button>
      ))}
      {field("goal", "Daily goal")}
      {field("notes", "Daily journal · shared across accounts", {
        type: "area",
      })}
      <Pictures images={r.images} change={(images) => edit({ images })} />
    </Dialog>
  );
}
