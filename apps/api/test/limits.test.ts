// Sign-in can't be guessed at speed, and a body that's too large is refused before it's read.
import { afterAll, describe, expect, it } from "vitest";
import { client, db, signup } from "./world.js";

afterAll(() => db.end());

describe("limits", () => {
  it("after 10 wrong passwords even the right one waits, and a reset of the count follows a good sign-in", async () => {
    const o = await signup();
    const c = client();
    for (let i = 0; i < 10; i++) expect((await c.post("/v1/signin", { email: o.email, password: `wrong-${i}-password` })).status).toBe(401);
    const locked = await c.post("/v1/signin", { email: o.email, password: "correct horse battery" });
    expect(locked.status).toBe(429);
    expect(locked.body.detail).toContain("Wait 15 minutes");
    await db.query("update sign_in_failures set at = now() - interval '16 minutes' where email_hash = encode(sha256(convert_to($1, 'UTF8')), 'hex')", [o.email]);
    expect((await c.post("/v1/signin", { email: o.email, password: "correct horse battery" })).status).toBe(200);
    expect((await db.query("select count(*)::int n from sign_in_failures where email_hash = encode(sha256(convert_to($1, 'UTF8')), 'hex')", [o.email])).rows[0].n).toBe(0);
  });

  it("refuses a body over 256 KB with 413, in Beacon's own error shape", async () => {
    const { c, org } = await signup();
    const r = await c.post(`/v1/orgs/${org}/changes`, { kind: "deploy", description: "x".repeat(300 * 1024) });
    expect(r.status).toBe(413);
    expect(r.body.code).toBe("TOO_LARGE");
  });
});
