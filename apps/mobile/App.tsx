import React, {
  useEffect,
  useState,
  useContext,
  createContext,
  type ReactNode,
  useRef,
} from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  Modal,
  ScrollView,
  StyleSheet,
  useColorScheme,
  Image,
  PanResponder,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  Switch,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { DateTime } from "luxon";
import Svg, { Path, Polyline, Rect, Circle } from "react-native-svg";
import {
  customInstrument,
  instrumentOptions,
} from "../../packages/core/instruments";
import {
  views,
  calendarPeriod,
  monthGrid,
  tradeOnDate,
  type CalendarView,
} from "../../packages/core/calendar";
import * as Images from "expo-image-picker";
import { fork, chooseFill } from "./storage";
import {
  columns,
  clean,
  detect,
  parseRows,
  safeCell,
  ohlc,
} from "../../packages/core/transfer";
import { digest } from "../../packages/core/hash";
import { File, Paths } from "expo-file-system";
import * as Picker from "expo-document-picker";
import * as Sharing from "expo-sharing";
import Papa from "papaparse";
import {
  D,
  net,
  metrics,
  performanceShares,
  realizedR,
  flow,
  local,
  id,
  now,
  timestamp,
  blankAccount,
  blankTrade,
  blankVersion,
  type Account,
  type Trade,
  type Version,
  type Data,
  type Stats,
} from "@tnote/core";
import {
  init,
  useStore,
  save,
  settings,
  selectAccount,
  enabled,
  login,
  logout,
  sync,
  config,
  resolve,
  exportLocal,
  restoreLocal,
  copyLocal,
  confirmAction,
  report,
} from "./storage";
const dark = {
  bg: "#000000",
  surface: "#101826",
  line: "#273343",
  sub: "#1a2433",
  ink: "#f6f8fc",
  muted: "#a1adbf",
  teal: "#17dfec",
  pos: "#24e797",
  neg: "#ff6069",
};
const light = {
  bg: "#f1f5f8",
  surface: "#fff",
  line: "#d8dbe6",
  ink: "#171927",
  muted: "#515e71",
  sub: "#e8eff4",
  teal: "#007381",
  pos: "#05764c",
  neg: "#b72f46",
};
const theme = createContext(dark);
const s = StyleSheet.create({
  stack: { gap: 14 },
  row: { flexDirection: "row", gap: 9, alignItems: "center", flexWrap: "wrap" },
  between: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  screen: { flex: 1 },
  pad: { padding: 16, gap: 14, paddingBottom: 48 },
  btn: {
    borderRadius: 8,
    minHeight: 45,
    paddingHorizontal: 15,
    paddingVertical: 11,
    justifyContent: "center",
    alignItems: "center",
  },
  card: { padding: 16, borderRadius: 13, gap: 12 },
  field: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    minHeight: 46,
    fontSize: 16,
  },
  bar: {
    borderTopWidth: 1,
    flexDirection: "row",
    paddingTop: 8,
    paddingBottom: 6,
  },
  tab: {
    alignItems: "center",
    gap: 5,
    flex: 1,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
  },
  cell: {
    width: "14.2857%",
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
  },
  line: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 12 },
});
function T({
  children,
  muted = false,
  big = false,
  color,
  bold = false,
  small = false,
}: {
  children: ReactNode;
  muted?: boolean;
  big?: boolean;
  color?: string;
  bold?: boolean;
  small?: boolean;
}) {
  const c = useContext(theme);
  return (
    <Text
      style={{
        fontSize: big ? 26 : small ? 12 : 15,
        letterSpacing: big ? -0.7 : 0,
        fontWeight: bold || big ? "600" : "400",
        color: color || (muted ? c.muted : c.ink),
        fontVariant: ["tabular-nums"],
        flexShrink: 1,
      }}
    >
      {children}
    </Text>
  );
}
function B({
  children,
  press,
  primary = false,
}: {
  children: ReactNode;
  press: () => unknown;
  primary?: boolean;
}) {
  const c = useContext(theme);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        void Promise.resolve().then(press).catch(report);
      }}
      style={({ pressed }) => [
        s.btn,
        {
          backgroundColor: primary ? c.ink : c.sub,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      <T color={primary ? c.bg : c.ink} bold>
        {children}
      </T>
    </Pressable>
  );
}
function Box({ children, title }: { children: ReactNode; title?: string }) {
  const c = useContext(theme);
  return (
    <View style={[s.card, { backgroundColor: c.surface }]}>
      {title && <T bold>{title}</T>}
      {children}
    </View>
  );
}
function F({
  label,
  value,
  change,
  area = false,
}: {
  label: string;
  value: string;
  change: (v: string) => void;
  area?: boolean;
}) {
  const c = useContext(theme);
  return (
    <View style={{ gap: 7 }}>
      <T muted>{label}</T>
      <TextInput
        accessibilityLabel={label}
        autoCorrect={false}
        autoCapitalize="none"
        value={value}
        multiline={area}
        onChangeText={change}
        style={[
          s.field,
          {
            color: c.ink,
            backgroundColor: c.sub,
            borderColor: c.line,
            minHeight: area ? 100 : 46,
          },
        ]}
      />
    </View>
  );
}
function Options({
  items,
  value,
  change,
  title,
}: {
  items: (string | [string, string])[];
  value: string;
  change: (v: string) => void;
  title?: string;
}) {
  const c = useContext(theme);
  return (
    <View style={{ gap: 7 }}>
      {title && <T muted>{title}</T>}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.row}
      >
        {items.map((item) => {
          const [k, l] = typeof item === "string" ? [item, item] : item;
          return (
            <Pressable
              key={k}
              accessibilityRole="button"
              accessibilityState={{ selected: value === k }}
              onPress={() => change(k)}
              style={[
                s.btn,
                {
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: value === k ? c.teal : c.line,
                  backgroundColor: value === k ? c.sub : c.bg,
                  paddingHorizontal: 12,
                },
              ]}
            >
              <T color={value === k ? c.ink : c.muted} bold>
                {l}
              </T>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
const n = (v: D | null) => v?.toFixed(2) ?? "—";
const percent = (v: D | null) => (v ? v.mul(100).toFixed(1) + "%" : "—");
const amount = (v: D) => `${v.gt(0) ? "+" : ""}${v.toFixed(2)}`;
function Amount({ v, big = false }: { v: D; big?: boolean }) {
  const c = useContext(theme);
  return (
    <T big={big} bold color={v.lt(0) ? c.neg : v.gt(0) ? c.pos : c.ink}>
      {amount(v)}
    </T>
  );
}
function Curve({ lines }: { lines: { name: string; values: number[] }[] }) {
  const c = useContext(theme),
    all = lines.flatMap((x) => x.values),
    max = all.reduce((a, b) => Math.max(a, b), 0),
    min = all.reduce((a, b) => Math.min(a, b), 0);
  const colors = [c.teal, c.pos, "#f0ac52", "#649def", c.neg];
  const length = Math.max(1, ...lines.map((line) => line.values.length));
  if (!all.length) return null;
  return (
    <View>
      <Svg
        width="100%"
        height={155}
        viewBox="0 0 320 155"
        preserveAspectRatio="none"
      >
        {[10, 77, 145].map((y) => (
          <Path key={y} d={`M0 ${y}H320`} stroke={c.line} />
        ))}
        {lines.map(({ values }, i) => (
          <Polyline
            key={i}
            points={[0, ...values]
              .map(
                (x, j) =>
                  `${(j * 318) / length},${145 - ((x - min) * 135) / (max - min || 1)}`,
              )
              .join(" ")}
            fill="none"
            stroke={colors[i]}
            strokeWidth={2.5}
          />
        ))}
      </Svg>
      {lines.map(({ name }, i) => (
        <T key={i} small color={colors[i]}>
          {name}
        </T>
      ))}
    </View>
  );
}
type Editor =
  | { kind: "Trade"; row: Trade }
  | { kind: "Account" | "Cash"; row: Account }
  | { kind: "Strategy"; row: Version }
  | { kind: "Day"; date: string };
function useJournal() {
  const { data, account } = useStore(),
    d = data!,
    p = Object.fromEntries(d.prefs.map((x) => [x.id, x.value])),
    tz = p.zone || DateTime.local().zoneName!;
  const a =
    d.accounts.find((a) => a.id === account) ||
    d.accounts.find((a) => !a.archived) ||
    d.accounts[0];
  const ts = React.useMemo(
    () => d.trades.filter((t) => !t.archived && t.account === a?.id),
    [a, d],
  );
  const m = React.useMemo(() => metrics(ts, tz, d.versions), [ts, tz, d]),
    advanced = p.mode === "Advanced";
  return { d, p, tz, a, ts, m, advanced };
}
const versionLabel = (v: Version) => `${v.name} v${v.n}`;
function InstrumentPicker({
  value,
  change,
  data,
}: {
  value: string;
  change: (symbol: string) => void;
  data: Data;
}) {
  const c = useContext(theme);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const instruments = instrumentOptions(data, value);
  const select = (symbol: string) => {
    change(symbol);
    setOpen(false);
    setAdding(false);
  };
  return (
    <View style={{ gap: 7 }}>
      <T muted>Instrument</T>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Instrument"
        accessibilityValue={{ text: value || "Select an instrument" }}
        accessibilityState={{ expanded: open }}
        onPress={() => {
          setOpen(!open);
          setAdding(false);
        }}
        style={[
          s.between,
          s.field,
          { backgroundColor: c.sub, borderColor: c.line },
        ]}
      >
        <T color={value ? c.ink : c.muted}>{value || "Select an instrument"}</T>
        <T muted>▾</T>
      </Pressable>
      {open && (
        <Box>
          <B
            press={() => {
              setAdding(!adding);
              setDraft("");
            }}
          >
            + Add instrument
          </B>
          {adding ? (
            <View style={{ gap: 7 }}>
              <F label="New symbol" value={draft} change={setDraft} />
              <B
                press={() => {
                  const row = customInstrument(draft);
                  if (
                    instruments.some(({ symbol }) => symbol === row.value) ||
                    save({ op: "prefs", rows: [row] })
                  )
                    select(row.value);
                }}
              >
                Add instrument
              </B>
            </View>
          ) : (
            <ScrollView
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
              style={{ maxHeight: 220 }}
            >
              {instruments.map(({ symbol, label }) => (
                <Pressable
                  key={symbol}
                  accessibilityRole="button"
                  accessibilityState={{ selected: symbol === value }}
                  onPress={() => select(symbol)}
                  style={[s.line, { borderColor: c.line }]}
                >
                  <T
                    bold={symbol === value}
                    color={symbol === value ? c.teal : c.ink}
                  >
                    {label}
                  </T>
                </Pressable>
              ))}
            </ScrollView>
          )}
        </Box>
      )}
    </View>
  );
}

function EditorSheet({ editor, close }: { editor: Editor; close: () => void }) {
  const c = useContext(theme),
    { d, advanced, tz } = useJournal();
  const kind = editor.kind;
  const [original] = useState(() =>
    kind === "Day" ? d.notes.find((x) => x.id === editor.date) : editor.row,
  );
  const [row, update] = useState<any>(
    kind === "Cash"
      ? { kind: "Deposit", amount: "", notes: "" }
      : original || {
          id: kind === "Day" ? editor.date : id(),
          notes: "",
          goal: "",
          images: [],
        },
  );
  const patch = (obj: Record<string, unknown>) => update({ ...row, ...obj });
  const [more, expand] = useState(
      advanced || (kind === "Trade" && !row.closed),
    ),
    [date, setDate] = useState(
      kind === "Trade"
        ? local(row.closed || row.opened, tz).toFormat(
            "yyyy-MM-dd HH:mm:ss.SSS",
          )
        : "",
    );
  const [opened, setOpen] = useState(
    kind === "Trade"
      ? local(row.opened, tz).toFormat("yyyy-MM-dd HH:mm:ss.SSS")
      : "",
  );
  const field = (k: string, label: string, area = false) => (
    <F
      key={k}
      label={label}
      value={row[k] || ""}
      change={(v) => patch({ [k]: v })}
      area={area}
    />
  );
  const opts = (
    k: string,
    title: string,
    items: (string | [string, string])[],
  ) => (
    <Options
      title={title}
      items={items}
      value={row[k] || ""}
      change={(v) => patch({ [k]: v })}
    />
  );
  const [existing] = useState(
    () => kind === "Trade" && d.trades.find((t) => t.id === row.id),
  );
  const version = d.versions.find((v) => v.id === row.version);
  const [next] = useState(() =>
    kind === "Strategy"
      ? Math.max(
          0,
          ...d.versions.filter((v) => v.parent === row.parent).map((v) => v.n),
        ) + 1
      : 0,
  );
  const submit = () => {
    let ok = false;
    if (kind === "Account") {
      ok = save(
        {
          op: "account",
          row: { ...row, currency: row.currency.toUpperCase() },
        },
        d.accounts.some((a) => a.id === row.id) ? original : undefined,
        "accounts",
      );
      if (ok) selectAccount(row.id);
    } else if (kind === "Trade") {
      const closed = row.closed ? timestamp(date, tz) : "";
      const start =
        !existing && !more && closed ? closed : timestamp(opened, tz);
      if (
        existing &&
        existing.closed &&
        ["amount", "basis", "commission", "fee", "swap"].some(
          (k) => row[k] !== Reflect.get(existing, k),
        ) &&
        !row.correction.trim()
      )
        throw Error("Enter a correction reason in Advanced details.");
      ok = save(
        {
          op: "trades",
          rows: [
            {
              ...row,
              opened: start,
              closed,
              symbol: row.symbol.trim().toUpperCase(),
            },
          ],
        },
        existing ? original : undefined,
        "trades",
      );
    } else if (kind === "Strategy") {
      ok = save({
        op: "version",
        row: { ...row, id: id(), n: next, at: now() },
      });
    } else if (kind === "Cash")
      ok = save({
        op: "cash",
        row: { ...row, account: editor.row.id, id: id(), at: now() },
      });
    else {
      if (!original && d.notes.some((n) => n.id === row.id))
        throw Error("This day changed. Reopen the journal to review it.");
      ok = save({ op: "note", row }, original, "notes");
    }
    if (ok) close();
  };
  const pictures = (
    <View style={s.stack}>
      {row.images?.map((uri: string, i: number) => (
        <View key={i}>
          <Image
            source={{ uri }}
            style={{ height: 210 }}
            resizeMode="contain"
          />
          <B
            press={() =>
              confirmAction("Remove screenshot?", () =>
                patch({
                  images: row.images.filter((_: unknown, j: number) => i !== j),
                }),
              )
            }
          >
            Remove
          </B>
        </View>
      ))}
      {row.images?.length < 6 && (
        <B
          press={async () => {
            const result = await Images.launchImageLibraryAsync({
              mediaTypes: ["images"],
              base64: true,
              quality: 0.85,
            });
            if (!result.canceled) {
              const b = result.assets[0].base64;
              if (!b || b.length > 7000000)
                throw Error("Choose a smaller screenshot.");
              patch({ images: [...row.images, `data:image/jpeg;base64,${b}`] });
            }
          }}
        >
          Attach screenshot
        </B>
      )}
    </View>
  );
  return (
    <Modal animationType="slide" onRequestClose={close}>
      <SafeAreaView style={[s.screen, { backgroundColor: c.bg }]}>
        <KeyboardAvoidingView
          style={s.screen}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={[s.between, { padding: 14 }]}>
            <B press={close}>Cancel</B>
            <T bold>{kind === "Day" ? row.id : kind}</T>
            <B primary press={submit}>
              {kind === "Strategy" && next > 1 ? `Save v${next}` : "Save"}
            </B>
          </View>
          <ScrollView
            contentContainerStyle={s.pad}
            keyboardShouldPersistTaps="handled"
          >
            {kind === "Account" ? (
              <>
                {field("name", "Account name")}
                {opts("kind", "Type", ["Live", "Demo", "Prop", "Backtest"])}
                {field("currency", "Currency")}
                {field("initial", "Opening balance")}
                {field("broker", "Broker")}
                <B press={() => expand(!more)}>Risk limits & details</B>
                {more && (
                  <>
                    {field("zone", "Reset timezone")}
                    {field("start", "Start date")}
                    {field("daily", "Daily loss limit")}
                    {field("drawdown", "Drawdown limit")}
                    {opts("mode", "Drawdown basis", ["Static", "Trailing"])}
                    {field("perTrade", "Risk per trade")}
                    {field("openRisk", "Open risk limit")}
                    {field("goal", "Goal")}
                    <B press={() => patch({ archived: !row.archived })}>
                      {row.archived ? "Restore account" : "Archive account"}
                    </B>
                  </>
                )}
              </>
            ) : kind === "Cash" ? (
              <>
                {opts("kind", "Type", ["Deposit", "Withdrawal", "Adjustment"])}
                {field("amount", "Amount · positive for withdrawals")}
                {field("notes", "Reference")}
              </>
            ) : kind === "Day" ? (
              <>
                {field("goal", "Daily goal")}
                {field("notes", "Daily journal", true)}
                {pictures}
              </>
            ) : kind === "Strategy" ? (
              <>
                {field("name", "Strategy name")}
                {field("description", "What is your setup?", true)}
                {field("notes", "Journal", true)}
                {next > 1 && (
                  <T muted>
                    Saving creates version {next}. Previous trades keep their
                    original rules.
                  </T>
                )}
                <B press={() => expand(!more)}>Rules & versions</B>
                {more && (
                  <>
                    {opts("status", "Status", ["Draft", "Active", "Archived"])}
                    {field("scope", "Scope")}
                    {field("plan", "Risk and exit plan", true)}
                    {field("changes", "Changes")}
                    {row.rules.map((r: Version["rules"][number], i: number) => {
                      const change = (delta: object) =>
                        patch({
                          rules: row.rules.map((rule: object, j: number) =>
                            j === i ? { ...r, ...delta } : rule,
                          ),
                        });
                      return (
                        <Box key={i} title={`Condition ${i + 1}`}>
                          <F
                            label="Stage"
                            value={r.stage}
                            change={(stage) => change({ stage })}
                          />
                          <F
                            label="Condition"
                            value={r.label}
                            change={(label) => change({ label })}
                          />
                          <Options
                            items={["AND", "OR"]}
                            value={r.group}
                            change={(group) => change({ group })}
                          />
                          <View style={s.between}>
                            <T>Required</T>
                            <Switch
                              value={r.required}
                              onValueChange={(required) => change({ required })}
                            />
                          </View>
                          <B
                            press={() =>
                              patch({
                                rules: row.rules.filter(
                                  (_: unknown, j: number) => i !== j,
                                ),
                              })
                            }
                          >
                            Remove condition
                          </B>
                        </Box>
                      );
                    })}
                    <B
                      press={() =>
                        patch({
                          rules: [
                            ...row.rules,
                            {
                              stage: "Entry",
                              label: "",
                              required: true,
                              group: "AND",
                            },
                          ],
                        })
                      }
                    >
                      Add condition
                    </B>
                  </>
                )}
              </>
            ) : (
              <>
                {!existing &&
                  opts(
                    "account",
                    "Trading account",
                    d.accounts
                      .filter((x) => !x.archived)
                      .map((a) => [a.id, `${a.name} · ${a.currency}`]),
                  )}
                <InstrumentPicker
                  value={row.symbol}
                  change={(symbol) => patch({ symbol })}
                  data={d}
                />
                {opts("side", "Direction", [
                  ["Long", "Buy"],
                  ["Short", "Sell"],
                ])}
                {field("entry", "Entry price")}
                {!!row.closed && (
                  <>
                    {field("exit", "Exit price")}
                    {field("amount", `Profit or loss · ${row.basis}`)}
                    <F
                      label={`Close date · ${tz}`}
                      value={date}
                      change={setDate}
                    />
                  </>
                )}
                <Options
                  title="Strategy"
                  items={[
                    ["", "Unassigned"],
                    ...d.versions.map(
                      (v) => [v.id, versionLabel(v)] as [string, string],
                    ),
                  ]}
                  value={row.version || ""}
                  change={(v) => patch({ version: v || null, checks: [] })}
                />
                {field("notes", "Notes", true)}
                <B press={() => expand(!more)}>
                  {more ? "Hide details" : "Advanced details"}
                </B>
                {more && (
                  <>
                    <Options
                      title="Status"
                      value={row.closed ? "Closed" : "Open"}
                      items={["Open", "Closed"]}
                      change={(v) => {
                        if ((v === "Closed") === Boolean(row.closed)) return;
                        patch({
                          closed: v === "Closed" ? now() : "",
                          amount: "",
                          exit: "",
                        });
                        setDate(
                          DateTime.now()
                            .setZone(tz)
                            .toFormat("yyyy-MM-dd HH:mm:ss.SSS"),
                        );
                      }}
                    />
                    <F label="Opened" value={opened} change={setOpen} />
                    {field("qty", "Quantity")}
                    {opts("basis", "Amount includes costs?", [
                      ["Gross", "Gross · before costs"],
                      ["Net", "Net · after costs"],
                    ])}
                    <T muted>
                      Use negative amounts for charges. Costs are added only to
                      gross profit.
                    </T>
                    {Object.entries({
                      commission: "Commission",
                      fee: "Fees",
                      swap: "Swap",
                      sl: "Stop loss",
                      tp: "Take profit",
                      risk: "Initial risk",
                      actual: "Actual risk",
                      external: "Fill ID",
                      position: "Position ID",
                      frame: "Timeframe",
                      session: "Session",
                      tags: "Tags",
                      rating: "Rating",
                      plan: "Plan",
                      emotion: "Emotions",
                      review: "Review",
                      mistakes: "Mistakes",
                      correction: "Correction reason",
                    }).map(([k, l]) => field(k, l))}
                    {version?.rules.map((rule, i) => (
                      <Options
                        key={i}
                        title={rule.label}
                        value={row.checks[i] || "Unknown"}
                        items={["Unknown", "Met", "Failed", "N/A"]}
                        change={(v) =>
                          patch({
                            checks: version.rules.map((_, j) =>
                              i === j ? v : row.checks[j] || "Unknown",
                            ),
                          })
                        }
                      />
                    ))}
                    {pictures}
                  </>
                )}
                {existing && (
                  <B
                    press={() =>
                      confirmAction(
                        "Delete this trade? The deletion will sync.",
                        () => {
                          if (
                            save(
                              { op: "remove", id: row.id },
                              original,
                              "trades",
                            )
                          )
                            close();
                        },
                      )
                    }
                  >
                    Delete trade
                  </B>
                )}
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}
function Config() {
  const { p, advanced } = useJournal(),
    { status, user } = useStore();
  return (
    <>
      <Box title="Preferences">
        <Options
          title="Mode"
          items={["Simple", "Advanced"]}
          value={p.mode || "Simple"}
          change={(v) => settings("mode", v)}
        />
        <Options
          title="Appearance"
          items={["System", "Dark", "Light"]}
          value={p.theme || "Dark"}
          change={(v) => settings("theme", v)}
        />
      </Box>
      <Box title="Google Drive · Private sync">
        <T>{user?.email || "On this device"}</T>
        <T muted>Google Drive · {status?.activity || "Local only"}</T>
        {enabled ? (
          <>
            {!user && (
              <B primary press={() => login(true)}>
                Sync this journal with Google Drive
              </B>
            )}
            <B press={() => login()}>
              {user ? "Switch Google account" : "Open a Google journal"}
            </B>
          </>
        ) : (
          <T muted>
            Private sync needs Tnote’s Google OAuth registration. You can still
            share a backup to Drive below.
          </T>
        )}
        {status && (
          <>
            <T>
              {status.pending} pending ·{" "}
              {status.last
                ? new Date(status.last).toLocaleString()
                : "No completed sync yet"}
            </T>
            <View style={s.between}>
              <T>Automatic sync</T>
              <Switch
                value={status.automatic}
                onValueChange={(v) => config("automatic", v ? "on" : "off")}
              />
            </View>
            <View style={s.row}>
              <B press={() => sync()}>Sync now</B>
              <B press={() => sync("backup")}>Back up now</B>
            </View>
            {user && status.last && !status.history.length && (
              <B
                press={() =>
                  confirmAction(
                    `Copy the original device journal into ${user.email} and enable automatic sync?`,
                    () => copyLocal(user.sub),
                  )
                }
              >
                Copy device journal and sync
              </B>
            )}
            {status.conflicts.map((g, i) => (
              <Box key={i} title="Choose a version">
                {g.map((o) => (
                  <View key={o.id}>
                    <T small>
                      {o.entity} · {o.device} · {o.at}
                      {"\n"}
                      {o.value}
                    </T>
                    <B
                      press={() =>
                        confirmAction("Keep this revision?", () =>
                          resolve(o.id, o.heads),
                        )
                      }
                    >
                      Keep this version
                    </B>
                  </View>
                ))}
              </Box>
            ))}
            {status.duplicates.map((g) => (
              <Box key={g[0].id} title="Duplicate broker fill">
                <T>
                  Only the first entry counts toward totals until you choose
                  one.
                </T>
                {g.map((o) => (
                  <View key={o.id}>
                    <T small>{o.value}</T>
                    <B
                      press={() =>
                        confirmAction(
                          "Keep this fill and remove the other copies?",
                          () =>
                            chooseFill(
                              o.id,
                              g.map((x) => x.id),
                            ),
                        )
                      }
                    >
                      Keep this fill
                    </B>
                  </View>
                ))}
              </Box>
            ))}
            {status.forks.map((g) => (
              <Box key={g[0].id} title="Concurrent strategy versions">
                {g.map((v) => (
                  <B
                    key={v.id}
                    press={() =>
                      confirmAction(
                        `${JSON.stringify(v, null, 2)}\nPublish as next version and preserve both originals?`,
                        () => fork(v.id),
                      )
                    }
                  >
                    {versionLabel(v)} · {v.id.slice(0, 8)}
                  </B>
                ))}
              </Box>
            ))}
            {advanced && (
              <>
                <T>
                  Device {status.device} · {status.devices.join(", ")}
                </T>
                <T>
                  Drive usage:{" "}
                  {status.quota
                    ? `${(Number(status.quota.usage) / 1e9).toFixed(2)} GB`
                    : "Unavailable"}{" "}
                  · {status.requests} API requests
                </T>
                <Options
                  title="Backups to keep"
                  items={["3", "7", "14", "30"]}
                  value={String(status.retention)}
                  change={(v) => config("retention", v)}
                />
                {status.backups.map((b) => (
                  <View key={b.id}>
                    <B
                      press={() =>
                        confirmAction(
                          "Revert synced records to this backup?",
                          () => sync("restore", b.id),
                        )
                      }
                    >
                      Restore {new Date(b.createdTime).toLocaleString()}
                    </B>
                    <B
                      press={() =>
                        confirmAction(
                          "Permanently delete this Drive backup? Journal history stays intact.",
                          () => sync("deleteBackup", b.id),
                        )
                      }
                    >
                      Delete backup
                    </B>
                  </View>
                ))}
                {status.logs.map((l, i) => (
                  <T small muted key={i}>
                    {l}
                  </T>
                ))}
                {status.history.map((o) => (
                  <B
                    key={o.id}
                    press={() =>
                      confirmAction(`${o.value}\nRestore this version?`, () =>
                        resolve(o.id, o.heads),
                      )
                    }
                  >
                    {o.entity.split(":")[0]} · {new Date(o.at).toLocaleString()}
                  </B>
                ))}
              </>
            )}
            <B
              press={() =>
                confirmAction(
                  "Sign out? Pending edits stay on this device.",
                  () => logout(),
                )
              }
            >
              Sign out
            </B>
            <B
              press={() =>
                confirmAction(
                  "Revoke Google access? Synced data stays in Drive.",
                  () => logout(true),
                )
              }
            >
              Disconnect Google
            </B>
          </>
        )}
      </Box>
      <Box title="Backup files">
        <T muted>
          Choose Google Drive in the share menu, or save to Files and upload
          from the Drive app. Backup files contain your entries and screenshots
          and are unencrypted.
        </T>
        <B press={exportLocal}>Share backup to Google Drive</B>
        {!user && (
          <B
            press={() =>
              confirmAction(
                "Replace this journal with a local backup? A recovery copy will be kept.",
                restoreLocal,
              )
            }
          >
            Restore backup from Drive or Files
          </B>
        )}
      </Box>
    </>
  );
}
function linesFor(list: Trade[], key: (t: Trade) => string, tz: string) {
  const groups = new Map<string, Trade[]>();
  list.forEach((t) => {
    const k = key(t) || "Unassigned";
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(t);
  });
  return [...groups]
    .map(([label, rows]) => ({ label, m: metrics(rows, tz) }))
    .sort((x, y) => y.m.total.cmp(x.m.total));
}
function Numbers({ m, full }: { m: Stats; full: boolean }) {
  return (
    <>
      <T>
        {m.count} trade{m.count === 1 ? "" : "s"} · {percent(m.win)} wins
      </T>
      <T>
        Profit factor {n(m.pf)} · Drawdown {n(m.dd)}
      </T>
      {full && (
        <>
          <T>
            Expectancy {n(m.expect)} · Mean R {n(m.avgR)} · Recovery{" "}
            {n(m.recovery)}
          </T>
          <T>
            Profitable days {percent(m.consistency)} · Rule adherence{" "}
            {percent(m.adherence)}
          </T>
          <T muted>
            {m.eligible} risk records · {m.met} met, {m.failed} failed,{" "}
            {m.unknown} unknown
          </T>
        </>
      )}
    </>
  );
}
const tabs = ["Home", "Calendar", "Trades", "Strategies", "More"];
const paths = [
  "M3 10L12 3L21 10V21H15V14H9V21H3Z",
  "M3 5H21V21H3ZM3 10H21M7 3V7M17 3V7",
  "M4 3H20V21H4ZM8 3V21M11 8H17M11 12H17",
  "M2 8L12 3L22 8L12 13ZM2 13L12 18L22 13M2 18L12 23L22 18",
  "M4 6H20M4 12H20M4 18H20",
];
function Transfer() {
  const { a, ts, d, advanced } = useJournal();
  const [mode, choose] = useState("Trades"),
    [symbol, setSymbol] = useState(""),
    [frame, change] = useState("5m");
  const [preview, show] = useState<{
    rows: string[][];
    name: string;
    hash: string;
    batch: string;
  }>();
  const [basis, setBasis] = useState("Gross"),
    [sep, decimal] = useState(".");
  const candles = mode === "Candles",
    keys = candles ? ohlc : columns;
  async function read() {
    const result = await Picker.getDocumentAsync({
      copyToCacheDirectory: true,
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    if (!/\.csv$/i.test(asset.name) || (asset.size || 0) > 10000000)
      throw Error("Select a UTF-8 CSV file under 10 MB.");
    const text = await new File(asset.uri).text();
    const parsed = Papa.parse<string[]>(text, { skipEmptyLines: "greedy" });
    if (
      parsed.errors.length ||
      parsed.data.length < 2 ||
      parsed.data.length > 25001
    )
      throw Error("Expected a header and up to 25,000 CSV rows.");
    const m = detect(parsed.data[0], keys);
    setBasis(
      clean(parsed.data[0][m.amount] || "").startsWith("net") ? "Net" : "Gross",
    );
    show({
      rows: parsed.data,
      batch: id(),
      name: asset.name,
      hash: digest(text),
    });
  }
  const mapping = preview ? detect(preview.rows[0], keys) : {};
  const result = React.useMemo(
    () =>
      preview
        ? parseRows(
            preview.rows.slice(1),
            mapping,
            {
              account: a.id,
              currency: a.currency,
              tz: a.zone,
              basis,
              comma: sep === ",",
              batch: preview.batch,
            },
            d.trades,
            candles,
          )
        : null,
    [preview, a, d, basis, sep, candles],
  );
  async function write() {
    const file = new File(Paths.cache, "Tnote-trades.csv");
    file.write(
      "\ufeff" +
        Papa.unparse([
          Array.from(columns),
          ...ts.map((t) =>
            columns.map((k) => safeCell(k === "currency" ? a.currency : t[k])),
          ),
        ]),
    );
    await Sharing.shareAsync(file.uri);
  }
  if (!a) return <T>Create an account before importing.</T>;
  return (
    <>
      <Box title="CSV files">
        {advanced && (
          <Options
            items={["Trades", "Candles"]}
            value={mode}
            change={(v) => {
              show(undefined);
              choose(v);
            }}
          />
        )}
        <T muted>
          Destination: {a.name} · {a.currency} · {a.zone}
        </T>
        {candles ? (
          <>
            <F label="Symbol" value={symbol} change={setSymbol} />
            <F label="Timeframe" value={frame} change={change} />
          </>
        ) : (
          <T muted>
            Use symbol, side, opened, closed, qty and amount columns. Charges
            must be negative.
          </T>
        )}
        <B primary press={read}>
          Choose CSV file
        </B>
        {preview && result && (
          <>
            <T>{preview.name}</T>
            <T small>
              {keys
                .filter((k) => mapping[k] >= 0)
                .map((k) => k + " = " + preview.rows[0][mapping[k]])
                .join(" · ")}
            </T>
            <Options
              title="Decimal separator"
              items={[".", ","]}
              value={sep}
              change={decimal}
            />
            {!candles && (
              <Options
                title="Default profit basis"
                items={["Gross", "Net"]}
                value={basis}
                change={setBasis}
              />
            )}
            <T>
              {result.trades.length + result.bars.length} accepted ·{" "}
              {result.errors.length} rejected
            </T>
            {result.errors.slice(0, 4).map((e) => (
              <T key={e} small>
                {e}
              </T>
            ))}
            {result.trades.slice(0, 5).map((t) => (
              <T key={t.id}>
                {t.symbol} · {t.closed ? amount(net(t)) : "Open"}
              </T>
            ))}
            {(candles
              ? !!result.bars.length && !result.errors.length
              : !!result.trades.length) && (
              <B
                press={() =>
                  confirmAction(`Import to ${a.name}?`, () => {
                    const ok = save(
                      candles
                        ? {
                            op: "feed",
                            row: {
                              symbol: symbol.toUpperCase(),
                              frame,
                              zone: a.zone,
                              name: preview.name,
                              id: id(),
                              bars: result.bars,
                            },
                          }
                        : {
                            op: "trades",
                            rows: result.trades,
                            batch: {
                              id: preview.batch,
                              account: a.id,
                              name: preview.name,
                              at: now(),
                              count: result.trades.length,
                              errors: result.errors,
                              hash: preview.hash,
                              changed: false,
                              rolled: false,
                            },
                          },
                    );
                    if (ok) {
                      show(undefined);
                      Alert.alert("Import complete");
                    }
                  })
                }
              >
                Import valid rows
              </B>
            )}
          </>
        )}
        {!!ts.length && <B press={write}>Export account trades</B>}
      </Box>
      {advanced &&
        d.batches
          .filter((b) => b.account === a.id)
          .map((b) => (
            <Box key={b.id} title={b.name}>
              <T>
                {b.count} trades ·{" "}
                {b.rolled ? "Rolled back" : b.changed ? "Edited" : b.at}
              </T>
              {!b.changed && !b.rolled && (
                <B
                  press={() =>
                    confirmAction("Remove these imported trades?", () =>
                      save({ op: "rollback", id: b.id }),
                    )
                  }
                >
                  Roll back
                </B>
              )}
            </Box>
          ))}
    </>
  );
}
function Replay() {
  const { d } = useJournal(),
    c = useContext(theme);
  const [key, select] = useState(""),
    [count, move] = useState(1),
    [playing, play] = useState(false),
    [speed, rate] = useState("1");
  const feed = d.feeds.find((f) => f.id === key) || d.feeds[0];
  useEffect(() => {
    if (!playing || !feed) return;
    if (count >= feed.bars.length) {
      play(false);
      return;
    }
    const timer = setTimeout(() => move(count + 1), 1000 / +speed);
    return () => clearTimeout(timer);
  }, [count, speed, playing, feed]);
  if (!feed)
    return (
      <T muted>
        Import candles under Trades → CSV files to play back price history.
      </T>
    );
  const values = feed.bars.slice(Math.max(0, count - 48), count),
    last = values.at(-1)!;
  const low = Math.min(...values.map((b) => +b.l)),
    high = Math.max(...values.map((b) => +b.h));
  const y = (v: string) => 210 - ((+v - low) * 200) / (high - low || 1);
  return (
    <Box title="Historical replay">
      <Options
        items={d.feeds.map((f) => [f.id, `${f.symbol} · ${f.frame}`])}
        value={feed.id}
        change={(k) => {
          select(k);
          move(1);
          play(false);
        }}
      />
      <T muted>
        {feed.name} · {last.at}
      </T>
      <Svg viewBox="0 0 320 220" height={220} width="100%">
        {values.map((b, i) => {
          const x = i * 6.5 + 6,
            color = +b.o <= +b.c ? c.pos : c.neg;
          return (
            <React.Fragment key={b.at}>
              <Path d={`M${x} ${y(b.h)}V${y(b.l)}`} stroke={color} />
              <Path
                d={`M${x} ${y(b.o)}V${y(b.c) + 0.1}`}
                strokeWidth={4}
                stroke={color}
              />
            </React.Fragment>
          );
        })}
      </Svg>
      <T>
        {count} / {feed.bars.length} · Close {last.c}
      </T>
      <View style={s.row}>
        <B
          press={() => {
            play(false);
            move(1);
          }}
        >
          Reset
        </B>
        {count < feed.bars.length && (
          <>
            <B press={() => play(!playing)}>{playing ? "Pause" : "Play"}</B>
            <B
              press={() => {
                play(false);
                move(count + 1);
              }}
            >
              Step
            </B>
          </>
        )}
      </View>
      <Options
        title="Speed"
        items={["1", "2", "4"]}
        value={speed}
        change={rate}
      />
    </Box>
  );
}
function PerformanceRings({ m }: { m: Stats }) {
  const c = useContext(theme);
  const shares = performanceShares(m);
  const rings = [
    {
      name: "Net P&L",
      value: amount(m.total),
      ...shares.amount,
    },
    {
      name: "Win rate",
      value: percent(m.win),
      ...shares.trades,
    },
    {
      name: "Profitable days",
      value: percent(m.consistency),
      ...shares.days,
    },
  ];
  return (
    <View style={[s.row, { flexWrap: "nowrap", gap: 7 }]}>
      {rings.map(({ name, value, ratio, loss }) => (
        <View
          key={name}
          style={{
            flex: 1,
            backgroundColor: c.surface,
            borderRadius: 12,
            alignItems: "center",
            paddingVertical: 16,
            gap: 10,
          }}
        >
          <T small bold>
            {name}
          </T>
          <Svg width={60} height={60} viewBox="0 0 64 64">
            <Circle
              cx={32}
              cy={32}
              r={26}
              stroke={c.line}
              strokeWidth={8}
              fill="none"
            />
            {loss > 0 && (
              <Circle
                cx={32}
                cy={32}
                r={26}
                stroke={c.neg}
                strokeWidth={8}
                fill="none"
                transform={`rotate(${(ratio?.toNumber() || 0) * 360 - 90} 32 32)`}
                strokeDasharray={[loss * 52 * Math.PI, 52 * Math.PI]}
              />
            )}
            {ratio?.gt(0) && (
              <Circle
                cx={32}
                cy={32}
                r={26}
                stroke={c.pos}
                strokeWidth={8}
                fill="none"
                transform="rotate(-90 32 32)"
                strokeDasharray={[
                  ratio.toNumber() * 52 * Math.PI,
                  52 * Math.PI,
                ]}
              />
            )}
          </Svg>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={{
              maxWidth: "94%",
              color: c.ink,
              fontWeight: "600",
              fontSize: 16,
            }}
          >
            {value}
          </Text>
        </View>
      ))}
    </View>
  );
}
function PnlCalendar({
  list,
  show,
  add,
  go,
}: {
  list: (rows: Trade[]) => ReactNode;
  show: (e: Editor) => void;
  add: (date: string) => void;
  go: (page: string) => void;
}) {
  const { m, d, tz, a } = useJournal(),
    c = useContext(theme);
  const today = DateTime.now().setZone(tz).toISODate()!;
  const [date, select] = useState(today),
    [mode, setMode] = useState<CalendarView>("Month");
  const p = React.useMemo(() => calendarPeriod(m, date, mode), [date, m, mode]);
  const pan = PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) =>
      Math.abs(g.dx) > 35 && Math.abs(g.dy) < 20,
    onPanResponderRelease: (_, g) => select(p.move(g.dx > 0 ? -1 : 1)),
  });
  const tint = (v?: D | null) =>
    !v || v.isZero() ? c.muted : v.lt(0) ? c.neg : c.pos;
  const day = (key: string) => {
    select(key);
    setMode("Day");
  };
  const note = d.notes.find((x) => x.id === date);
  return (
    <View style={s.stack}>
      <View style={s.between}>
        <T big>Calendar</T>
        {a && !a.archived && mode !== "Day" && (
          <B primary press={() => add(today)}>
            + Trade
          </B>
        )}
      </View>
      <View
        style={[
          s.row,
          {
            flexWrap: "nowrap",
            gap: 0,
            borderBottomWidth: 1,
            borderColor: c.line,
          },
        ]}
      >
        {views.map((v) => (
          <Pressable
            key={v}
            accessibilityRole="tab"
            accessibilityState={{ selected: mode === v }}
            onPress={() => setMode(v)}
            style={{
              flex: 1,
              minHeight: 44,
              alignItems: "center",
              justifyContent: "center",
              borderBottomWidth: 2,
              borderColor: v === mode ? c.pos : "transparent",
            }}
          >
            <T bold color={v === mode ? c.pos : c.muted}>
              {v}
            </T>
          </Pressable>
        ))}
      </View>
      <View style={s.stack} {...pan.panHandlers}>
        <View style={s.between}>
          <Pressable
            accessibilityLabel="Previous period"
            style={s.btn}
            onPress={() => select(p.move(-1))}
          >
            <T big>‹</T>
          </Pressable>
          <Pressable
            accessibilityLabel="Today"
            style={{ alignItems: "center", gap: 4, flex: 1 }}
            onPress={() => select(today)}
          >
            <T bold>{p.label}</T>
            <T small color={c.teal}>
              Today
            </T>
          </Pressable>
          <Pressable
            accessibilityLabel="Next period"
            style={s.btn}
            onPress={() => select(p.move(1))}
          >
            <T big>›</T>
          </Pressable>
        </View>
        <Box>
          <View style={s.between}>
            <View style={{ flex: 1, gap: 6 }}>
              <T muted small>
                Realized P&L · {a?.currency || "—"}
              </T>
              <Amount big v={p.total} />
            </View>
            <T muted>
              {p.trades.length} closed trade{p.trades.length === 1 ? "" : "s"}
            </T>
          </View>
          {mode === "Day" && (
            <View
              style={[
                s.between,
                s.line,
                { borderColor: c.line, paddingBottom: 0 },
              ]}
            >
              <View>
                <T small muted>
                  Profits ({p.wins})
                </T>
                <T bold color={c.pos}>
                  {amount(p.gains)}
                </T>
              </View>
              <View>
                <T small muted>
                  Losses ({p.lossCount})
                </T>
                <T bold color={c.neg}>
                  {amount(p.losses)}
                </T>
              </View>
            </View>
          )}
        </Box>
        {mode === "Year" ? (
          <View style={[s.row, { gap: 0 }]}>
            {Array.from({ length: 12 }, (_, i) => {
              const month = p.start.plus({ months: i }),
                key = month.toISODate()!,
                value = p.months.get(key.slice(0, 7));
              return (
                <Pressable
                  key={key}
                  accessibilityLabel={month.toFormat("MMMM yyyy")}
                  onPress={() => {
                    select(key);
                    setMode("Month");
                  }}
                  style={{ width: "33.333%", padding: 3 }}
                >
                  <View
                    style={{
                      padding: 7,
                      backgroundColor: c.surface,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: today.startsWith(key.slice(0, 7))
                        ? c.teal
                        : c.surface,
                      alignItems: "center",
                      gap: 5,
                    }}
                  >
                    <T small bold>
                      {month.toFormat("MMM")}
                    </T>
                    <Svg width="100%" height={68} viewBox="0 0 70 60">
                      {monthGrid(month).map((k, j) =>
                        k ? (
                          <Rect
                            key={k}
                            x={(j % 7) * 10}
                            y={Math.floor(j / 7) * 10}
                            width={8.5}
                            height={8.5}
                            rx={1}
                            fill={m.days.has(k) ? tint(m.days.get(k)) : c.line}
                          />
                        ) : null,
                      )}
                    </Svg>
                    <T small color={tint(value)}>
                      {value ? amount(value) : "—"}
                    </T>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : mode === "Week" ? (
          <View style={{ gap: 7 }}>
            {Array.from({ length: 7 }, (_, i) => {
              const at = p.start.plus({ days: i }),
                key = at.toISODate()!,
                value = m.days.get(key);
              return (
                <Pressable
                  key={key}
                  onPress={() => day(key)}
                  style={[
                    s.between,
                    {
                      backgroundColor: c.surface,
                      borderRadius: 10,
                      padding: 12,
                      borderWidth: 1,
                      borderColor: key === today ? c.teal : c.surface,
                    },
                  ]}
                >
                  <View style={{ width: 42 }}>
                    <T bold>{at.day}</T>
                    <T small muted>
                      {at.toFormat("ccc")}
                    </T>
                  </View>
                  <View
                    style={{
                      borderLeftWidth: 2,
                      borderColor: tint(value),
                      paddingLeft: 10,
                      flex: 1,
                    }}
                  >
                    <T small muted>
                      P&L
                    </T>
                    <T bold color={tint(value)}>
                      {value ? amount(value) : "—"}
                    </T>
                  </View>
                  <T small muted>
                    Trades: {p.counts.get(key) || 0}
                  </T>
                  <T muted>›</T>
                </Pressable>
              );
            })}
          </View>
        ) : mode === "Month" ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {["M", "T", "W", "T", "F", "S", "S"].map((v, i) => (
              <View key={i} style={[s.cell, { minHeight: 28 }]}>
                <T small muted>
                  {v}
                </T>
              </View>
            ))}
            {monthGrid(p.start).map((k, i) => {
              if (!k) return <View key={i} style={s.cell} />;
              const value = m.days.get(k);
              return (
                <Pressable
                  key={k}
                  accessibilityLabel={`${k}, ${value ? amount(value) : "No trades"}`}
                  style={s.cell}
                  onPress={() => day(k)}
                >
                  <View
                    style={{
                      alignItems: "center",
                      justifyContent: "center",
                      width: "94%",
                      borderRadius: 7,
                      height: 46,
                      borderWidth: 1,
                      borderColor: k === today ? c.teal : c.surface,
                      backgroundColor: value ? tint(value) + "22" : c.surface,
                    }}
                  >
                    <T small bold>
                      {+k.slice(-2)}
                    </T>
                    {value && (
                      <Text
                        adjustsFontSizeToFit
                        numberOfLines={1}
                        style={{
                          color: tint(value),
                          fontSize: 11,
                          maxWidth: "96%",
                        }}
                      >
                        {amount(value)}
                      </Text>
                    )}
                    {d.notes.some((n) => n.id === k) && (
                      <View
                        style={{
                          width: 4,
                          height: 4,
                          backgroundColor: c.teal,
                          borderRadius: 2,
                        }}
                      />
                    )}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : (
          <>
            <B primary press={() => add(date)}>
              {a && !a.archived ? "+  Add trade manually" : "Create account"}
            </B>
            {a && <B press={() => go("CSV files")}>Import trades</B>}
            <Box title={`Activity on ${p.at.toFormat("MMM d")}`}>
              {p.trades.length ? (
                list(p.trades)
              ) : (
                <T muted>No closed trades for this day.</T>
              )}
              {note?.notes && <T>{note.notes}</T>}
              <B press={() => show({ kind: "Day", date })}>
                {note ? "Edit daily journal" : "Write daily journal"}
              </B>
            </Box>
          </>
        )}
      </View>
      {mode !== "Day" && (
        <Box title="Quick stats">
          {(
            [
              ["Daily average P&L", p.avg],
              ["Highest daily P&L", p.high],
              ["Lowest daily P&L", p.low],
            ] as const
          ).map(([k, v]) => (
            <View style={s.between} key={k}>
              <T muted>{k}</T>
              <T bold color={tint(v)}>
                {v ? amount(v) : "—"}
              </T>
            </View>
          ))}
          <View style={s.between}>
            <T muted>Trading days</T>
            <T bold>{p.counts.size}</T>
          </View>
          <Pressable
            style={[
              s.line,
              { borderColor: c.line, alignItems: "center", paddingBottom: 2 },
            ]}
            onPress={() => go("Analytics")}
          >
            <T color={c.teal} bold>
              All-time analytics →
            </T>
          </Pressable>
        </Box>
      )}
    </View>
  );
}
function Screens() {
  const { d, a, tz, ts, m, p, advanced } = useJournal(),
    { user, status } = useStore(),
    c = useContext(theme);
  const [page, go] = useState("Home"),
    [editor, show] = useState<Editor | null>(null),
    [skip, proceed] = useState(false);
  const [q, find] = useState(""),
    [side, filter] = useState("All"),
    [selected, choose] = useState<string[]>([]),
    [dim, group] = useState("Strategy"),
    [metric, rank] = useState("Profit");
  const [picker, pick] = useState(false);
  const content = useRef<ScrollView>(null);
  useEffect(() => content.current?.scrollTo({ y: 0, animated: false }), [page]);
  const create = () => show({ kind: "Account", row: blankAccount() });
  const add = () =>
    a && !a.archived
      ? show({
          kind: "Trade",
          row: { ...blankTrade(a.id), basis: advanced ? "Gross" : "Net" },
        })
      : create();
  const list = (trades: Trade[]) =>
    trades.map((t) => (
      <Pressable
        key={t.id}
        accessibilityRole="button"
        onPress={() => show({ kind: "Trade", row: t })}
        style={[s.between, s.line, { borderColor: c.line }]}
      >
        <View style={{ flex: 1 }}>
          <T bold>
            {t.symbol} · {t.side === "Long" ? "Buy" : "Sell"}
          </T>
          <T muted small>
            {local(t.closed || t.opened, tz).toFormat("MMM d, yyyy HH:mm")} ·{" "}
            {d.versions.find((v) => v.id === t.version)?.name || "Unassigned"}
          </T>
        </View>
        {t.closed ? <Amount v={net(t)} /> : <T>Open</T>}
      </Pressable>
    ));
  const strategies = d.versions.map((v) => ({
    v,
    m: metrics(
      m.trades.filter((t) => t.version === v.id),
      tz,
      d.versions,
    ),
  }));
  const top = strategies
    .filter((x) => x.m.count)
    .sort((x, y) => y.m.total.cmp(x.m.total))[0];
  const compared = strategies.filter((x) => selected.includes(x.v.id));
  const stat = (x: Stats) =>
    (
      ({
        Profit: x.total,
        "Win rate": x.win,
        Drawdown: x.dd.neg(),
        Consistency: x.consistency,
        "Avg R": x.avgR,
        Expectancy: x.expect,
        Recovery: x.recovery,
        "Profit factor": x.pf,
        Trades: new D(x.count),
        Adherence: x.adherence,
      }) as Record<string, D | null>
    )[metric];
  const overview = () =>
    !m.count ? (
      <Box title="Start with your first closed trade">
        <T muted>Your profit and win rate will appear here.</T>
        <B primary press={add}>
          Add trade
        </B>
        {list(ts.filter((x) => !x.closed))}
        <B press={() => go("CSV files")}>Import trades</B>
      </Box>
    ) : (
      <>
        <Box title={`Total profit or loss · ${a.currency}`}>
          <Amount v={m.total} big />
          {!advanced && (
            <T muted>
              {percent(m.win)} win rate · {m.count} closed trade
              {m.count === 1 ? "" : "s"}
            </T>
          )}
          <Curve
            lines={[
              {
                name: "Realized trading P&L",
                values: m.series.map((x) => x.total.toNumber()),
              },
            ]}
          />
          {advanced && <Numbers m={m} full />}
        </Box>
        {top && (
          <Box title="Highest historical profit">
            <T>
              {versionLabel(top.v)} · {top.m.count} trades
            </T>
            <Amount v={top.m.total} />
          </Box>
        )}
        <Box title="Recent trades">
          {list(m.trades.slice(-5).reverse())}
          <B press={() => go("Trades")}>View all trades</B>
        </Box>
      </>
    );
  const ready = !!a || skip;
  return (
    <SafeAreaView style={[s.screen, { backgroundColor: c.bg }]}>
      <StatusBar style={c === dark ? "light" : "dark"} />
      <ScrollView
        ref={content}
        contentContainerStyle={s.pad}
        keyboardShouldPersistTaps="handled"
      >
        <View style={s.between}>
          <View style={s.row}>
            <Image
              source={require("./icon.png")}
              style={{ height: 28, width: 28, borderRadius: 8 }}
            />
            <T bold>Tnote</T>
          </View>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              flexShrink: 1,
            }}
          >
            <Pressable
              accessibilityLabel={status?.activity || "Local journal"}
              style={{ minHeight: 44, justifyContent: "center" }}
              onPress={() => go("Settings")}
            >
              <T color={c.teal} small>
                {status ? `☁ ${status.pending || ""}` : "● Local"}
              </T>
            </Pressable>
            {a && (
              <Pressable
                accessibilityLabel="Select account"
                style={{
                  minHeight: 44,
                  justifyContent: "center",
                  flexShrink: 1,
                }}
                onPress={() => pick(!picker)}
              >
                <Text
                  numberOfLines={1}
                  style={{ fontWeight: "600", fontSize: 14, color: c.ink }}
                >
                  {a.name} ▾
                </Text>
              </Pressable>
            )}
          </View>
        </View>
        {a && picker && (
          <Box title="Trading accounts">
            <Options
              items={d.accounts.map((x) => [
                x.id,
                `${x.name} · ${x.kind} · ${x.currency}`,
              ])}
              value={a.id}
              change={(id) => {
                selectAccount(id);
                pick(false);
              }}
            />
            <B
              press={() => {
                go("Accounts");
                pick(false);
              }}
            >
              Manage accounts
            </B>
          </Box>
        )}
        {page !== "Calendar" && (a || page !== "Home" || skip) && (
          <View style={s.between}>
            <T big>{page}</T>
            {a && ["Home", "Trades"].includes(page) && (
              <B primary press={add}>
                + Trade
              </B>
            )}
          </View>
        )}
        {status &&
          [
            "Conflict detected",
            "Storage full",
            "Authentication required",
            "Synchronization failed",
          ].includes(status.activity) && (
            <B press={() => go("Settings")}>{status.activity}</B>
          )}
        {page === "Home" ? (
          !ready ? (
            <View style={{ gap: 16, paddingTop: 24 }}>
              <T big>Welcome to Tnote</T>
              <T muted>
                Start with a trading account. You can enter trades by hand or
                import your broker history.
              </T>
              <Box title="Your trading journal">
                {[
                  "Set your account currency and balance",
                  "Log trades and attach screenshots",
                  "Review daily P&L and compare strategies",
                ].map((x, i) => (
                  <View style={s.row} key={x}>
                    <T bold color={c.teal}>
                      0{i + 1}
                    </T>
                    <T>{x}</T>
                  </View>
                ))}
              </Box>
              {enabled && !user && (
                <B primary press={() => login(true)}>
                  Connect Google Drive
                </B>
              )}
              {!user && (
                <B primary press={create}>
                  Continue locally
                </B>
              )}
              {user && (
                <B primary press={create}>
                  Create account
                </B>
              )}
              <Pressable style={s.btn} onPress={() => proceed(true)}>
                <T color={c.teal}>Skip introduction</T>
              </Pressable>
            </View>
          ) : a ? (
            overview()
          ) : (
            <B primary press={create}>
              Create account
            </B>
          )
        ) : page === "Calendar" ? (
          <PnlCalendar
            list={list}
            go={go}
            show={show}
            add={(date) =>
              a && !a.archived
                ? show({
                    kind: "Trade",
                    row: {
                      ...tradeOnDate(a.id, date, tz),
                      basis: advanced ? "Gross" : "Net",
                    },
                  })
                : create()
            }
          />
        ) : page === "CSV files" ? (
          <Transfer key={a?.id} />
        ) : page === "Replay" ? (
          <Replay />
        ) : page === "Trades" ? (
          <>
            {a && (
              <View style={s.row}>
                <B press={() => go("CSV files")}>CSV files</B>
                {advanced && <B press={() => go("Replay")}>Replay</B>}
              </View>
            )}
            <F label="Search history" value={q} change={find} />
            <Options
              value={side}
              items={["All", "Long", "Short", "Open", "Unassigned"]}
              change={filter}
            />
            <Box>
              {list(
                ts
                  .filter(
                    (t) =>
                      (side === "All" ||
                        t.side === side ||
                        (side === "Open" && !t.closed) ||
                        (side === "Unassigned" && !t.version)) &&
                      [t.symbol, t.notes, t.tags, t.session]
                        .join(" ")
                        .toLowerCase()
                        .includes(q.toLowerCase()),
                  )
                  .sort((x, y) =>
                    (y.closed || y.opened).localeCompare(x.closed || x.opened),
                  ),
              )}
              <B press={add}>{a ? "Add trade" : "Create account"}</B>
            </Box>
          </>
        ) : page === "Strategies" ? (
          <>
            <B
              primary
              press={() => show({ kind: "Strategy", row: blankVersion() })}
            >
              New strategy
            </B>
            <Options
              title="Rank by"
              items={[
                "Profit",
                "Win rate",
                "Drawdown",
                "Consistency",
                "Avg R",
                "Expectancy",
                "Recovery",
                "Profit factor",
                "Trades",
                "Adherence",
              ]}
              value={metric}
              change={rank}
            />
            {compared.length >= 2 && (
              <Box title="Historical comparison">
                <Curve
                  lines={compared.map(({ v, m }) => ({
                    name: versionLabel(v),
                    values: m.series.map((x) => x.total.toNumber()),
                  }))}
                />
                <T muted>
                  By trade number. Smaller drawdowns mean less decline from a
                  prior peak.
                </T>
              </Box>
            )}
            {strategies
              .sort((x, y) => {
                const a = x.m.count ? stat(x.m) : null,
                  b = y.m.count ? stat(y.m) : null;
                return a && b ? b.cmp(a) : a ? -1 : b ? 1 : 0;
              })
              .map(({ v, m }) => (
                <Box key={v.id} title={`${versionLabel(v)} · ${v.status}`}>
                  {m.count ? (
                    <>
                      <Amount v={m.total} />
                      <Numbers
                        m={m}
                        full={advanced || selected.includes(v.id)}
                      />
                      {selected.includes(v.id) && (
                        <>
                          <T>
                            Highest net session:{" "}
                            {linesFor(m.trades, (t) => t.session, tz)[0]?.label}
                          </T>
                          <T>
                            Highest net instrument:{" "}
                            {linesFor(m.trades, (t) => t.symbol, tz)[0]?.label}
                          </T>
                          {v.rules.map((r, i) => (
                            <T key={i}>
                              {r.label} ·{" "}
                              {["Met", "Failed", "Unknown"]
                                .map(
                                  (k) =>
                                    `${k} ${m.trades.filter((t) => (t.checks[i] || "Unknown") === k).length}`,
                                )
                                .join(" / ")}
                            </T>
                          ))}
                        </>
                      )}
                    </>
                  ) : (
                    <T muted>No closed trades yet</T>
                  )}
                  <View style={s.row}>
                    <B press={() => show({ kind: "Strategy", row: v })}>
                      Details
                    </B>
                    <B
                      primary={selected.includes(v.id)}
                      press={() => {
                        if (!selected.includes(v.id) && selected.length >= 5)
                          throw Error("Select up to five versions.");
                        choose(
                          selected.includes(v.id)
                            ? selected.filter((x) => x !== v.id)
                            : [...selected, v.id],
                        );
                      }}
                    >
                      {selected.includes(v.id) ? "Selected" : "Compare"}
                    </B>
                  </View>
                </Box>
              ))}
          </>
        ) : page === "Analytics" ? (
          <>
            <PerformanceRings m={m} />
            {m.count ? (
              <Box title="Performance">
                <Numbers m={m} full />
              </Box>
            ) : (
              <B press={add}>Record your first trade</B>
            )}
            <Options
              items={["Strategy", "Instrument", "Session", "Direction"]}
              value={dim}
              change={group}
            />
            {linesFor(
              m.trades,
              (t) =>
                dim === "Strategy"
                  ? d.versions.find((v) => v.id === t.version)?.name || ""
                  : dim === "Instrument"
                    ? t.symbol
                    : dim === "Session"
                      ? t.session
                      : t.side,
              tz,
            ).map((x) => (
              <Box key={x.label} title={x.label}>
                <Amount v={x.m.total} />
                <Numbers m={x.m} full={advanced} />
              </Box>
            ))}
          </>
        ) : page === "Accounts" || page === "Risk manager" ? (
          <>
            <B primary press={create}>
              New account
            </B>
            {d.accounts.map((a) => {
              const rows = d.trades.filter(
                  (t) => !t.archived && t.account === a.id,
                ),
                m = metrics(rows, a.zone),
                cash = d.cash
                  .filter((x) => x.account === a.id)
                  .reduce((s, x) => s.plus(flow(x)), new D(0)),
                balance = m.total.plus(a.initial).plus(cash);
              const today =
                m.days.get(DateTime.now().setZone(a.zone).toISODate()!) ||
                new D(0);
              return (
                <Box
                  title={`${a.name} · ${a.kind} · ${a.currency}${a.archived ? " · Archived" : ""}`}
                  key={a.id}
                >
                  <T big>{n(balance)}</T>
                  <T>
                    Trading {amount(m.total)} · Cash {amount(cash)}
                  </T>
                  {page === "Risk manager" && (
                    <>
                      <T>
                        Max drawdown: {n(m.dd)} · Today {amount(today)}
                      </T>
                      <T>
                        Daily headroom:{" "}
                        {a.daily ? n(today.plus(a.daily)) : "No limit"}
                      </T>
                      <T>
                        Drawdown headroom:{" "}
                        {a.drawdown
                          ? n(
                              m.total
                                .plus(a.drawdown)
                                .minus(a.mode === "Trailing" ? m.peak : 0),
                            )
                          : "No limit"}
                      </T>
                      <T>
                        Open risk:{" "}
                        {n(
                          rows
                            .filter((x) => !x.closed)
                            .reduce((v, x) => v.plus(x.risk || 0), new D(0)),
                        )}{" "}
                        / {a.openRisk || "No limit"}
                      </T>
                      <T muted>
                        Realized P&L only. Missing risk values excluded.
                      </T>
                    </>
                  )}
                  <View style={s.row}>
                    <B press={() => show({ kind: "Account", row: a })}>
                      Edit account
                    </B>
                    <B press={() => show({ kind: "Cash", row: a })}>
                      Cash movement
                    </B>
                  </View>
                </Box>
              );
            })}
          </>
        ) : page === "Settings" ? (
          <Config />
        ) : (
          <Box>
            {[
              "Analytics",
              "Accounts",
              "Risk manager",
              ...(a ? ["CSV files"] : []),
              "Settings",
            ].map((x) => (
              <Pressable
                key={x}
                accessibilityLabel={x}
                accessibilityRole="button"
                onPress={() => go(x)}
                style={[
                  s.between,
                  {
                    minHeight: 44,
                    borderColor: c.line,
                    borderBottomWidth: StyleSheet.hairlineWidth,
                  },
                ]}
              >
                <T bold>{x}</T>
                <T color={c.teal}>›</T>
              </Pressable>
            ))}
          </Box>
        )}
      </ScrollView>
      <View
        style={[
          s.bar,
          { borderColor: c.line, backgroundColor: c.bg, paddingHorizontal: 4 },
        ]}
      >
        {tabs.map((tab, i) => {
          const active =
            tab === page || (tab === "More" && !tabs.includes(page));
          const color = active ? c.teal : c.muted;
          return (
            <Pressable
              accessibilityRole="tab"
              key={tab}
              onPress={() => {
                pick(false);
                go(tab);
              }}
              accessibilityState={{ selected: active }}
              style={[
                s.tab,
                {
                  backgroundColor: active ? c.surface : c.bg,
                  borderColor: active ? c.teal : "transparent",
                },
              ]}
            >
              <Svg width={22} height={22} viewBox="0 0 24 24">
                <Path
                  stroke={color}
                  strokeWidth={1.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                  d={paths[i]}
                />
              </Svg>
              <T small bold color={color}>
                {tab}
              </T>
            </Pressable>
          );
        })}
      </View>
      {editor && <EditorSheet editor={editor} close={() => show(null)} />}
    </SafeAreaView>
  );
}
export default function App() {
  const { data, error, user } = useStore(),
    system = useColorScheme();
  useEffect(init, []);
  const selected = data?.prefs.find((r) => r.id === "theme")?.value || "Dark";
  const color =
    selected === "Light" || (selected === "System" && system === "light")
      ? light
      : dark;
  return (
    <SafeAreaProvider>
      <theme.Provider value={color}>
        {error ? (
          <SafeAreaView
            style={[s.screen, s.pad, { backgroundColor: color.bg }]}
          >
            <T>{error}</T>
          </SafeAreaView>
        ) : data ? (
          <Screens key={user?.sub || "local"} />
        ) : (
          <View
            style={[
              s.screen,
              { backgroundColor: color.bg, justifyContent: "center" },
            ]}
          >
            <ActivityIndicator color={color.teal} />
          </View>
        )}
      </theme.Provider>
    </SafeAreaProvider>
  );
}
