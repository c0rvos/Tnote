import { useEffect, useRef, useState } from "react";
import {
  createChart,
  CandlestickSeries,
  ColorType,
  type UTCTimestamp,
  type IChartApi,
  type ISeriesApi,
} from "lightweight-charts";
import { Pause, Play, StepForward, RotateCcw, Camera } from "lucide-react";
import { type Feed, type Trade, local } from "./model";
import { Card, Link, Empty, run, useApp, useJournal, Field } from "./ui";
export function Replay() {
  const { d, active } = useJournal(),
    target = useApp((s) => s.replayTrade);
  const [selected, select] = useState(target),
    t = active.find((t) => t.id === selected);
  const feeds = d.feeds.filter((f) => !t || f.symbol === t.symbol);
  const [feed, show] = useState(""),
    source = feeds.find((f) => f.id === feed) || feeds.at(-1);
  return (
    <div className="stack">
      <Card
        title="Historical playback"
        action={<Link to="Import & export">Import candles</Link>}
      >
        <div className="grid2">
          <Field
            title="Trade"
            value={t?.id || ""}
            options={[
              ["", "No trade overlay"],
              ...active.map(
                (t) => [t.id, `${t.symbol} · ${t.opened}`] as [string, string],
              ),
            ]}
            onChange={select}
          />
          <Field
            title="Instrument / timeframe / file"
            value={source?.id || ""}
            options={feeds.map((f) => [
              f.id,
              `${f.symbol} · ${f.frame} · ${f.name}`,
            ])}
            onChange={show}
          />
        </div>
      </Card>
      {source ? (
        <Player key={source.id + selected} feed={source} trade={t} />
      ) : (
        <Empty text="No matching historical candles">
          <Link to="Import & export">Import OHLCV</Link>
        </Empty>
      )}
      <small>
        Charts by TradingView Lightweight Charts™ · https://www.tradingview.com/
      </small>
    </div>
  );
}
function Player({ feed, trade: t }: { feed: Feed; trade?: Trade }) {
  const { d } = useJournal(),
    { bars } = feed;
  const [count, move] = useState(1),
    [playing, play] = useState(false),
    [speed, rate] = useState("1");
  const ref = useRef<HTMLDivElement>(null),
    chart = useRef<IChartApi | null>(null),
    series = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const at = bars[count - 1].at;
  useEffect(() => {
    const c = createChart(ref.current!, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "#10141e" },
        textColor: "#a3afc2",
      },
      timeScale: { timeVisible: true, secondsVisible: true },
      grid: {
        vertLines: { color: "#202633" },
        horzLines: { color: "#202633" },
      },
    });
    chart.current = c;
    series.current = c.addSeries(CandlestickSeries, {
      priceFormat: {
        type: "price",
        precision: Math.min(
          10,
          Math.max(2, bars[0].o.split(".")[1]?.length || 0),
        ),
        minMove: 1e-10,
      },
    });
    return () => c.remove();
  }, [bars]);
  useEffect(() => {
    if (!series.current) return;
    const s = series.current;
    s.setData(
      bars.slice(Math.max(0, count - 1000), count).map((b) => ({
        time: Math.floor(Date.parse(b.at) / 1000) as UTCTimestamp,
        open: +b.o,
        high: +b.h,
        low: +b.l,
        close: +b.c,
      })),
    );
    const levels =
      t && at >= t.opened
        ? [
            ["Entry", t.entry],
            ["SL", t.sl],
            ["TP", t.tp],
            ["Exit", t.closed && at >= t.closed ? t.exit : ""],
          ]
        : [];
    const lines = levels
      .filter((x) => x[1])
      .map(([title, price]) =>
        s.createPriceLine({
          title,
          price: +price,
          color: title === "SL" ? "#ff6069" : "#17dfec",
        }),
      );
    chart.current?.timeScale().fitContent();
    return () => lines.forEach((l) => s.removePriceLine(l));
  }, [count, bars, t, at]);
  useEffect(() => {
    if (!playing) return;
    if (count >= bars.length) {
      play(false);
      return;
    }
    const tm = window.setTimeout(() => move(count + 1), 1000 / Number(speed));
    return () => clearTimeout(tm);
  }, [count, playing, speed, bars]);
  const frame = feed.frame.match(/^(\d+)([smhd])$/i),
    step = frame
      ? Number(frame[1]) *
        ({ s: 1, m: 60, h: 3600, d: 86400 } as Record<string, number>)[
          frame[2].toLowerCase()
        ] *
        1000
      : 0;
  const gap =
    step && count > 1 && Date.parse(at) - Date.parse(bars[count - 2].at) > step;
  const key = `bar-${feed.id}-${count}`;
  return (
    <Card
      title={`${feed.symbol} · ${feed.frame} · ${count} / ${bars.length}`}
      action={
        <small>
          {local(at, "UTC").toFormat("yyyy-MM-dd HH:mm:ss")} UTC · Source{" "}
          {feed.zone}
        </small>
      }
    >
      <div ref={ref} style={{ height: 365 }} />
      <div className="row foot">
        <button
          aria-label="Reset"
          onClick={() => {
            play(false);
            move(1);
          }}
        >
          <RotateCcw />
        </button>
        <button
          aria-label={playing ? "Pause" : "Play"}
          disabled={count === bars.length}
          onClick={() => play(!playing)}
        >
          {playing ? <Pause /> : <Play />}
        </button>
        <button
          aria-label="Step"
          disabled={count === bars.length}
          onClick={() => {
            play(false);
            move(count + 1);
          }}
        >
          <StepForward />
        </button>
        <input
          aria-label="Playback"
          type="range"
          min={1}
          max={bars.length}
          value={count}
          onChange={(e) => {
            play(false);
            move(+e.target.value);
          }}
          className="grow"
        />
        <select
          aria-label="Speed"
          value={speed}
          onChange={(e) => rate(e.target.value)}
        >
          {["1", "2", "4"].map((x) => (
            <option key={x} value={x}>
              {x}×
            </option>
          ))}
        </select>
        <button
          aria-label="Screenshot"
          onClick={() =>
            run({
              op: "save",
              format: "png",
              data: chart.current!.takeScreenshot().toDataURL().split(",")[1],
            })
          }
        >
          <Camera />
        </button>
      </div>
      <p>
        {gap
          ? "Time gap before this bar. "
          : !step
            ? "Use 5m, 1h or similar timeframes for gap checks. "
            : ""}
        Showing up to 1,000 revealed bars. Levels appear once their timestamp is
        reached.
      </p>
      <Annotation
        key={key}
        noteId={key}
        initial={d.notes.find((n) => n.id === key)?.notes || ""}
      />
    </Card>
  );
}
function Annotation({ noteId, initial }: { noteId: string; initial: string }) {
  const [notes, write] = useState(initial);
  return (
    <div className="row">
      <input
        className="grow"
        placeholder="Annotate this bar…"
        value={notes}
        onChange={(e) => write(e.target.value)}
      />
      <button
        onClick={() =>
          run({ op: "note", row: { id: noteId, notes, images: [], goal: "" } })
        }
      >
        Save annotation
      </button>
    </div>
  );
}
