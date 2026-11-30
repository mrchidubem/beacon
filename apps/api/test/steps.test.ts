// Multi-step API checks: a value read from one answer used by the next, the steps sealed and shown only to admins,
// the checkers given what they must run, and a failing step named in the incident.
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, describe, expect, it } from "vitest";
import { runApiCheck } from "../src/check.js";
import { recordResult } from "../src/engine.js";
import { readPath, runSteps } from "../src/steps.js";
import { client, db, localOnly, PROBE_TOKEN, signup } from "./world.js";

afterAll(() => db.end());
const auth = { authorization: `Bearer ${PROBE_TOKEN}` };

/** A small shop: sign in for a token, list orders with it, read one order. `broken` makes the order page fail. */
async function shop() {
  const state = { broken: false, seen: [] as { method: string; url: string; headers: http.IncomingHttpHeaders; body: string }[] };
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      state.seen.push({ method: req.method!, url: req.url!, headers: req.headers, body });
      const json = (status: number, v: unknown) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(v));
      if (req.method === "POST" && req.url === "/login") return JSON.parse(body || "{}").user === "monitor" ? json(200, { data: { token: "tok en/1" } }) : json(401, { error: "who?" });
      if (req.url === "/orders" && req.headers.authorization === "Bearer tok en/1") return json(200, { items: [{ id: "o 7" }] });
      if (req.url === "/orders/o%207") return state.broken ? json(500, { error: "database" }) : json(200, { id: "o 7", status: "paid" });
      json(404, { error: "no such page" });
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { url, state, close: () => new Promise<void>((r) => server.close(() => r())) };
}

const journey = (url: string) => [
  { name: "Sign in", method: "POST", url: `${url}/login`, body: '{"user":"monitor"}', expect_status: 200, extract: { token: "$.data.token" } },
  { name: "List orders", method: "GET", url: `${url}/orders`, headers: { authorization: "Bearer {{token}}" }, expect_status: 200, extract: { order: "$.items[0].id" } },
  { name: "Open the order", method: "GET", url: `${url}/orders/{{order}}`, expect_status: 200, contains: "paid" },
];

describe("the steps themselves", () => {
  it("reads paths, and stops at the first step that fails, saying which and why", async () => {
    expect(readPath({ a: { b: [{ c: 7 }] } }, "$.a.b[0].c")).toBe(7);
    expect(readPath({ a: 1 }, "$.a.b.c")).toBeUndefined();
    const sent: { url: string; headers: Record<string, string> }[] = [];
    const answers = [{ status: 200, body: '{"t":"x y"}', ms: 5 }, { status: 503, body: "busy", ms: 5 }];
    const r = await runSteps(
      [
        { name: "One", method: "POST", url: "https://a.example/login", body: "{}", expect_status: 200, extract: { t: "$.t" } },
        { name: "Two", method: "GET", url: "https://a.example/x/{{t}}", headers: { "x-t": "{{t}}" }, expect_status: 200 },
        { name: "Three", method: "GET", url: "https://a.example/never", expect_status: 200 },
      ],
      async (url, init) => {
        sent.push({ url, headers: init.headers });
        return answers.shift()!;
      },
    );
    expect(sent[0]!.headers["content-type"]).toBe("application/json"); // a JSON body says it is JSON
    expect(sent[1]).toMatchObject({ url: "https://a.example/x/x%20y", headers: { "x-t": "x y" } }); // encoded in an address only
    expect(sent).toHaveLength(2); // step three never ran
    expect(r).toMatchObject({ ok: false, statusCode: 503, error: "Step 2 (Two): status was 503, expected 200" });
    expect(r.steps.map((s) => s.ok)).toEqual([true, false]);
  });
});

describe("multi-step API checks", () => {
  it("runs a sign-in, list and open journey with values carried between steps, and names the step that breaks", async () => {
    const s = await shop();
    const ok = await runApiCheck(journey(s.url) as never, 10_000, localOnly);
    expect(ok).toMatchObject({ ok: true, statusCode: 200, error: null });
    expect(ok.steps.map((x) => x.kept)).toEqual([["token"], ["order"], []]);
    s.state.broken = true;
    const bad = await runApiCheck(journey(s.url) as never, 10_000, localOnly);
    expect(bad).toMatchObject({ ok: false, statusCode: 500, error: "Step 3 (Open the order): status was 500, expected 200; the answer doesn't contain “paid”" });
    // a private address stays refused inside a journey too
    const refused = await runApiCheck([{ name: "Inside", method: "GET", url: "http://10.0.0.5/", expect_status: 200 }] as never, 5000, localOnly);
    expect(refused.error).toBe("Step 1 (Inside): refused: the address is private or internal");
    await s.close();
  });

  it("refuses steps that use a value nothing kept, or a value in the first address or the host", async () => {
    const { c, org } = await signup();
    const base = { name: "Journey", regions: ["AFR"] };
    const missing = await c.post(`/v1/orgs/${org}/api-checks`, { ...base, steps: [{ name: "A", url: "https://a.example/" }, { name: "B", url: "https://a.example/{{id}}" }] });
    expect(missing.status).toBe(422);
    expect(JSON.stringify(missing.body)).toContain("Step 2 uses {{id}}, but no step before it keeps a value called id");
    expect((await c.post(`/v1/orgs/${org}/api-checks`, { ...base, steps: [{ name: "A", url: "https://a.example/{{id}}" }] })).status).toBe(422);
    expect((await c.post(`/v1/orgs/${org}/api-checks`, { ...base, steps: [{ name: "A", url: "https://a.example/", extract: { h: "$.h" } }, { name: "B", url: "https://{{h}}.example/" }] })).status).toBe(422);
    expect((await c.post(`/v1/orgs/${org}/api-checks`, { ...base, steps: [{ name: "A", url: "https://a.example/", headers: { Host: "b.example" } }] })).status).toBe(422);
  });

  it("seals the steps, shows them whole only to admins, keeps them through a pause, and replaces them on save", async () => {
    const { c, org } = await signup();
    const viewer = await signup("Viewer", "Elsewhere");
    await c.post(`/v1/orgs/${org}/members`, { email: viewer.email, role: "viewer" });
    const steps = [{ name: "Sign in", method: "POST", url: "https://shop.example/login", headers: { authorization: "Bearer sk_live_secret" }, expect_status: 200 }];
    const made = await c.post(`/v1/orgs/${org}/api-checks`, { name: "Checkout journey", steps, regions: ["AFR", "WEUR"] });
    expect(made.status).toBe(201);
    const id = made.body.monitor.id;
    expect(made.body.monitor).toMatchObject({ kind: "api", url: "https://shop.example/login", interval_seconds: 300, timeout_ms: 15000 });
    expect(made.body.monitor.steps_sealed).toBeUndefined();
    const row = (await db.query("select steps_sealed from monitors where id=$1", [id])).rows[0];
    expect(row.steps_sealed).not.toContain("sk_live_secret");

    const asAdmin = (await c.get(`/v1/orgs/${org}/monitors/${id}`)).body.monitor;
    expect(asAdmin.steps[0].headers.authorization).toBe("Bearer sk_live_secret");
    expect(asAdmin.steps_sealed).toBeUndefined();
    const asViewer = (await viewer.c.get(`/v1/orgs/${org}/monitors/${id}`)).body.monitor;
    expect(asViewer.steps).toEqual([{ name: "Sign in", method: "POST" }]);
    expect(JSON.stringify(asViewer)).not.toContain("sk_live_secret");

    expect((await c.patch(`/v1/orgs/${org}/monitors/${id}`, { paused: true })).status).toBe(200);
    expect((await c.get(`/v1/orgs/${org}/monitors/${id}`)).body.monitor.steps).toHaveLength(1);

    const put = await c.call("PUT", `/v1/orgs/${org}/api-checks/${id}`, { name: "Checkout journey", steps: [...steps, { name: "Health", url: "https://shop.example/health" }], regions: ["WEUR"] });
    expect(put.status).toBe(200);
    expect((await c.get(`/v1/orgs/${org}/monitors/${id}`)).body.monitor.steps.map((x: { name: string }) => x.name)).toEqual(["Sign in", "Health"]);
    expect((await db.query("select array_agg(region) r from monitor_regions where monitor_id=$1", [id])).rows[0].r).toEqual(["WEUR"]);
    expect((await viewer.c.call("PUT", `/v1/orgs/${org}/api-checks/${id}`, { name: "x", steps })).status).toBe(403);
  });

  it("tests a journey before it's saved, showing each step's answer", async () => {
    const s = await shop();
    const { c, org } = await signup();
    const r = (await c.post(`/v1/orgs/${org}/api-checks/test`, { steps: journey(s.url) })).body.result;
    expect(r.ok).toBe(true);
    expect(r.steps.map((x: { name: string; status: number }) => [x.name, x.status])).toEqual([["Sign in", 200], ["List orders", 200], ["Open the order", 200]]);
    expect(r.steps[2].sample).toContain("paid");
    expect((await db.query("select count(*)::int n from monitors m join orgs o on o.id=m.org_id where o.slug=$1", [org])).rows[0].n).toBe(0);
    await s.close();
  });

  it("gives the checkers the steps, and a step failing in two regions opens an incident naming it", async () => {
    const s = await shop();
    const { c, org } = await signup();
    const id = (await c.post(`/v1/orgs/${org}/api-checks`, { name: "Checkout journey", steps: journey(s.url), regions: ["AFR", "WEUR"] })).body.monitor.id;
    const claimed = (await client().post("/v1/probe/claim", { region: "AFR" }, auth)).body.checks.find((x: { monitor_id: string }) => x.monitor_id === id);
    expect(claimed.steps.map((x: { name: string }) => x.name)).toEqual(["Sign in", "List orders", "Open the order"]);
    const run = async (region: string) => recordResult(db, id, region, await runApiCheck(claimed.steps, 10_000, localOnly));
    await run("AFR");
    await run("WEUR");
    s.state.broken = true;
    for (let i = 0; i < 3; i++) await run("AFR");
    expect((await c.get(`/v1/orgs/${org}/incidents`)).body.incidents).toHaveLength(0); // one region alone isn't enough
    await run("WEUR");
    const [inc] = (await c.get(`/v1/orgs/${org}/incidents`)).body.incidents;
    expect(inc).toMatchObject({ status: "open", title: "Checkout journey failing at step 3, Open the order" });
    s.state.broken = false;
    await run("AFR");
    await run("WEUR");
    expect((await c.get(`/v1/orgs/${org}/incidents`)).body.incidents[0].status).toBe("resolved");
    await s.close();
  });
});
