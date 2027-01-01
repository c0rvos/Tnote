import { readdirSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { zipSync } from "fflate";

// Include only distributable source. In particular, prebuilt native projects
// contain local SDK paths and development signing material.
const files = [
  ".gitignore",
  ".gitattributes",
  ".github/workflows/ci.yml",
  "CHANGELOG.md",
  "CLOUD.md",
  "DESIGN.md",
  "MIGRATION.md",
  "README.md",
  "RELEASE_NOTES.md",
  "index.html",
  "package.json",
  "package-lock.json",
  "tsconfig.json",
  "vite.config.ts",
  "apps/mobile/icon.png",
  "apps/mobile/app.config.js",
  "docs/screenshots/windows-dashboard.png",
  "docs/screenshots/android-calendar.png",
  "docs/screenshots/android-analytics.png",
];
for (const dir of [
  "apps/mobile",
  "electron",
  "packages/core",
  "packages/sync",
  "scripts",
  "src",
  "tests",
]) {
  for (const f of readdirSync(dir, { withFileTypes: true })) {
    if (
      f.isFile() &&
      /^(?:[\w.-]+\.(?:tsx?|css|mjs|ps1|py)|package.json|tsconfig.json)$/.test(
        f.name,
      )
    )
      files.push(`${dir}/${f.name}`);
  }
}
const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const zip = zipSync(
  Object.fromEntries(files.sort().map((path) => [path, readFileSync(path)])),
);
mkdirSync(`release/${version}`, { recursive: true });
writeFileSync(`release/${version}/Tnote-${version}-source.zip`, zip);
console.log(`Archived ${files.length} files for Tnote ${version}`);
