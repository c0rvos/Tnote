import { z } from "zod";
import { AuthRequired } from "./auth";
import { id } from "../core/model";
export type CloudFile = { id: string; name: string; createdTime: string };
export interface Cloud {
  list(
    cursor?: string,
  ): Promise<{
    files: CloudFile[];
    cursor: string;
    removed: string[];
    full?: boolean;
  }>;
  read(f: CloudFile): Promise<string>;
  create(name: string, body: string): Promise<CloudFile>;
  remove(f: CloudFile): Promise<void>;
  quota(): Promise<{ usage: string; limit?: string }>;
}
export class Full extends Error {}
export class Throttled extends Error {}
export class Offline extends Error {}
const base = "https://www.googleapis.com/drive/v3/";
const file = z.object({
  id: z.string().regex(/^[\w-]+$/),
  name: z.string(),
  createdTime: z.iso.datetime(),
});
const fields = "id,name,createdTime";
export class Drive implements Cloud {
  requests = 0;
  constructor(
    private access: (force?: boolean) => Promise<string>,
    private request: typeof fetch = fetch,
  ) {}
  private async send(
    path: string,
    init: RequestInit = {},
    retry = true,
  ): Promise<Response> {
    const token = await this.access(!retry);
    const controller = new AbortController(),
      timer = setTimeout(() => controller.abort(), 60000);
    try {
      this.requests++;
      const res = await this.request(
        (path.startsWith("upload/") ? "https://www.googleapis.com/" : base) +
          path,
        {
          ...init,
          redirect: "error",
          signal: controller.signal,
          headers: { ...init.headers, Authorization: `Bearer ${token}` },
        },
      );
      if (res.ok) return res;
      if (res.status === 401) {
        if (retry) return this.send(path, init, false);
        throw new AuthRequired();
      }
      const reason = await res.text();
      if (/storageQuotaExceeded/.test(reason))
        throw new Full("Your Google Drive is full.");
      if (
        res.status === 429 ||
        /rateLimitExceeded|userRateLimitExceeded|dailyLimitExceeded/i.test(
          reason,
        )
      )
        throw new Throttled("Drive request limit reached. Retry later.");
      if (res.status === 410) throw Error("Expired checkpoint");
      throw Error(`Google Drive request failed (${res.status}).`);
    } catch (e) {
      if (e instanceof TypeError || controller.signal.aborted)
        throw new Offline("Offline. Changes are saved on this device.");
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }
  async list(cursor?: string): ReturnType<Cloud["list"]> {
    const files: CloudFile[] = [],
      removed: string[] = [];
    let token = cursor || "",
      checkpoint = cursor || "";
    if (!cursor)
      checkpoint = z
        .string()
        .min(1)
        .parse(
          (await (await this.send("changes/startPageToken")).json())
            .startPageToken,
        );
    do {
      const query = new URLSearchParams({
        spaces: "appDataFolder",
        pageSize: "1000",
        fields: cursor
          ? `nextPageToken,newStartPageToken,changes(removed,fileId,file(${fields}))`
          : `nextPageToken,files(${fields})`,
      });
      if (token) query.set("pageToken", token);
      if (!cursor) query.set("q", "trashed=false");
      try {
        const r = await (
          await this.send(`${cursor ? "changes" : "files"}?${query}`)
        ).json();
        if (cursor) {
          for (const change of r.changes) {
            if (change.removed) removed.push(z.string().parse(change.fileId));
            else files.push(file.parse(change.file));
          }
          if (r.newStartPageToken)
            checkpoint = z.string().parse(r.newStartPageToken);
        } else files.push(...file.array().parse(r.files));
        token = r.nextPageToken || "";
      } catch (e) {
        if (cursor && e instanceof Error && e.message === "Expired checkpoint")
          return this.list();
        throw e;
      }
    } while (token);
    return {
      files: files.filter(
        (f) => f.name.startsWith("tn2-") && !removed.includes(f.id),
      ),
      cursor: checkpoint,
      full: !cursor,
      removed,
    };
  }
  async read(f: CloudFile) {
    const r = await this.send(`files/${encodeURIComponent(f.id)}?alt=media`);
    if (Number(r.headers.get("content-length")) > 128000000)
      throw Error("Drive file exceeds the safe size limit.");
    return r.text();
  }
  async create(name: string, body: string) {
    const boundary = "tnote-" + id(),
      metadata = JSON.stringify({ name, parents: ["appDataFolder"] });
    const data = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n${body}\r\n--${boundary}--\r\n`;
    return file.parse(
      await (
        await this.send(
          "upload/drive/v3/files?uploadType=multipart&fields=" + fields,
          {
            method: "POST",
            headers: {
              "Content-Type": "multipart/related; boundary=" + boundary,
            },
            body: data,
          },
        )
      ).json(),
    );
  }
  async remove(f: CloudFile) {
    await this.send("files/" + encodeURIComponent(f.id), { method: "DELETE" });
  }
  async quota() {
    const r = await (
      await this.send("about?fields=storageQuota(usage,limit)")
    ).json();
    return z
      .object({ usage: z.string(), limit: z.string().optional() })
      .parse(r.storageQuota);
  }
}
