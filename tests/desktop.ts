import { _electron, type Page } from "playwright";
import { mkdtempSync, rmSync, mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readdirSync } from "node:fs";
import assert from "node:assert/strict";
const dir = mkdtempSync(join(tmpdir(), "tnote-ui-"));
mkdirSync("test-results", { recursive: true });
const errors: string[] = [];
async function launch() {
  const app = await _electron.launch({
    args: ["."],
    env: { ...process.env, TNOTE_TEST: dir },
    timeout: 20000,
  });
  const page = await app.firstWindow();
  page.setDefaultTimeout(5500);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") console.error(msg.text());
  });
  return { page, app };
}
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true }).first().click();
const text = (p: Page, s: string) =>
  p.getByText(s, { exact: false }).first().waitFor();
const shot = (p: Page, name: string) =>
  p.screenshot({ path: `test-results/${name}.png` });
let { page: p, app } = await launch();
try {
  await text(p, "Welcome to Tnote");
  assert.equal(await p.locator("aside nav button").count(), 7);
  assert.equal(await p.getByText(/Explore demo|Fictional demo/).count(), 0);
  await shot(p, "welcome");
  assert.equal(
    await p.evaluate(() => typeof (window as any).require),
    "undefined",
  );
  assert.equal(
    await p.evaluate(
      async () => (await window.tnote.run({ op: "sql" } as any)).ok,
    ),
    false,
  );
  await button(p, "Create account");
  await p.getByLabel("Account name").fill("Synthetic");
  await p.locator("dialog button.primary").click();
  await button(p, "Add trade");
  const instrument = () => p.getByLabel("Instrument", { exact: true });
  assert.equal(await instrument().inputValue(), "");
  await instrument().selectOption({ label: "EURUSD · Forex" });
  await instrument().selectOption({ label: "+ Add instrument" });
  await p.getByLabel("New symbol", { exact: true }).fill(" test ");
  await button(p, "Add instrument");
  await instrument()
    .getByRole("option", { name: "TEST", exact: true })
    .waitFor({ state: "attached" });
  await button(p, "Advanced details");
  await p.getByLabel("P&L basis", { exact: true }).selectOption("Gross");
  await p.getByLabel("Gross P&L · USD").fill("100.10");
  await p.getByLabel("Commission", { exact: true }).fill("-0.1");
  await button(p, "Save trade");
  await text(p, "+$100.00");
  await button(p, "Calendar");
  await p.locator(".calendar .cell.gain").first().waitFor();
  for (const view of ["Month", "Week", "Year", "Day"]) {
    await button(p, view);
    await p
      .locator(".pnlCalendar")
      .getByText("+$100.00", { exact: true })
      .first()
      .waitFor();
    await shot(p, `desktop-${view}`);
  }
  await p.getByLabel("Date", { exact: true }).fill("2024-02-29");
  await button(p, "Add trade manually");
  assert.equal(
    await p.locator('dialog [type="date"]').inputValue(),
    "2024-02-29",
  );
  await button(p, "Cancel");
  await button(p, "Year");
  await button(p, "February 2024");
  await button(p, "2024-02-29");
  await text(p, "Activity on Feb 29");
  await button(p, "Daily journal");
  await button(p, "Cancel");
  await button(p, "Hide financial values");
  await p.locator(".shell.private").waitFor();
  await button(p, "Show financial values");
  await p.locator(".shell:not(.private)").waitFor();
  await button(p, "Trades");
  await p.getByText("TEST", { exact: true }).first().click();
  await button(p, "Advanced details");
  await button(p, "Review");
  await p.getByLabel("Notes", { exact: true }).fill("Restart check");
  await button(p, "Save changes");
  await p.locator("dialog").waitFor({ state: "hidden" });
  await app.close();
  ({ page: p, app } = await launch());
  await p.getByText("TEST", { exact: true }).first().click();
  await button(p, "Advanced details");
  await button(p, "Review");
  assert.equal(
    await p.getByLabel("Notes", { exact: true }).inputValue(),
    "Restart check",
  );
  await button(p, "Cancel");
  await app.evaluate(({ dialog }, dir) => {
    dialog.showSaveDialog = (async (
      _w: unknown,
      opts: { defaultPath: string },
    ) => ({
      canceled: false,
      filePath: `${dir}/test.${opts.defaultPath.split(".").pop()}`,
    })) as any;
    dialog.showOpenDialog = (async (
      _win: unknown,
      options: { properties?: string[] },
    ) => ({
      canceled: false,
      filePaths: [
        options.properties?.includes("openDirectory")
          ? dir
          : `${dir}/test.tnote`,
      ],
    })) as any;
  }, dir);
  await button(p, "Settings");
  await button(p, "Choose Google Drive folder");
  await text(p, "Automatic folder backups on");
  const folder = readdirSync(dir).find((name) =>
    name.startsWith("Tnote backups "),
  );
  assert.ok(folder);
  assert.ok(
    readdirSync(join(dir, folder)).some((name) => name.endsWith(".tnote")),
  );
  p.once("dialog", (d) => d.accept());
  await button(p, "Stop folder backups");
  await text(p, "Folder backups stopped");
  await button(p, "Create backup");
  await text(p, "test.tnote");
  await button(p, "Analytics");
  await shot(p, "desktop-analytics");
  await button(p, "Reports");
  await button(p, "Export PDF");
  await text(p, "test.pdf");
  assert.equal(
    readFileSync(join(dir, "test.pdf")).subarray(0, 4).toString(),
    "%PDF",
  );
  await button(p, "Trades");
  await button(p, "Import & export");
  await button(p, "Export");
  await button(p, "XLSX");
  await text(p, "test.xlsx");
  await p.locator(".tabs button").filter({ hasText: "Trades" }).first().click();
  await p.getByLabel("Choose file").setInputFiles(join(dir, "test.xlsx"));
  await text(p, "Duplicate fill");
  await p.getByLabel("Choose file").setInputFiles({
    name: "fixture.html",
    mimeType: "text/html",
    buffer: Buffer.from(
      "<script>document.body.remove()</script><table><tr><th>Item</th><th>Type</th><th>Lots</th><th>Open Time</th><th>Close Time</th><th>Profit</th></tr><tr><td>Sample</td><td>Buy</td><td>1</td><td>2026.01.01 10:00</td><td>2026.01.01 10:05</td><td>100</td></tr></table>",
    ),
  });
  await text(p, "1 valid");
  await button(p, "Home");
  await button(p, "Filters 1");
  await p.getByLabel("Through").fill("2020-01-01");
  await button(p, "Apply filters");
  await text(p, "No realized performance yet");
  await button(p, "Reset filters");
  await text(p, "+$100.00");
  await button(p, "Trades");
  await button(p, "Import & export");
  const file = {
    name: "synthetic.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "symbol,side,opened,closed,qty,amount,external\nXYZ,Buy,2026-01-01T00:00:00Z,2026-01-01T01:00:00Z,1,-50,F1",
    ),
  };
  await p.getByLabel("Choose file").setInputFiles(file);
  await text(p, "1 valid");
  await button(p, "Import valid rows");
  await text(p, "XYZ");
  await button(p, "Import & export");
  await p.getByLabel("Choose file").setInputFiles(file);
  await text(p, "Duplicate fill");
  await button(p, "Candles");
  await p.getByLabel("Symbol", { exact: true }).fill("XYZ");
  await p.getByLabel("Choose file").setInputFiles({
    ...file,
    buffer: Buffer.from(
      "time,open,high,low,close\n2026-01-01 00:00,1,3,1,2\n2026-01-01 00:05,2,4,1,3",
    ),
  });
  await button(p, "Import valid rows");
  await text(p, "1 / 2");
  await button(p, "Step");
  await text(p, "2 / 2");
  await button(p, "Home");
  await text(p, "Cumulative P&L");
  await p.evaluate(() => document.fonts.ready);
  await shot(p, "dashboard");
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(1024, 768),
  );
  for (const route of [
    "Calendar",
    "Trades",
    "Replay",
    "Import & export",
    "Accounts",
    "Risk manager",
    "Analytics",
    "Reports",
    "Strategies",
    "Settings",
    "Home",
  ]) {
    await button(p, route);
    await p
      .getByRole("heading", { name: route, exact: true })
      .first()
      .waitFor();
    assert.equal(
      await p.locator("main").evaluate((el) => el.scrollWidth > el.clientWidth),
      false,
      route + " overflow",
    );
    if (route === "Strategies") {
      for (const name of ["Test One", "Test Two"]) {
        await button(p, "New strategy");
        await p.getByLabel("Strategy name").fill(name);
        await p.locator("dialog button.primary").click();
        await text(p, name + " v1");
      }
      await shot(p, "strategies");
      await p.getByLabel("Compare Test One v1").check();
      await p.getByLabel("Compare Test Two v1").check();
      await button(p, "Compare (2)");
      await text(p, "Comparison by trade number");
    }
  }
  await shot(p, "small");
  await button(p, "Settings");
  await p.getByLabel("Appearance", { exact: true }).selectOption("Light");
  await button(p, "Save preferences");
  await p.locator(".shell.light").waitFor();
  await button(p, "Calendar");
  await shot(p, "desktop-light");
  await button(p, "Settings");
  await p.getByLabel("Interface", { exact: true }).selectOption("Advanced");
  await p.getByLabel("Appearance", { exact: true }).selectOption("Dark");
  await button(p, "Save preferences");
  await p.locator(".shell:not(.light)").waitFor();
  await button(p, "Home");
  await button(p, "Add trade");
  await p.getByLabel("P&L basis", { exact: true }).waitFor();
  await button(p, "Cancel");
  await button(p, "Settings");
  p.once("dialog", (d) => d.accept());
  await button(p, "Restore backup");
  await text(p, "Previous workspace saved");
  await text(p, "+$100.00");
  await button(p, "Trades");
  assert.equal(await p.locator("tbody tr").count(), 1);
  p.once("dialog", (d) => d.accept());
  await p.getByText("TEST", { exact: true }).first().click();
  await button(p, "Delete trade");
  await text(p, "No matching trades");
  await button(p, "Home");
  await text(p, "No realized performance yet");
  await button(p, "Add trade");
  await instrument().selectOption({ label: "TEST" });
  await instrument().selectOption({ label: "NAS100 · Indices" });
  await p.getByLabel(/Profit or loss · USD/).fill("-5.25");
  await button(p, "Save trade");
  await text(p, "$5.25");
  assert.deepEqual(errors, []);
  console.log("Desktop journeys passed");
} catch (e) {
  console.error(
    errors,
    await p
      .locator("body")
      .innerText()
      .catch(() => ""),
  );
  await shot(p, "failure").catch(() => {});
  throw e;
} finally {
  await app.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 4 });
}
