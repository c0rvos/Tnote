import { create } from "zustand";
import { useState, useEffect, useRef, type ReactNode } from "react";
import { DateTime } from "luxon";
import { X, ChevronRight, Plus, Inbox } from "lucide-react";
import {
  D,
  local,
  metrics,
  blankAccount,
  blankTrade,
  type Account,
  type Cmd,
  type Snapshot,
  type Trade,
  type Version,
} from "./model";
export const routes = [
  "Dashboard",
  "Calendar",
  "Trades",
  "Analytics",
  "Strategies",
  "Replay",
  "Accounts",
  "Risk manager",
  "Import & export",
  "Reports",
  "Settings",
] as const;
export type Page = (typeof routes)[number];
export const defaults = {
  account: "",
  from: "",
  to: "",
  version: "",
  symbol: "",
  side: "",
  session: "",
  frame: "",
};
type Filters = typeof defaults;
type Modal =
  | { kind: "account"; row: Account }
  | { kind: "trade"; row: Trade }
  | { kind: "version"; row: Version }
  | { kind: "cash"; row: Account }
  | { kind: "day"; date: string }
  | { kind: "filters" | "search" }
  | null;
type State = {
  snap?: Snapshot;
  page: Page;
  filters: Filters;
  modal: Modal;
  toast: string;
  error: string;
  busy: boolean;
  replayTrade: string;
};
export const useApp = create<State>(() => ({
  page: "Dashboard",
  filters: defaults,
  modal: null,
  toast: "",
  error: "",
  busy: false,
  replayTrade: "",
}));
export const set = useApp.setState;
export const modal = (modal: Modal) => set({ modal, error: "" });
const key = (profile: string) => (profile ? `cloud-${profile}` : "personal-ui");
useApp.subscribe((s, p) => {
  if (s.snap && (p.filters !== s.filters || p.page !== s.page))
    localStorage.setItem(
      key(s.snap.profile),
      JSON.stringify({ page: s.page, filters: s.filters }),
    );
});
export function go(page: Page, filters?: Partial<Filters>) {
  set((s) => ({
    page,
    filters: filters ? { ...s.filters, ...filters } : s.filters,
    modal: null,
    error: "",
  }));
  document.querySelector("main")?.scrollTo(0, 0);
}
export function filter(f: Partial<Filters>) {
  set((s) => ({ filters: { ...s.filters, ...f } }));
}
export function fail(error: unknown) {
  set({ error: error instanceof Error ? error.message : String(error) });
}
let timer: number;
export function notify(toast: string) {
  clearTimeout(timer);
  set({ toast });
  timer = window.setTimeout(() => set({ toast: "" }), 5000);
}
export async function run(c: Cmd, close = true) {
  if (useApp.getState().busy) return false;
  set({ busy: true, error: "" });
  try {
    const previous = useApp.getState().snap;
    const res = await window.tnote.run(c, previous?.epoch);
    if (!res.ok) throw Error(res.error);
    if (res.snapshot) {
      const snap = res.snapshot;
      if (!previous || previous.profile !== snap.profile) {
        const ui = JSON.parse(localStorage.getItem(key(snap.profile)) || "{}");
        set({
          snap,
          filters: { ...defaults, ...ui.filters },
          page: routes.includes(ui.page) ? ui.page : "Dashboard",
          modal: null,
          replayTrade: "",
          toast: "",
        });
      } else
        set({
          snap,
          ...(close ? { modal: null } : {}),
          ...(c.op === "restore"
            ? { filters: defaults, page: "Dashboard" as const }
            : {}),
        });
    }
    if (res.message) notify(res.message);
    return true;
  } catch (e) {
    fail(e);
    return false;
  } finally {
    set({ busy: false });
  }
}
export function pref(id: string, value: string) {
  return run({ op: "prefs", rows: [{ id, value }] }, false);
}
export const label = (v?: Version) => (v ? `${v.name} v${v.n}` : "Unassigned");
export const unique = (list: string[]) =>
  [...new Set(list.filter(Boolean))].sort();
export function groupKey(a: Account) {
  return `group:${a.kind}:${a.currency}`;
}
export function accountChoices(accounts: Account[]): [string, string][] {
  const groups = [
    ...new Map(
      accounts.filter((a) => !a.archived).map((a) => [groupKey(a), a]),
    ).values(),
  ];
  return [
    ...groups.map(
      (a, i) =>
        [i ? groupKey(a) : "", `All ${a.kind} · ${a.currency}`] as [
          string,
          string,
        ],
    ),
    ...accounts.map(
      (a) =>
        [
          a.id,
          `${a.name} · ${a.kind} · ${a.currency}${a.archived ? " (archived)" : ""}`,
        ] as [string, string],
    ),
  ];
}
function selectJournal(snap: Snapshot, f: Filters) {
  const { data: d } = snap,
    p = Object.fromEntries(d.prefs.map((r) => [r.id, r.value]));
  const source =
    d.accounts.find(
      (a) => a.id === f.account || (!a.archived && groupKey(a) === f.account),
    ) ||
    d.accounts.find((a) => !a.archived) ||
    d.accounts[0];
  const tz = p.zone || DateTime.local().zoneName!,
    currency = source?.currency || "USD";
  const accounts = d.accounts.filter(
    (a) =>
      a.currency === currency &&
      a.kind === source?.kind &&
      (!f.account || f.account.startsWith("group:")
        ? !a.archived
        : a.id === f.account),
  );
  const ids = new Set(accounts.map((a) => a.id));
  const rows = d.trades.filter((t) => {
    if (!ids.has(t.account)) return false;
    const date =
      f.from || f.to ? local(t.closed || t.opened, tz).toISODate()! : "";
    return (
      (!f.from || date >= f.from) &&
      (!f.to || date <= f.to) &&
      (!f.version || (t.version || "none") === f.version) &&
      (!f.symbol || t.symbol === f.symbol) &&
      (!f.side || t.side === f.side) &&
      (!f.session || t.session === f.session) &&
      (!f.frame || t.frame === f.frame)
    );
  });
  const active = rows.filter((t) => !t.archived);
  const vs = (id: string | null) => d.versions.find((v) => v.id === id);
  const acc = (id: string) => d.accounts.find((a) => a.id === id)!;
  const add = () =>
    source && !source.archived
      ? modal({
          kind: "trade",
          row: {
            ...blankTrade(source.id),
            version: vs(f.version)?.id || null,
            symbol: f.symbol,
          },
        })
      : modal({ kind: "account", row: blankAccount() });
  return {
    d,
    p,
    f,
    source,
    tz,
    currency,
    accounts,
    rows,
    active,
    vs,
    acc,
    add,
    m: metrics(active, tz, d.versions),
    today: DateTime.now().setZone(tz).toISODate()!,
    cloud: snap.cloud,
    profile: snap.profile,
    path: snap.path,
  };
}
let cache:
  | {
      snapshot: Snapshot;
      filters: Filters;
      value: ReturnType<typeof selectJournal>;
    }
  | undefined;
export function useJournal() {
  const snapshot = useApp((s) => s.snap)!,
    filters = useApp((s) => s.filters);
  if (!cache || cache.snapshot !== snapshot || cache.filters !== filters)
    cache = { snapshot, filters, value: selectJournal(snapshot, filters) };
  return cache.value;
}
type Numeric = D | number | string | null | undefined;
export const num = (v: Numeric, n = 2) =>
  v === null || v === undefined || v === "" ? "N/A" : new D(v).toFixed(n);
export const pct = (v: Numeric) =>
  v == null ? "N/A" : num(new D(v).mul(100), 1) + "%";
export const tone = (v: Numeric) =>
  v == null || !+v ? "" : +v > 0 ? "gain" : "loss";
export function money(value: Numeric, currency = "USD", signed = true) {
  if (value == null || value === "") return "N/A";
  const x = new D(value),
    symbol =
      ({ USD: "$", EUR: "€", GBP: "£", JPY: "¥" } as Record<string, string>)[
        currency
      ] || currency + " ";
  const [a, b] = x.abs().toFixed(2).split(".");
  return (
    (x.lt(0) ? "−" : signed && x.gt(0) ? "+" : "") +
    symbol +
    a.replace(/\B(?=(\d{3})+(?!\d))/g, ",") +
    "." +
    b
  );
}
export function Money({
  v,
  c,
  sign = true,
}: {
  v: Numeric;
  c: string;
  sign?: boolean;
}) {
  return (
    <span className={"number " + (sign ? tone(v) : "")}>
      {money(v, c, sign)}
    </span>
  );
}
type FieldProps = {
  title: string;
  value: string;
  onChange: (v: string) => void;
  options?: (string | [string, string])[];
  type?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  wide?: boolean;
};
export function Field({
  title,
  value,
  onChange,
  options,
  type = "text",
  wide,
  ...props
}: FieldProps) {
  const common = {
    ...props,
    value,
    "aria-label": title,
    onChange: (e: { target: { value: string } }) => onChange(e.target.value),
  };
  return (
    <label className={wide ? "wide" : ""}>
      {title}
      {options ? (
        <select {...common}>
          {options.map((o) => {
            const [v, l] = typeof o === "string" ? [o, o] : o;
            return (
              <option key={v} value={v}>
                {l}
              </option>
            );
          })}
        </select>
      ) : type === "area" ? (
        <textarea {...common} />
      ) : (
        <input
          {...common}
          type={type}
          step={type === "datetime-local" ? "any" : undefined}
        />
      )}
    </label>
  );
}
export function useForm<T extends object>(initial: T) {
  const [r, update] = useState(initial);
  const edit = (patch: Partial<T>) => update((x) => ({ ...x, ...patch }));
  const field = (
    k: keyof T,
    title: string,
    props: Partial<FieldProps> = {},
  ) => (
    <Field
      key={String(k)}
      title={title}
      value={String(r[k] ?? "")}
      onChange={(v) => edit({ [k]: v } as Partial<T>)}
      {...props}
    />
  );
  return { r, edit, field };
}
export function Tabs({
  items,
  value,
  change,
}: {
  items: readonly string[];
  value: string;
  change: (x: string) => void;
}) {
  return (
    <div className="tabs">
      {items.map((i) => (
        <button
          type="button"
          key={i}
          aria-pressed={i === value}
          onClick={() => change(i)}
        >
          {i}
        </button>
      ))}
    </div>
  );
}
export function Card({
  title,
  action,
  children,
  cls = "",
}: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  cls?: string;
}) {
  return (
    <section className={"card " + cls}>
      {(title || action) && (
        <div className="between head">
          <h3>{title}</h3>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
export function Empty({
  text = "No matching trades",
  children,
}: {
  text?: string;
  children?: ReactNode;
}) {
  const { add } = useJournal();
  return (
    <div className="empty">
      <Inbox />
      <strong>{text}</strong>
      <div className="row">
        {children || (
          <>
            <button onClick={add}>
              <Plus />
              Add trade
            </button>
            <button onClick={() => set({ filters: defaults })}>
              Reset filters
            </button>
          </>
        )}
      </div>
    </div>
  );
}
export function Link({ to, children }: { to: Page; children: ReactNode }) {
  return (
    <button className="link" onClick={() => go(to)}>
      {children}
      <ChevronRight />
    </button>
  );
}
export function Dialog({
  title,
  children,
  save,
  submit = "Save",
  footer,
}: {
  title: string;
  children: ReactNode;
  save?: () => unknown;
  submit?: string;
  footer?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    error = useApp((s) => s.error),
    busy = useApp((s) => s.busy);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} onCancel={() => modal(null)}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          try {
            save?.();
          } catch (e) {
            fail(e);
          }
        }}
      >
        <div className="between">
          <h2>{title}</h2>
          <button
            type="button"
            aria-label="Close"
            className="icon"
            onClick={() => modal(null)}
          >
            <X />
          </button>
        </div>
        <div className="body stack">{children}</div>
        {error && <div role="alert">{error}</div>}
        {save && (
          <footer className="row">
            {footer}
            <span className="grow" />
            <button type="button" onClick={() => modal(null)}>
              Cancel
            </button>
            <button className="primary" disabled={busy}>
              {submit}
            </button>
          </footer>
        )}
      </form>
    </dialog>
  );
}
export function Pictures({
  images,
  change,
}: {
  images: string[];
  change: (x: string[]) => void;
}) {
  const [large, zoom] = useState("");
  return (
    <>
      <label>
        Screenshots · PNG, JPEG or WebP, up to 5 MB each
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          disabled={images.length >= 6}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            if (file.size > 5000000) return fail("Image is too large");
            const reader = new FileReader();
            reader.onload = () => change([...images, String(reader.result)]);
            reader.readAsDataURL(file);
            e.target.value = "";
          }}
        />
      </label>
      <div className="row wrap">
        {images.map((src, i) => (
          <div key={i}>
            <img
              alt={"Screenshot " + (i + 1)}
              src={src}
              onClick={() => zoom(large === src ? "" : src)}
              className={large === src ? "large" : ""}
            />
            <button
              type="button"
              onClick={() => change(images.filter((_, j) => i !== j))}
            >
              Remove
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
