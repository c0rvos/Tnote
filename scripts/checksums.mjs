import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { unzipSync, zipSync } from "fflate";

const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const dir = join("release", version);
const bundle = join(dir, "ios-bundle");
const entries = readdirSync(bundle, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => {
    const path = join(entry.parentPath, entry.name);
    return [
      path.slice(dir.length + 1).replaceAll("\\", "/"),
      readFileSync(path),
    ];
  });
writeFileSync(
  join(dir, `Tnote-${version}-ios-bundle.zip`),
  zipSync(Object.fromEntries(entries)),
);
const files = [
  `Tnote-${version}-windows-x64.exe`,
  `Tnote-${version}-android.apk`,
  `Tnote-${version}-ios-bundle.zip`,
  `Tnote-${version}-source.zip`,
];
const lines = files.map((name) => {
  const data = readFileSync(join(dir, name));
  if (name.endsWith(".zip")) {
    const entries = Object.entries(unzipSync(data)).filter(
      ([path]) => !path.endsWith("/"),
    );
    if (!entries.length) throw Error(`Empty archive: ${name}`);
    const ios = name.endsWith("ios-bundle.zip");
    if (ios && entries.filter(([path]) => path.endsWith(".hbc")).length !== 1)
      throw Error("Expected one iOS bundle");
    for (const [path, bytes] of entries) {
      if (!readFileSync(ios ? join(dir, path) : path).equals(bytes))
        throw Error(`Outdated archive entry: ${path}`);
    }
    console.log(`Verified ${entries.length} files in ${name}`);
  }
  return `${createHash("sha256").update(data).digest("hex")}  ${name}\n`;
});
writeFileSync(join(dir, "SHA256SUMS.txt"), lines.join(""));
