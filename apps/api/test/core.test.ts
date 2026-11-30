// Accounts, tenancy, roles, validation and the SSRF rules: the plan's RECALL questions, proven.
import { afterAll, describe, expect, it } from "vitest";
import { runCheck } from "../src/check.js";
import { isPrivateAddress } from "../src/net.js";
import { client, db, signup, site } from "./world.js";

afterAll(() => db.end());

const monitor = (url: string, extra = {}) => ({ name: "Checkout API", url, interval_seconds: 30, ...extra });

describe("accounts", () => {
  it("signs up, signs in, and refuses a wrong password the same way as an unknown email", async () => {
    const { email } = await signup();
    const c = client();
    expect((await c.post("/v1/signin", { email, password: "wrong password!" })).status).toBe(401);
    expect((await c.post("/v1/signin", { email: "nobody@example.com", password: "wrong password!" })).body.code).toBe("BAD_CREDENTIALS");
    expect((await c.post("/v1/signin", { email, password: "correct horse battery" })).status).toBe(200);
    expect((await c.get("/v1/me")).body.orgs[0].role).toBe("owner");
  });

  it("refuses a change made with the cookie but without Beacon's own header (CSRF)", async () => {
    const { c, org } = await signup();
    const r = await c.post(`/v1/orgs/${org}/monitors`, monitor("https://example.com"), { "x-beacon": "" });
    expect(r.status).toBe(403);
  });
});

describe("changing a monitor", () => {
  it("pausing, or changing one thing, leaves everything else exactly as it was", async () => {
    const { c, org } = await signup();
    const keep = { component: "Checkout", regions: ["AFR", "WEUR", "ENAM"], body_contains: "Example", method: "HEAD", expected_status: 204, max_latency_ms: 900, timeout_ms: 5000 };
    const m = (await c.post(`/v1/orgs/${org}/monitors`, monitor("https://example.com", keep))).body.monitor;
    expect((await c.patch(`/v1/orgs/${org}/monitors/${m.id}`, { paused: true })).body.monitor).toMatchObject({ ...keep, paused: true });
    expect((await c.patch(`/v1/orgs/${org}/monitors/${m.id}`, { interval_seconds: 300 })).body.monitor).toMatchObject({ ...keep, interval_seconds: 300 });
    const rows = (await db.query("select region from monitor_regions where monitor_id=$1 order by region", [m.id])).rows.map((r) => r.region);
    expect(rows).toEqual(["AFR", "ENAM", "WEUR"]);
  });
});

describe("tenancy and roles", () => {
  it("one organisation never sees another's monitors, incidents or channels", async () => {
    const a = await signup("Ada", "Org A");
    const b = await signup("Bola", "Org B");
    const m = (await a.c.post(`/v1/orgs/${a.org}/monitors`, monitor("https://example.com"))).body.monitor;
    for (const path of [`/v1/orgs/${a.org}/monitors`, `/v1/orgs/${a.org}/monitors/${m.id}`, `/v1/orgs/${a.org}/incidents`, `/v1/orgs/${a.org}/channels`]) {
      expect((await b.c.get(path)).status).toBe(404);
    }
    // nor through its own address with the other's id
    expect((await b.c.get(`/v1/orgs/${b.org}/monitors/${m.id}`)).status).toBe(404);
    expect((await b.c.patch(`/v1/orgs/${b.org}/monitors/${m.id}`, { paused: true })).status).toBe(404);
  });

  it("a viewer can read but not change", async () => {
    const owner = await signup();
    const viewer = await signup("Blessing", "Elsewhere");
    expect((await owner.c.post(`/v1/orgs/${owner.org}/members`, { email: viewer.email, role: "viewer" })).status).toBe(201);
    expect((await viewer.c.get(`/v1/orgs/${owner.org}/monitors`)).status).toBe(200);
    expect((await viewer.c.post(`/v1/orgs/${owner.org}/monitors`, monitor("https://example.com"))).status).toBe(403);
    expect((await viewer.c.post(`/v1/orgs/${owner.org}/channels`, { kind: "email", target: "x@example.com" })).status).toBe(403);
  });

  it("an API key reaches only its own organisation and only its scopes", async () => {
    const a = await signup();
    const b = await signup();
    const key = (await a.c.post(`/v1/orgs/${a.org}/api-keys`, { name: "ci", scopes: ["changes"] })).body.key;
    const k = client();
    const auth = { authorization: `Bearer ${key}` };
    expect((await k.post(`/v1/orgs/${a.org}/changes`, { kind: "deploy", description: "checkout: retry", ref: "a1b2c3f" }, auth)).status).toBe(201);
    expect((await k.post(`/v1/orgs/${b.org}/changes`, { kind: "deploy", description: "x" }, auth)).status).toBe(404);
    expect((await k.post(`/v1/orgs/${a.org}/monitors`, monitor("https://example.com"), auth)).status).toBe(403);
    const row = (await db.query("select key_hash from api_keys where prefix=$1", [key.slice(0, 12)])).rows[0];
    expect(row.key_hash).not.toContain(key); // only the hash is kept
  });
});

describe("monitor rules", () => {
  it("checks at most every 30 seconds and waits at most 30 seconds", async () => {
    const { c, org } = await signup();
    expect((await c.post(`/v1/orgs/${org}/monitors`, monitor("https://example.com", { interval_seconds: 10 }))).status).toBe(422);
    expect((await c.post(`/v1/orgs/${org}/monitors`, monitor("https://example.com", { timeout_ms: 60_000 }))).status).toBe(422);
    expect((await c.post(`/v1/orgs/${org}/monitors`, monitor("ftp://example.com"))).status).toBe(422);
  });
});

describe("SSRF: Beacon never reaches inside", () => {
  it("knows which addresses are private", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"]) expect(isPrivateAddress(ip), ip).toBe(true);
    for (const ip of ["8.8.8.8", "102.89.34.117", "2606:4700:4700::1111"]) expect(isPrivateAddress(ip), ip).toBe(false);
  });

  it("refuses a loopback address, a private name and the cloud metadata address", async () => {
    const spec = { method: "GET", expected_status: 200, body_contains: null, max_latency_ms: null, timeout_ms: 3000 };
    for (const url of ["http://127.0.0.1/", "http://localhost/", "http://169.254.169.254/latest/meta-data/", "http://[::1]/"]) {
      const r = await runCheck({ ...spec, url }); // the real guard: public addresses only
      expect(r.ok, url).toBe(false);
      expect(r.error, url).toMatch(/refused/);
    }
  });

  it("checks again after a redirect, and refuses a redirect into a private address", async () => {
    const s = await site();
    s.state.status = 302;
    const guard = { allowed: (ip: string) => ip === "127.0.0.1", lookup: async (h: string) => (h === "evil.test" ? "10.0.0.1" : "127.0.0.1") };
    const http = await import("node:http");
    // the site redirects to a name that resolves privately
    const server = http.createServer((_q, res) => res.writeHead(302, { location: "http://evil.test/" }).end());
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const port = (server.address() as { port: number }).port;
    const r = await runCheck({ url: `http://good.test:${port}/`, method: "GET", expected_status: 200, body_contains: null, max_latency_ms: null, timeout_ms: 3000 }, guard);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/refused/);
    server.close();
    await s.close();
  });

  it("the test-before-saving route uses the same rules", async () => {
    const { c, org } = await signup();
    // the app under test allows only 127.0.0.1, so a private 10.x address is refused
    const r = await c.post(`/v1/orgs/${org}/monitors/test`, monitor("http://10.0.0.5/"));
    expect(r.body.result.ok).toBe(false);
    expect(r.body.result.error).toMatch(/refused/);
  });
});
