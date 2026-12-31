import { test } from "node:test";
import assert from "node:assert/strict";
import {
  session,
  AuthRequired,
  driveScope,
  exchange,
} from "../packages/sync/auth";
test("Google sessions refresh, bind tokens to one subject and reject revoked grants", async () => {
  let sub = "123",
    requests = 0;
  const transport: typeof fetch = async (url) => {
    requests++;
    return Response.json(
      String(url).endsWith("token")
        ? { access_token: "test", expires_in: 3600, scope: driveScope }
        : { sub, email: "fixture@example.org" },
    );
  };
  const get = session(
    "client",
    { sub, email: "fixture@example.org", refresh: "test" },
    transport,
  );
  assert.equal(await get(), "test");
  await get();
  assert.equal(requests, 2);
  sub = "456";
  await assert.rejects(get(true), AuthRequired);
  await assert.rejects(
    exchange({}, async () => new Response(null, { status: 400 })),
    AuthRequired,
  );
  await assert.rejects(
    exchange({}, async () =>
      Response.json({ access_token: "x", expires_in: 900, scope: "email" }),
    ),
    /private Drive/,
  );
});
