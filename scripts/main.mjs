import { build } from "esbuild";
const client = process.env.TNOTE_GOOGLE_DESKTOP_CLIENT_ID || "";
if (client && !/^[\w-]+\.apps\.googleusercontent\.com$/.test(client))
  throw Error("Invalid public desktop client ID");
await build({
  entryPoints: ["electron/main.ts", "electron/preload.ts"],
  bundle: true,
  platform: "node",
  external: ["electron"],
  outdir: "dist",
  outExtension: { ".js": ".cjs" },
  define: { GOOGLE_DESKTOP_ID: JSON.stringify(client) },
});
