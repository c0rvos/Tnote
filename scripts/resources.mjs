import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { deflateSync, crc32 } from "node:zlib";
mkdirSync("build", { recursive: true });
const int = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
};
const chunk = (name, body) => {
  const data = Buffer.concat([Buffer.from(name), body]);
  return Buffer.concat([int(body.length), data, int(crc32(data))]);
};
function icon(size, square = false) {
  const bitmap = Buffer.alloc((4 * size + 1) * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) * 36) / size,
        v = ((y + 0.5) * 36) / size;
      const radius = Math.hypot(
        Math.max(0, Math.abs(u - 18) - 10),
        Math.max(0, Math.abs(v - 18) - 10),
      );
      if (!square && radius > 8) continue;
      const stroke = u + (v - 12) * 0.28;
      const rgb =
        (v > 7 && v < 13 && stroke > 4 && stroke < 30) ||
        (v >= 13 && v < 29 && stroke > 12 && stroke < 19)
          ? [244, 255, 250]
          : v > 16 && v < 29 && stroke > 22 && stroke < 28
            ? [115, 255, 199]
            : [0, 124, 83];
      bitmap.set([...rgb, 255], y * (4 * size + 1) + 4 * x + 1);
    }
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk(
      "IHDR",
      Buffer.concat([int(size), int(size), Buffer.from([8, 6, 0, 0, 0])]),
    ),
    chunk("IDAT", deflateSync(bitmap)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
const sizes = [16, 32, 48, 64, 128, 256],
  images = sizes.map((size) => icon(size));
writeFileSync("apps/mobile/icon.png", icon(1024, true));
let offset = 6 + 16 * images.length;
const entries = images.map((img, i) => {
  const entry = Buffer.alloc(16);
  entry[0] = entry[1] = sizes[i] % 256;
  entry[4] = 1;
  entry[6] = 32;
  entry.writeUInt32LE(img.length, 8);
  entry.writeUInt32LE(offset, 12);
  offset += img.length;
  return entry;
});
writeFileSync(
  "build/icon.ico",
  Buffer.concat([
    Buffer.from([0, 0, 1, 0, images.length, 0]),
    ...entries,
    ...images,
  ]),
);
const names = [
  "react",
  "react-dom",
  "scheduler",
  "zustand",
  "zod",
  "decimal.js",
  "@noble/hashes",
  "base64-js",
  "luxon",
  "lucide-react",
  "papaparse",
  "fflate",
  "exceljs",
  "lightweight-charts",
  "fancy-canvas",
  "echarts",
  "zrender",
  "tslib",
  "@fontsource-variable/inter",
  "@fontsource/jetbrains-mono",
  "tailwindcss",
];
const notices = names.flatMap((name) => {
  const dir = "node_modules/" + name;
  return readdirSync(dir)
    .filter((f) => /^(license|notice|ofl)(\.|$)/i.test(f))
    .map((f) => name + "\n" + readFileSync(`${dir}/${f}`, "utf8"));
});
writeFileSync("build/NOTICES.txt", notices.join("\n\n"));
