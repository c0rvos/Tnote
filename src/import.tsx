import { useMemo, useState } from "react";
import { FileUp } from "lucide-react";
import {
  type Mapping,
  columns,
  ohlc,
  clean,
  detect,
  readTable,
  parseRows,
  exportRows,
} from "./transfer";
import { id, net, now, observation, local } from "./model";
import {
  Card,
  Empty,
  Field,
  Link,
  Tabs,
  fail,
  go,
  label,
  money,
  run,
  useJournal,
} from "./ui";
import { z } from "zod";
export function Transfer() {
  const [tab, choose] = useState("Trades");
  const { d, tz } = useJournal();
  return (
    <div className="stack">
      <Tabs
        items={["Trades", "Candles", "Strategy events", "Export"]}
        value={tab}
        change={choose}
      />
      <Wizard key={tab} mode={tab} />
      <Card title="Trade import history">
        {!d.batches.length && <p>No batches imported yet.</p>}
        {[...d.batches].reverse().map((b) => (
          <div className="between outcome" key={b.id}>
            <details>
              <summary>
                {b.name} · {local(b.at, tz).toFormat("yyyy-MM-dd HH:mm")} ·{" "}
                {b.count} accepted · {b.errors.length} rejected
              </summary>
              <small>SHA-256 {b.hash}</small>
              {b.errors.map((x, i) => (
                <p key={i}>{x}</p>
              ))}
            </details>
            {b.rolled ? (
              "Rolled back"
            ) : b.changed ? (
              "Edited · rollback locked"
            ) : (
              <button
                onClick={() =>
                  confirm("Remove all trades from this import?") &&
                  run({ op: "rollback", id: b.id })
                }
              >
                Roll back
              </button>
            )}
          </div>
        ))}
      </Card>
    </div>
  );
}
function Wizard({ mode }: { mode: string }) {
  const { d, active, source, tz, vs, acc } = useJournal();
  const candle = mode === "Candles",
    events = mode === "Strategy events",
    keys = candle ? ohlc : columns;
  const [table, setTable] = useState<string[][]>([]),
    [map, remap] = useState<Mapping>({}),
    [name, setName] = useState(""),
    [hash, remember] = useState(""),
    [batch] = useState(id),
    [target, pick] = useState(source?.id || ""),
    [zone, change] = useState(source?.zone || tz),
    [basis, setBasis] = useState("Gross"),
    [sep, decimal] = useState("."),
    [encoding, encode] = useState("utf-8"),
    [symbol, ticker] = useState(""),
    [frame, timeframe] = useState("5m"),
    [observations, observe] = useState<z.infer<typeof observation>[]>([]),
    [loading, load] = useState(false);
  const account = acc(target);
  const result = useMemo(
    () =>
      parseRows(
        table.slice(1),
        map,
        {
          account: target,
          currency: account?.currency,
          tz: zone,
          basis,
          comma: sep === ",",
          batch,
        },
        d.trades,
        candle,
      ),
    [table, map, target, zone, basis, sep, batch, d, candle, account],
  );
  async function read(file: File) {
    load(true);
    setTable([]);
    observe([]);
    try {
      if (file.size > 15_000_000)
        throw Error("Choose a file smaller than 15 MB");
      const bytes = await file.arrayBuffer();
      setName(file.name);
      remember(
        Array.from(
          new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
          (n) => n.toString(16).padStart(2, "0"),
        ).join(""),
      );
      if (events) {
        observe(
          z
            .array(observation)
            .min(1)
            .parse(JSON.parse(new TextDecoder().decode(bytes))),
        );
        return;
      }
      const rows = await readTable(bytes, file.name, encoding);
      if (!candle && rows.length > 25001)
        throw Error("Import up to 25,000 trades at a time");
      const m = detect(rows[0], keys);
      remap(m);
      setBasis(
        clean(rows[0][m.amount] || "").startsWith("net") ? "Net" : "Gross",
      );
      setTable(rows);
    } catch (e) {
      fail(e);
    } finally {
      load(false);
    }
  }
  if (mode === "Export")
    return (
      <Card title={`Export ${active.length} filtered trades`}>
        <p>
          Includes trade fields and notes. Use a backup for attachments,
          checklists and settings.
        </p>
        <div className="row">
          {(["csv", "xlsx"] as const).map((format) => (
            <button
              key={format}
              onClick={() =>
                exportRows(
                  active.map((t) => ({
                    ...Object.fromEntries(
                      columns.map((k) => [
                        k,
                        k === "currency" ? acc(t.account).currency : t[k],
                      ]),
                    ),
                    account: acc(t.account).name,
                    strategy: label(vs(t.version)),
                    realizedNet: t.closed ? net(t).toString() : "",
                    review: t.review,
                    plan: t.plan,
                    emotion: t.emotion,
                    mistakes: t.mistakes,
                  })),
                  format,
                )
              }
            >
              {format.toUpperCase()}
            </button>
          ))}
          <Link to="Reports">PDF report</Link>
        </div>
      </Card>
    );
  if (!account && !candle && !events)
    return (
      <Empty text="Create an account before importing">
        <Link to="Accounts">Accounts</Link>
      </Empty>
    );
  const { errors, trades, bars } = result;
  return (
    <Card title={"Import " + mode.toLowerCase()}>
      <div className="stack">
        <p>
          {events
            ? "JSON array of Tnote observations. Strategy and version IDs must match your library. Events never count as executions."
            : candle
              ? "Time, open, high, low, close and optional volume. Use one symbol and timeframe per file."
              : "CSV, XLSX or MT4/5 HTML positions. Use one row per realization, signed costs, and ISO timestamps. Review all mappings before saving."}
        </p>
        {!events && (
          <div className="grid3">
            {!candle && (
              <Field
                title="Destination account"
                value={target}
                options={d.accounts.map((a) => [
                  a.id,
                  a.name + " · " + a.currency,
                ])}
                onChange={(v) => {
                  pick(v);
                  change(acc(v).zone);
                }}
              />
            )}
            {candle && (
              <>
                <Field title="Symbol" value={symbol} onChange={ticker} />
                <Field title="Timeframe" value={frame} onChange={timeframe} />
              </>
            )}
            <Field title="Source timezone" value={zone} onChange={change} />
            <Field
              title="Decimal separator"
              value={sep}
              onChange={decimal}
              options={[".", ","]}
            />
            {!candle && (
              <Field
                title="Default P&L basis"
                options={["Gross", "Net"]}
                value={basis}
                onChange={setBasis}
              />
            )}
            <Field
              title="Text encoding · select before loading"
              options={["utf-8", "utf-16le", "windows-1252"]}
              value={encoding}
              onChange={(x) => {
                encode(x);
                setTable([]);
              }}
            />
          </div>
        )}
        <label className="fileDrop stack">
          <FileUp />
          <strong>
            {loading ? "Reading file…" : "Choose a file or drop it here"}
          </strong>
          <small>{events ? "JSON" : "CSV, XLSX or HTML"}</small>
          <input
            aria-label="Choose file"
            disabled={loading}
            type="file"
            accept={events ? ".json" : ".csv,.xlsx,.html,.htm"}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) read(file);
              e.target.value = "";
            }}
          />
        </label>
        {!!observations.length && (
          <>
            <p>
              {observations.length} events · {observations[0].symbol} ·{" "}
              {observations[0].source}
            </p>
            <button
              onClick={async () => {
                if (await run({ op: "events", rows: observations }))
                  observe([]);
              }}
            >
              Save observations
            </button>
          </>
        )}
        {!!table.length && (
          <>
            <h3>{name} · Map columns</h3>
            <div className="grid4">
              {keys.map((k) => (
                <Field
                  key={k}
                  title={k}
                  value={String(map[k])}
                  options={[
                    ["-1", "Skip"],
                    ...table[0].map(
                      (x, i) =>
                        [String(i), `${i + 1}. ${x}`] as [string, string],
                    ),
                  ]}
                  onChange={(v) => remap({ ...map, [k]: Number(v) })}
                />
              ))}
            </div>
            <small>
              Duplicate check: account + fill ID, otherwise symbol, side, times,
              position, quantity, prices and net P&L. Assign strategies after
              import.
            </small>
            <h3>
              {trades.length + bars.length} valid · {errors.length} rejected
            </h3>
            <div className="scroll">
              {trades.slice(0, 10).map((t) => (
                <p key={t.id}>
                  {t.symbol} · {t.side} · {t.qty} · {t.closed || "Open"} ·{" "}
                  {t.basis} {t.amount} →{" "}
                  {t.closed ? money(net(t), account.currency) : "—"}
                </p>
              ))}
              {bars.slice(0, 5).map((b, i) => (
                <p key={i}>
                  {b.at} · {b.o} / {b.h} / {b.l} / {b.c}
                </p>
              ))}
              {errors.slice(0, 50).map((e) => (
                <p key={e} className="warn">
                  {e}
                </p>
              ))}
            </div>
            <button
              className="primary"
              disabled={
                candle
                  ? !bars.length || !symbol || !!errors.length
                  : !trades.length
              }
              onClick={async () => {
                const ok = await run(
                  candle
                    ? {
                        op: "feed",
                        row: {
                          id: id(),
                          symbol: symbol.toUpperCase(),
                          frame,
                          zone,
                          name,
                          bars,
                        },
                      }
                    : {
                        op: "trades",
                        rows: trades,
                        batch: {
                          id: batch,
                          account: target,
                          at: now(),
                          hash,
                          name,
                          errors,
                          count: trades.length,
                          changed: false,
                          rolled: false,
                        },
                      },
                );
                if (ok) {
                  setTable([]);
                  if (candle) go("Replay");
                  else go("Trades", { account: target });
                }
              }}
            >
              Import valid rows
            </button>
          </>
        )}
      </div>
    </Card>
  );
}
