import { _electron } from "playwright";
import { strict as assert } from "node:assert";
import { resolve } from "node:path";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";

const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const executablePath = resolve(
  process.argv[2] || `release/${version}/win-unpacked/Tnote.exe`,
);
const directory = mkdtempSync(resolve(tmpdir(), "tnote-packaged-"));
const app = await _electron.launch({
  executablePath,
  args: [`--user-data-dir=${directory}`],
  timeout: 25000,
});
try {
  const page = await app.firstWindow();
  await page
    .getByRole("button", { name: "Home", exact: true })
    .waitFor({ timeout: 12000 });
  const status = await app.evaluate(({ app }) => ({
    packaged: app.isPackaged,
    version: app.getVersion(),
    directory: app.getPath("userData"),
  }));
  assert.equal(status.packaged, true);
  assert.equal(status.version, version);
  assert.equal(status.directory, directory);
  assert.equal(await page.getByText(/Explore demo|Fictional demo/).count(), 0);
  assert.equal(await page.evaluate(() => typeof window.tnote.run), "function");
  assert.equal(
    await page.evaluate(() => typeof (window as any).require),
    "undefined",
  );
  console.log("Packaged startup OK", status);
} finally {
  await app.close();
  rmSync(directory, { recursive: true, force: true, maxRetries: 5 });
}
