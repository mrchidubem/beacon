// Tests for Beacon's interactive Demo workspace, DNS-over-HTTPS record monitoring, live Usage telemetry, and Alert Previews.
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { client, db, localOnly, PROBE_TOKEN, sealer, signup } from "./world.js";

afterAll(() => db.end());

describe("interactive demo workspace", () => {
  it("provisions a showcase workspace on first click, signs in as a read-only viewer, and verifies the sealed chain", async () => {
    const demoApp = createApp({
      db,
      sealer,
      guard: localOnly,
      secureCookies: false,
      probeToken: PROBE_TOKEN,
      demoSlug: "kola-demo-showcase",
    });
    const c = client(demoApp);
    const enter = await c.post("/v1/demo");
    expect(enter.status).toBe(200);
    expect(enter.body).toEqual({ org: "kola-demo-showcase", demo: true });

    const me = await c.get("/v1/me");
    expect(me.status).toBe(200);
    expect(me.body.demo).toBe(true);
    expect(me.body.orgs).toContainEqual({ slug: "kola-demo-showcase", name: "Kola Foods", role: "viewer" });

    const mons = await c.get("/v1/orgs/kola-demo-showcase/monitors");
    expect(mons.status).toBe(200);
    expect(mons.body.monitors.length).toBeGreaterThanOrEqual(5);
    expect(mons.body.monitors.some((m: { display_kind?: string }) => m.display_kind === "dns")).toBe(true);

    const inc = await c.get("/v1/orgs/kola-demo-showcase/incidents/1");
    expect(inc.status).toBe(200);
    expect(inc.body.incident.title).toContain("Checkout API");

    const replay = await c.get("/v1/orgs/kola-demo-showcase/incidents/1/replay");
    expect(replay.status).toBe(200);
    expect(replay.body.checks.length).toBeGreaterThan(0);

    // Demo viewer cannot mutate monitors
    const write = await c.post("/v1/orgs/kola-demo-showcase/monitors", { name: "Nope", url: "https://example.com" });
    expect(write.status).toBe(403);
  });
});

describe("DNS checks, usage telemetry, and alert previews", () => {
  it("creates and updates DNS record monitors and reports usage and live alert previews", async () => {
    const mockReq = async () => ({
      status: 200,
      headers: {},
      url: "https://cloudflare-dns.com/dns-query",
      ms: 28,
      timings: null,
      body: JSON.stringify({ Status: 0, Answer: [{ name: "api.example.com.", type: 1, TTL: 300, data: "93.184.215.14" }] }),
    });
    const customApp = createApp({ db, sealer, guard: localOnly, secureCookies: false, probeToken: PROBE_TOKEN, request: mockReq });
    const { email } = await signup("Chidi Okafor", "DNS & Telemetry Org");
    const c = client(customApp);
    await c.post("/v1/signin", { email, password: "correct horse battery" });
    const org = (await c.get("/v1/me")).body.orgs[0].slug as string;

    const tested = await c.post(`/v1/orgs/${org}/dns/test`, { host: "api.example.com", record_type: "A", expected: "93.184", timeout_ms: 5000 });
    expect(tested.status).toBe(200);
    expect(tested.body.result.ok).toBe(true);
    expect(tested.body.result.answers[0]).toEqual({ data: "93.184.215.14", ttl: 300 });

    const created = await c.post(`/v1/orgs/${org}/dns`, {
      host: "api.example.com",
      record_type: "A",
      expected: "93.184.215.14",
      component: "API",
      regions: ["AFR", "WEUR"],
    });
    expect(created.status).toBe(201);
    expect(created.body.monitor.display_kind).toBe("dns");
    expect(created.body.monitor.dns).toEqual({ host: "api.example.com", record_type: "A" });

    const usage = await c.get(`/v1/orgs/${org}/usage`);
    expect(usage.status).toBe(200);
    expect(usage.body.monitors.by_kind.dns).toBe(1);
    expect(usage.body.plan.limits.monitors).toBe(50);

    const preview = await c.post(`/v1/orgs/${org}/alert-preview`, { event: "incident.opened", monitor_id: created.body.monitor.id });
    expect(preview.status).toBe(200);
    expect(preview.body.email.subject).toContain("DNS A · api.example.com");
    expect(preview.body.webhook.headers["beacon-signature"]).toMatch(/^t=\d+,v1=[0-9a-f]{64}$/);
    expect(preview.body.slack.text).toContain("Acknowledge:");
  });
});
