import { safeStorage, shell } from "electron";
import { randomBytes, createHash } from "node:crypto";
import { createServer } from "node:http";
import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { z } from "zod";
import {
  exchange,
  identity,
  scopes,
  grant,
  session,
  type Grant,
} from "../packages/sync/auth";
declare const GOOGLE_DESKTOP_ID: string;
const configured =
  (typeof GOOGLE_DESKTOP_ID !== "undefined" && GOOGLE_DESKTOP_ID) ||
  process.env.TNOTE_GOOGLE_DESKTOP_CLIENT_ID?.trim() ||
  "";
const client = /^[\w-]+\.apps\.googleusercontent\.com$/.test(configured)
  ? configured
  : "";
const vault = z.object({ current: z.string(), accounts: z.array(grant) });
export class GoogleAccounts {
  state: z.infer<typeof vault> = { current: "", accounts: [] };
  constructor(private file: string) {
    if (existsSync(file))
      this.state = vault.parse(
        JSON.parse(safeStorage.decryptString(readFileSync(file))),
      );
  }
  get available() {
    return !!client && safeStorage.isEncryptionAvailable();
  }
  get current() {
    return this.state.accounts.find((a) => a.sub === this.state.current);
  }
  private save(next: typeof this.state) {
    writeFileSync(
      this.file + ".tmp",
      safeStorage.encryptString(JSON.stringify(next)),
    );
    renameSync(this.file + ".tmp", this.file);
    this.state = next;
  }
  select(sub: string) {
    if (sub && !this.state.accounts.some((a) => a.sub === sub))
      throw Error("Sign in first");
    this.save({ ...this.state, current: sub });
  }
  async disconnect(revoke: boolean) {
    const a = this.current;
    if (!a) return;
    if (revoke) {
      const r = await fetch("https://oauth2.googleapis.com/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: a.refresh }),
        redirect: "error",
      });
      if (!r.ok && r.status !== 400)
        throw Error("Could not revoke access. Retry when online.");
    }
    this.save({
      current: "",
      accounts: this.state.accounts.filter((x) => x.sub !== a.sub),
    });
  }
  access(a: Grant) {
    return session(client, a);
  }
  async login(approve?: (email: string) => Promise<boolean>) {
    if (!this.available)
      throw Error("Google Sign-In is unavailable in this build.");
    const state = randomBytes(32).toString("base64url"),
      verifier = randomBytes(48).toString("base64url");
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const server = createServer();
    try {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
      });
      const address = server.address();
      if (!address || typeof address === "string")
        throw Error("Unable to open local callback.");
      const redirect_uri = `http://127.0.0.1:${address.port}/callback`;
      const code = await new Promise<string>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(Error("Sign-in timed out. Try again.")),
          180000,
        );
        server.once("close", () => clearTimeout(timer));
        server.on("request", (req, res) => {
          const u = new URL(req.url || "/", redirect_uri);
          if (
            req.method !== "GET" ||
            u.href.split("?")[0] !== redirect_uri ||
            u.searchParams.get("state") !== state
          ) {
            res.writeHead(400).end();
            return;
          }
          res
            .writeHead(200, {
              "Content-Type": "text/plain",
              "Cache-Control": "no-store",
            })
            .end("Return to Tnote. You can close this tab.");
          const c = u.searchParams.get("code");
          if (!c) reject(Error("Google sign-in cancelled."));
          else resolve(c);
        });
        shell
          .openExternal(
            "https://accounts.google.com/o/oauth2/v2/auth?" +
              new URLSearchParams({
                client_id: client,
                redirect_uri,
                response_type: "code",
                state,
                scope: scopes,
                access_type: "offline",
                prompt: "select_account consent",
                code_challenge: challenge,
                code_challenge_method: "S256",
              }),
          )
          .catch(reject);
      });
      const t = await exchange({
        client_id: client,
        redirect_uri,
        code,
        code_verifier: verifier,
        grant_type: "authorization_code",
      });
      const a = grant.parse({
        ...(await identity(t.access_token)),
        refresh: t.refresh_token,
      });
      if (approve && !(await approve(a.email))) return false;
      this.save({
        current: a.sub,
        accounts: [...this.state.accounts.filter((x) => x.sub !== a.sub), a],
      });
      return true;
    } finally {
      server.close();
      server.closeAllConnections();
    }
  }
}
