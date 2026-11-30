// What the web app's screens read: members and roles, API keys, the sealed history, live regions, a monitor's
// numbers and graph, and which monitors use each dependency. Each one scoped to its organisation.
import { afterAll, describe, expect, it } from "vitest";
import { client, db, PROBE_TOKEN, signup } from "./world.js";

afterAll(() => db.end());
const auth = { authorization: `Bearer ${PROBE_TOKEN}` };

async function withResults() {
  const s = await signup();
  const m = (await s.c.post(`/v1/orgs/${s.org}/monitors`, { name: "Checkout API", url: "https://shop.example/health", interval_seconds: 30, regions: ["AFR", "WEUR"], component: "Checkout" })).body.monitor;
  const p = client();
  const report = (region: string, colo: string, ok: boolean, ms = 120) =>
    p.post("/v1/probe/results", { region, colo, results: [{ monitor_id: m.id, ok, statusCode: ok ? 200 : 503, latencyMs: ms, error: ok ? null : "status was 503, expected 200" }] }, auth);
  return { ...s, m, report };
}

describe("team", () => {
  it("lists the members, and no one can change the owner's role", async () => {
    const owner = await signup("Ada Obi", "Team Org");
    const admin = await signup("Tunde Bakare", "Elsewhere");
    expect((await owner.c.post(`/v1/orgs/${owner.org}/members`, { email: admin.email, role: "admin" })).status).toBe(201);
    const members = (await owner.c.get(`/v1/orgs/${owner.org}/members`)).body.members;
    expect(members.map((x: { name: string; role: string }) => [x.name, x.role])).toEqual([["Ada Obi", "owner"], ["Tunde Bakare", "admin"]]);
    // an admin tries to make the owner a viewer
    const r = await admin.c.post(`/v1/orgs/${owner.org}/members`, { email: owner.email, role: "viewer" });
    expect(r.status).toBe(403);
    expect((await owner.c.get(`/v1/orgs/${owner.org}/members`)).body.members[0].role).toBe("owner");
    expect((await client().get(`/v1/orgs/${owner.org}/members`)).status).toBe(401);
    expect((await (await signup()).c.get(`/v1/orgs/${owner.org}/members`)).status).toBe(404);
  });
});

describe("API keys", () => {
  it("lists keys without their secret, and a revoked key stops working at once", async () => {
    const { c, org } = await signup();
    const { key } = (await c.post(`/v1/orgs/${org}/api-keys`, { name: "grafana", scopes: ["monitors:read"] })).body;
    const keys = (await c.get(`/v1/orgs/${org}/api-keys`)).body.keys;
    expect(keys).toHaveLength(1);
    expect(JSON.stringify(keys)).not.toContain(key);
    expect(keys[0].prefix).toBe(key.slice(0, 12));
    const bearer = { authorization: `Bearer ${key}` };
    expect((await client().get(`/v1/orgs/${org}/monitors`, bearer)).status).toBe(200);
    expect((await c.call("DELETE", `/v1/orgs/${org}/api-keys/${keys[0].id}`)).status).toBe(200);
    expect((await client().get(`/v1/orgs/${org}/monitors`, bearer)).status).toBe(401);
    expect((await c.get(`/v1/orgs/${org}/api-keys`)).body.keys).toHaveLength(0);
    expect((await c.call("DELETE", `/v1/orgs/${org}/api-keys/${keys[0].id}`)).status).toBe(404);
  });
});

describe("the sealed history for members", () => {
  it("gives members every entry, and strangers nothing", async () => {
    const { c, org } = await signup();
    const entries = (await c.get(`/v1/orgs/${org}/seal`)).body.entries;
    expect(entries[0]).toMatchObject({ seq: 1, kind: "page.created" });
    expect((await (await signup()).c.get(`/v1/orgs/${org}/seal`)).status).toBe(404);
  });
});

describe("a monitor's numbers", () => {
  it("lists monitors with a 24-hour trace, the board's totals, and the live regions with their cities", async () => {
    const { c, org, report } = await withResults();
    await report("AFR", "CDG", true, 100);
    await report("WEUR", "FRA", true, 300);
    const list = (await c.get(`/v1/orgs/${org}/monitors`)).body;
    expect(list.monitors[0].spark).toEqual([[0, 200, 0]]);
    expect(list.stats).toMatchObject({ checks_last_hour: 2, regions: 2 });
    // a checker that asks for work counts as alive even when nothing was due
    const p = client();
    await p.post("/v1/probe/claim", { region: "WEUR", colo: "FRA" }, auth);
    await p.post("/v1/probe/claim", { region: "SAM", colo: "GRU" }, auth);
    const regions = (await client().get("/v1/regions")).body.regions;
    expect(regions.find((r: { region: string }) => r.region === "WEUR")).toMatchObject({ colo: "FRA" });
    expect(regions.find((r: { region: string }) => r.region === "SAM")).toMatchObject({ colo: "GRU", checks_last_hour: 0 });
  });

  it("gives one monitor its uptime, percentiles, open incident, dependencies and a graph per region", async () => {
    const { c, org, m, report } = await withResults();
    await report("AFR", "CDG", true, 100);
    for (let i = 0; i < 3; i++) {
      await report("AFR", "CDG", false, 900);
      await report("WEUR", "FRA", false, 900);
    }
    await c.post(`/v1/orgs/${org}/monitors/${m.id}/dependencies`, { name: "Paystack", status_url: "https://status.paystack.com/api/v2/status.json" });
    const d = (await c.get(`/v1/orgs/${org}/monitors/${m.id}`)).body;
    expect(d.stats).toMatchObject({ checks_today: 7, incidents_30d: 1, open_incident: 1, p50_ms: 900 });
    expect(Number(d.stats.uptime_30d)).toBeCloseTo(14.29, 1);
    expect(d.dependencies.map((x: { name: string }) => x.name)).toEqual(["Paystack"]);
    const s = (await c.get(`/v1/orgs/${org}/monitors/${m.id}/series?hours=1`)).body;
    expect(s).toMatchObject({ hours: 1, steps: 60, step_seconds: 60 });
    const afr = s.points.filter((x: { region: string }) => x.region === "AFR");
    expect(afr).toEqual([{ region: "AFR", ago: 0, ms: 700, checks: 4, fails: 3 }]);
    expect((await (await signup()).c.get(`/v1/orgs/${org}/monitors/${m.id}/series`)).status).toBe(404);
    const deps = (await c.get(`/v1/orgs/${org}/dependencies`)).body.dependencies;
    expect(deps[0].monitors).toEqual(["Checkout API"]);
    // the replay: every check around the incident, oldest first, with the city each ran in; strangers get nothing
    const film = (await c.get(`/v1/orgs/${org}/incidents/1/replay`)).body.checks;
    expect(film).toHaveLength(7);
    expect(film[0]).toMatchObject({ region: "AFR", colo: "CDG", ok: true });
    expect(film.slice(1).every((x: { ok: boolean }) => !x.ok)).toBe(true);
    expect((await (await signup()).c.get(`/v1/orgs/${org}/incidents/1/replay`)).status).toBe(404);
  });
});
