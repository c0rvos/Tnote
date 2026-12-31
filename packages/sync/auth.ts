import { z } from "zod";
export const driveScope = "https://www.googleapis.com/auth/drive.appdata";
export const scopes = `openid email ${driveScope}`;
export const profile = z.object({
  sub: z.string().regex(/^[\w-]{1,100}$/),
  email: z.email(),
});
export type Profile = z.infer<typeof profile>;
export class AuthRequired extends Error {
  constructor() {
    super("Sign in again to continue syncing.");
  }
}
export async function identity(token: string, request: typeof fetch = fetch) {
  const res = await request(
    "https://openidconnect.googleapis.com/v1/userinfo",
    { headers: { Authorization: `Bearer ${token}` }, redirect: "error" },
  );
  if (!res.ok) throw new AuthRequired();
  return profile.parse(await res.json());
}
export const grant = profile.extend({ refresh: z.string().min(1) });
export type Grant = z.infer<typeof grant>;
export async function exchange(
  params: Record<string, string>,
  request: typeof fetch = fetch,
) {
  const res = await request("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params).toString(),
    redirect: "error",
  });
  if (res.status === 400 || res.status === 401) throw new AuthRequired();
  if (!res.ok) throw Error("Google sign-in is unavailable. Please retry.");
  const token = z
    .object({
      access_token: z.string().min(1),
      refresh_token: z.string().optional(),
      expires_in: z.number(),
      scope: z.string().optional(),
    })
    .parse(await res.json());
  if (token.scope && !token.scope.split(" ").includes(driveScope))
    throw Error("Allow access to Tnote's private Drive storage to sync.");
  return token;
}
export function session(
  clientId: string,
  account: Grant,
  request: typeof fetch = fetch,
) {
  let token = "",
    until = 0;
  return async (force = false) => {
    if (!force && Date.now() < until) return token;
    const t = await exchange(
      {
        client_id: clientId,
        refresh_token: account.refresh,
        grant_type: "refresh_token",
      },
      request,
    );
    if ((await identity(t.access_token, request)).sub !== account.sub)
      throw new AuthRequired();
    token = t.access_token;
    until = Date.now() + (t.expires_in - 90) * 1000;
    return token;
  };
}
