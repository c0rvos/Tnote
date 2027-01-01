import { createRoot } from "react-dom/client";
import { useState, useEffect, useMemo, Component, type ReactNode } from "react";
import { DateTime, IANAZone } from "luxon";
import {
  LayoutDashboard,
  CalendarDays,
  BookOpen,
  ChartColumn,
  Layers,
  History,
  Wallet,
  ShieldCheck,
  ArrowLeftRight,
  FileChartColumn,
  Settings as Cog,
  PanelLeft,
  Plus,
  Search,
  SlidersHorizontal,
  Database,
  RotateCcw,
  ChevronDown,
  CheckCircle,
  X,
  CalendarRange,
  Eye,
  EyeOff,
} from "lucide-react";
import "@fontsource-variable/inter";
import "@fontsource/jetbrains-mono/latin-500.css";
import "./style.css";
import { version } from "../package.json";
import { blankAccount, local, net, flow, D } from "./model";
import {
  type Page,
  Card,
  Dialog,
  Field,
  accountChoices,
  defaults,
  filter,
  go,
  label,
  modal,
  routes,
  run,
  set,
  unique,
  useApp,
  useJournal,
  fail,
  money,
  pref,
} from "./ui";
import {
  AccountForm,
  Accounts,
  CashForm,
  DayForm,
  TradeForm,
  Trades,
} from "./journal";
import { Dashboard, Calendar, Analytics } from "./performance";
import { Strategies, VersionForm } from "./strategies";
import { Transfer } from "./import";
import { Replay } from "./replay";
import { CloudSettings, Indicator } from "./cloud";
const icons = [
  LayoutDashboard,
  CalendarDays,
  BookOpen,
  ChartColumn,
  Layers,
  History,
  Wallet,
  ShieldCheck,
  ArrowLeftRight,
  FileChartColumn,
  Cog,
];
const full: Page[] = [
  "Accounts",
  "Risk manager",
  "Import & export",
  "Settings",
];
function Filters() {
  const { f, d, source, today, tz } = useJournal();
  const [x, edit] = useState(f);
  const options = (values: string[]): [string, string][] => [
    ["", "All"],
    ...unique(values).map((v) => [v, v] as [string, string]),
  ];
  const period = (days: number) =>
    edit({
      ...x,
      from: DateTime.fromISO(today)
        .minus({ days: days - 1 })
        .toISODate()!,
      to: today,
    });
  return (
    <Dialog
      title="Filter workspace"
      submit="Apply filters"
      save={() => {
        if (x.from && x.to && x.from > x.to)
          return fail("End date precedes start");
        filter(x);
        modal(null);
      }}
      footer={
        <button type="button" onClick={() => edit(defaults)}>
          Reset filters
        </button>
      }
    >
      <div className="row">
        {[7, 30, 90].map((n) => (
          <button type="button" key={n} onClick={() => period(n)}>
            Last {n} days
          </button>
        ))}
        <button type="button" onClick={() => edit({ ...x, from: "", to: "" })}>
          All time
        </button>
      </div>
      <div className="grid2">
        <Field
          title="From"
          type="date"
          value={x.from}
          onChange={(from) => edit({ ...x, from })}
        />
        <Field
          title="Through"
          type="date"
          value={x.to}
          onChange={(to) => edit({ ...x, to })}
        />
        <Field
          title="Account / source / currency"
          options={accountChoices(d.accounts)}
          value={x.account}
          onChange={(account) => edit({ ...x, account })}
        />
        <Field
          title="Strategy"
          value={x.version}
          options={[
            ["", "All versions"],
            ["none", "Unassigned"],
            ...d.versions.map((v) => [v.id, label(v)] as [string, string]),
          ]}
          onChange={(version) => edit({ ...x, version })}
        />
        {(["symbol", "side", "session", "frame"] as const).map((k, i) => (
          <Field
            key={k}
            title={["Instrument", "Direction", "Session", "Timeframe"][i]}
            value={x[k]}
            options={options(d.trades.map((t) => t[k]))}
            onChange={(v) => edit({ ...x, [k]: v })}
          />
        ))}
      </div>
      <small>
        Reporting timezone: {tz}. Accounts are grouped by currency and type.{" "}
        {source ? "No currency conversion." : ""}
      </small>
    </Dialog>
  );
}
function SearchDialog() {
  const [q, search] = useState(""),
    { active, tz, add } = useJournal();
  const match = (s: string) => s.toLowerCase().includes(q.toLowerCase());
  return (
    <Dialog title="Quick search">
      <input
        autoFocus
        placeholder="Find a page, symbol or note…"
        value={q}
        onChange={(e) => search(e.target.value)}
      />
      {match("Add trade") && (
        <button onClick={add} type="button">
          Add trade
        </button>
      )}
      {routes
        .filter((r) => match(r) || (r === "Dashboard" && match("Home")))
        .map((r) => (
          <button type="button" key={r} onClick={() => go(r)}>
            {r === "Dashboard" ? "Home" : r}
          </button>
        ))}
      {active
        .filter((t) => match(t.symbol + " " + t.notes + " " + t.tags))
        .slice(0, 10)
        .map((t) => (
          <button
            type="button"
            key={t.id}
            onClick={() => modal({ kind: "trade", row: t })}
          >
            {t.symbol} ·{" "}
            {local(t.closed || t.opened, tz).toFormat("yyyy-MM-dd HH:mm")}
          </button>
        ))}
    </Dialog>
  );
}
function Settings() {
  const { p, tz, path, profile } = useJournal();
  const [prefs, update] = useState({
    zone: tz,
    theme: p.theme || "Dark",
    mode: p.mode || "Simple",
    daily: p.daily || "Off",
    outcomes: p.outcomes || "Off",
    threshold: p.threshold || "30",
    layout: p.layout || "split",
    date: p.date || "MMM d, HH:mm",
    privacy: p.privacy || "Off",
  });
  useEffect(() => {
    update((current) => ({ ...current, privacy: p.privacy || "Off" }));
  }, [p.privacy]);
  function field(key: keyof typeof prefs, title: string, options?: string[]) {
    return (
      <Field
        title={title}
        value={prefs[key]}
        options={options}
        onChange={(v) => update({ ...prefs, [key]: v })}
      />
    );
  }
  return (
    <div className="stack settingsPanel">
      <Card
        title="Workspace preferences"
        action={
          <button
            className="primary"
            onClick={() => {
              if (
                !IANAZone.isValidZone(prefs.zone) ||
                !Number.isInteger(+prefs.threshold) ||
                +prefs.threshold < 1
              )
                return fail(
                  "Enter a valid IANA timezone and positive sample count",
                );
              run({
                op: "prefs",
                rows: Object.entries(prefs).map(([id, value]) => ({
                  id,
                  value,
                })),
              });
            }}
          >
            Save preferences
          </button>
        }
      >
        <div className="grid3">
          {field("mode", "Interface", ["Simple", "Advanced"])}
          {field("theme", "Appearance", ["System", "Dark", "Light"])}
          {field("zone", "Reporting timezone")}
          {field("daily", "Daily profit chart", ["On", "Off"])}
          {field("outcomes", "Trade outcomes", ["On", "Off"])}
          {prefs.mode === "Advanced" && (
            <>
              {field("threshold", "Low sample warning below")}
              {field("date", "Trade date format", [
                "MMM d, HH:mm",
                "yyyy-MM-dd HH:mm",
                "dd/MM/yyyy HH:mm",
              ])}
              {field("layout", "Dashboard panels", ["split", "stack"])}
              {field("privacy", "Blur financial values", ["Off", "On"])}
            </>
          )}
        </div>
        <p>
          Reporting currency follows the selected account. Privacy blur is
          visual only and does not redact files.
        </p>
      </Card>
      <CloudSettings />
      <Card title="Local data & recovery">
        <p>{path}</p>
        <p>
          Backups contain all records, screenshots, preferences and candle files
          in this workspace. Store these unencrypted files securely.
        </p>
        <div className="row">
          <button onClick={() => run({ op: "backup" })}>Create backup</button>
          {!profile && (
            <button
              onClick={() =>
                confirm(
                  "Replace this workspace with a backup? A recovery snapshot will be saved first.",
                ) && run({ op: "restore" })
              }
            >
              Restore backup
            </button>
          )}
        </div>
      </Card>
      <Card title={`Tnote ${version}`}>
        <p>
          MT4/MT5 history and strategy observations via file import. No broker
          connection or telemetry.
        </p>
        <small>
          Ctrl K · Search & navigate &nbsp;&nbsp; Ctrl N · New trade
          &nbsp;&nbsp; Esc · Close dialog
        </small>
      </Card>
    </div>
  );
}
function Balance() {
  const { d, accounts, currency, p } = useJournal();
  const balance = useMemo(() => {
    const ids = new Set(accounts.map((a) => a.id));
    let total = accounts.reduce((v, a) => v.plus(a.initial), new D(0));
    for (const t of d.cash) if (ids.has(t.account)) total = total.plus(flow(t));
    for (const t of d.trades)
      if (t.closed && !t.archived && ids.has(t.account))
        total = total.plus(net(t));
    return total;
  }, [accounts, d]);
  return (
    <div className="balance">
      <div className="between">
        <small>Balance</small>
        <button
          className="icon"
          aria-label={
            p.privacy === "On"
              ? "Show financial values"
              : "Hide financial values"
          }
          onClick={() => pref("privacy", p.privacy === "On" ? "Off" : "On")}
        >
          {p.privacy === "On" ? <EyeOff /> : <Eye />}
        </button>
      </div>
      <strong className="number">
        {accounts.length ? money(balance, currency, false) : "—"}
      </strong>
      <small>
        {accounts.length
          ? `${accounts.length} trading account${accounts.length === 1 ? "" : "s"}`
          : "No account yet"}
      </small>
    </div>
  );
}
function Workspace() {
  const { page, modal: dialog, error, toast } = useApp(),
    { f, p, source, d, add, tz, cloud } = useJournal();
  const [collapsed, collapse] = useState(false);
  const [light, change] = useState(
    matchMedia("(prefers-color-scheme: light)").matches,
  );
  useEffect(() => {
    const q = matchMedia("(prefers-color-scheme: light)"),
      refresh = () => change(q.matches);
    q.addEventListener("change", refresh);
    return () => q.removeEventListener("change", refresh);
  }, []);
  const primary: Page[] = [
    "Dashboard",
    "Calendar",
    "Trades",
    "Strategies",
    "Analytics",
    "Accounts",
    "Settings",
  ];
  const parent: Partial<Record<Page, Page>> = {
    Replay: "Trades",
    "Import & export": "Trades",
    Reports: "Analytics",
    "Risk manager": "Accounts",
  };
  const active = parent[page] || page;
  const title = (r: Page) => (r === "Dashboard" ? "Home" : r);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!dialog && e.ctrlKey && ["n", "k"].includes(e.key.toLowerCase())) {
        e.preventDefault();
        if (e.key.toLowerCase() === "n") add();
        else modal({ kind: "search" });
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [dialog, add]);
  const content: Record<Page, ReactNode> = {
    Dashboard: <Dashboard />,
    Calendar: <Calendar />,
    Trades: <Trades />,
    Analytics: <Analytics />,
    Strategies: <Strategies />,
    Replay: <Replay />,
    Accounts: <Accounts />,
    "Risk manager": <Accounts risk />,
    "Import & export": <Transfer />,
    Reports: <Analytics report />,
    Settings: <Settings />,
  };
  return (
    <div
      className={`shell ${collapsed ? "collapsed" : ""} ${p.theme === "Light" || (p.theme === "System" && light) ? "light" : ""} ${p.privacy === "On" ? "private" : ""}`}
    >
      <aside>
        <div className="brand">
          <svg width="31" height="31" viewBox="0 0 36 36" fill="none">
            <rect width="36" height="36" rx="9" fill="#007c53" />
            <path d="M5 7h26l-2 6H19l-5 16H7l5-16H3z" fill="white" />
            <path d="M21 16h7l-4 13h-7z" fill="#73ffc7" />
          </svg>
          <span>Tnote</span>
        </div>
        <Balance />
        <nav aria-label="Main navigation">
          {primary.map((r) => {
            const Icon = icons[routes.indexOf(r)];
            return (
              <div key={r} className={r === "Settings" ? "bottomNav" : ""}>
                <button
                  className={r === active ? "active" : ""}
                  aria-current={r === active ? "page" : undefined}
                  aria-label={title(r)}
                  title={title(r)}
                  onClick={() => go(r)}
                >
                  <Icon />
                  <span>{title(r)}</span>
                </button>
              </div>
            );
          })}
        </nav>
        <div className="status">
          <Database />
          <span>
            {cloud.status ? "Google Drive" : "Local journal"}
            <small>
              <i />
              {cloud.status?.activity ||
                (cloud.folder?.error
                  ? "Check backup"
                  : cloud.folder?.path
                    ? cloud.folder.pending
                      ? "Backup pending"
                      : "Folder backups on"
                    : "Offline ready")}
            </small>
          </span>
        </div>
      </aside>
      <main>
        <header>
          <div className="row">
            <button
              className="icon"
              aria-label="Toggle navigation"
              onClick={() => collapse(!collapsed)}
            >
              <PanelLeft />
            </button>
            <button
              className="search"
              onClick={() => modal({ kind: "search" })}
            >
              <Search />
              Quick search <kbd>Ctrl K</kbd>
            </button>
          </div>
          <div className="row">
            <Indicator />
            {!!d.accounts.length && (
              <div className="account">
                <Wallet />
                <select
                  aria-label="Global account"
                  value={f.account}
                  onChange={(e) => filter({ account: e.target.value })}
                >
                  {accountChoices(d.accounts).map(([k, v]) => (
                    <option value={k} key={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <ChevronDown />
              </div>
            )}
            <button className="primary" onClick={add}>
              <Plus />
              {source && !source.archived ? "Add trade" : "New account"}
            </button>
          </div>
        </header>
        <article data-page={page}>
          <div className="between pageHead">
            <div>
              <h1>{title(page)}</h1>
              <small>
                {page === "Settings"
                  ? "Manage your preferences, synchronization and backups."
                  : page === "Accounts"
                    ? "Manage trading accounts and cash movements."
                    : page === "Import & export"
                      ? "Bring in your trading history or export your records."
                      : page === "Calendar"
                        ? `Realized P&L · ${source ? source.currency + " · " : ""}${tz}`
                        : `${source ? `${source.kind} · ${source.currency} · ` : ""}${tz}`}
              </small>
            </div>
            {!full.includes(page) && !!source && (
              <div className="row">
                <button onClick={() => modal({ kind: "filters" })}>
                  <CalendarRange />
                  {f.from || f.to
                    ? `${f.from || "Start"} – ${f.to || "Latest"}`
                    : "All time"}
                  <ChevronDown />
                </button>
                <button onClick={() => modal({ kind: "filters" })}>
                  <SlidersHorizontal />
                  Filters {Object.values(f).filter(Boolean).length || ""}
                </button>
                <button
                  title="Reset filters"
                  aria-label="Reset filters"
                  onClick={() => set({ filters: defaults })}
                >
                  <RotateCcw />
                </button>
              </div>
            )}
          </div>
          {error && !dialog && (
            <div role="alert" className="between">
              {error}
              <button onClick={() => set({ error: "" })}>
                <X />
              </button>
            </div>
          )}
          {Object.values(parent).includes(active) && (
            <div className="row subnav">
              {[active, ...routes.filter((r) => parent[r] === active)].map(
                (r) => (
                  <button
                    key={r}
                    className={r === page ? "active" : ""}
                    onClick={() => go(r)}
                  >
                    {r === active ? "Overview" : r}
                  </button>
                ),
              )}
            </div>
          )}
          {content[page]}
        </article>
      </main>
      {dialog?.kind === "trade" ? (
        <TradeForm key={dialog.row.id} row={dialog.row} />
      ) : dialog?.kind === "account" ? (
        <AccountForm row={dialog.row} />
      ) : dialog?.kind === "cash" ? (
        <CashForm row={dialog.row} />
      ) : dialog?.kind === "version" ? (
        <VersionForm row={dialog.row} />
      ) : dialog?.kind === "filters" ? (
        <Filters />
      ) : dialog?.kind === "day" ? (
        <DayForm date={dialog.date} />
      ) : dialog?.kind === "search" ? (
        <SearchDialog />
      ) : null}
      {toast && (
        <div className="toast" role="status">
          <CheckCircle />
          {toast}
        </div>
      )}
    </div>
  );
}
class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div className="empty">
        Unable to display this workspace.
        <button
          onClick={() => {
            localStorage.removeItem(
              useApp.getState().snap?.profile
                ? "cloud-" + useApp.getState().snap!.profile
                : "personal-ui",
            );
            location.reload();
          }}
        >
          Reset view and reload
        </button>
      </div>
    ) : (
      this.props.children
    );
  }
}
function App() {
  const { snap, error } = useApp();
  useEffect(() => {
    localStorage.removeItem("demo-ui");
    run({ op: "load" });
    let deferred = false;
    const refresh = () => {
      const { busy, modal } = useApp.getState();
      if (busy || modal) {
        deferred = true;
        return;
      }
      deferred = false;
      void run({ op: "load" }, false);
    };
    const sub = useApp.subscribe((s) => {
      if (deferred && !s.busy && !s.modal) queueMicrotask(refresh);
    });
    const off = window.tnote.onRefresh(refresh);
    return () => {
      sub();
      off();
    };
  }, []);
  return snap ? (
    <Boundary key={snap.profile}>
      <Workspace />
    </Boundary>
  ) : (
    <div className="empty">
      {error || "Opening your journal…"}
      {error && <button onClick={() => location.reload()}>Retry</button>}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
