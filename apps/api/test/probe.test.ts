// The regional checkers' API: only checkers can use it, each region gets its own due checks once, results
// carry the real city, and a failure in one region asks the others to confirm at once.
import { afterAll, describe, expect, it } from "vitest";
import { client, db, PROBE_TOKEN, signup } from "./world.js";

afterAll(() => db.end());
const auth = { authorization: `Bearer ${PROBE_TOKEN}` };

async function monitorIn(regions: string[]) {
  const { c, org } = await signup();
  const m = (await c.post(`/v1/orgs/${org}/monitors`, { name: "Checkout API", url: "https://shop.example/health", interval_seconds: 30, regions })).body.monitor;
  return { c, org, m };
}

describe("regional checkers", () => {
  it("refuses anyone without the checkers' token, including a signed-in owner", async () => {
    const { c } = await monitorIn(["AFR"]);
    expect((await c.post("/v1/probe/claim", { region: "AFR" })).status).toBe(401);
    expect((await client().post("/v1/probe/claim", { region: "AFR" }, { authorization: "Bearer wrong" })).status).toBe(401);
  });

  it("gives each region its own due checks, once", async () => {
    const { m } = await monitorIn(["AFR", "WEUR"]);
    const p = client();
    const afr = (await p.post("/v1/probe/claim", { region: "AFR" }, auth)).body.checks.map((x: { monitor_id: string }) => x.monitor_id);
    expect(afr).toContain(m.id);
    expect((await p.post("/v1/probe/claim", { region: "AFR" }, auth)).body.checks.map((x: { monitor_id: string }) => x.monitor_id)).not.toContain(m.id);
    expect((await p.post("/v1/probe/claim", { region: "WEUR" }, auth)).body.checks.map((x: { monitor_id: string }) => x.monitor_id)).toContain(m.id);
    expect((await p.post("/v1/probe/claim", { region: "SAM" }, auth)).body.checks.map((x: { monitor_id: string }) => x.monitor_id)).not.toContain(m.id);
  });

  it("records the city a check really ran in, and confirms a failure from a second region", async () => {
    const { c, org, m } = await monitorIn(["AFR", "WEUR"]);
    const p = client();
    const report = (region: string, colo: string, ok: boolean) =>
      p.post("/v1/probe/results", { region, colo, results: [{ monitor_id: m.id, ok, statusCode: ok ? 200 : 503, latencyMs: 120, error: ok ? null : "status was 503, expected 200" }] }, auth);
    await report("AFR", "LOS", true);
    await report("WEUR", "FRA", true);
    for (let i = 0; i < 3; i++) await report("AFR", "LOS", false);
    // Lagos failing alone is not enough: Frankfurt has been told to check now
    const due = (await db.query("select next_check_at <= now() due from monitor_regions where monitor_id=$1 and region='WEUR'", [m.id])).rows[0].due;
    expect(due).toBe(true);
    expect((await c.get(`/v1/orgs/${org}/incidents`)).body.incidents).toHaveLength(0);
    expect((await report("WEUR", "FRA", false)).body.opened).toBe(1);
    const inc = (await c.get(`/v1/orgs/${org}/incidents`)).body.incidents[0];
    expect(inc.regions.sort()).toEqual(["AFR", "WEUR"]);
    const cities = (await c.get(`/v1/orgs/${org}/monitors/${m.id}`)).body.results.map((r: { colo: string }) => r.colo);
    expect(new Set(cities)).toEqual(new Set(["LOS", "FRA"]));
  });

  it("rejects a result for a region name it doesn't know", async () => {
    const { m } = await monitorIn(["AFR"]);
    const r = await client().post("/v1/probe/results", { region: "MARS", results: [{ monitor_id: m.id, ok: true, statusCode: 200, latencyMs: 1, error: null }] }, auth);
    expect(r.status).toBe(422);
  });
});
