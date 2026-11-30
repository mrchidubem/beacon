// Tests for Beacon's World-First Reliability Suite:
// Instant Ping, Rich JSONPath/Header/Regex Assertions + Dynamic Vars, cURL Parser,
// Monitors-as-Code Sync/Export + OpenAPI Discovery, Google SRE Burn Rate, Signed .ics Rota Feeds,
// RSS/Atom Status Syndication, Multi-Region Layer-4 TCP Sockets, and Inbound Alert Webhooks (Sentry/Grafana/GitHub).
import net, { type AddressInfo } from "node:net";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { UnsafeTarget } from "../src/net.js";
import { computeSreBurn, parseCurl } from "../src/suite.js";
import { heartbeatSweep } from "../src/watchers.js";
import { client, db, localOnly, PROBE_TOKEN, sealer, signup } from "./world.js";

afterAll(() => db.end());

describe("instant ping, rich assertions, dynamic vars, and cURL parser", () => {
  it("normalizes domains and blocks private SSRF addresses on /v1/public/ping", async () => {
    const mockReq = async (url: string) => {
      if (url.includes("169.254.169.254")) throw new UnsafeTarget("169.254.169.254");
      return {
        status: 200,
        headers: { "content-type": "application/json", server: "cloudflare", "set-cookie": "secret=1" },
        url,
        ms: 34,
        timings: { dns: 4, connect: 8, tls: 10, wait: 9, download: 3 },
        body: '{"status":"healthy","region":"WEUR"}',
      };
    };
    const app = createApp({ db, sealer, guard: localOnly, secureCookies: false, probeToken: PROBE_TOKEN, request: mockReq });
    const c = client(app);

    const ok = await c.post("/v1/public/ping", { url: "api.kolafoods.ng/health" });
    expect(ok.status).toBe(200);
    expect(ok.body.result.ok).toBe(true);
    expect(ok.body.result.url).toBe("https://api.kolafoods.ng/health");
    expect(ok.body.result.headers["content-type"]).toBe("application/json");
    expect(ok.body.result.headers["set-cookie"]).toBeUndefined();

    const blocked = await c.post("/v1/public/ping", { url: "http://169.254.169.254/latest/meta-data" });
    expect(blocked.status).toBe(200);
    expect(blocked.body.result.ok).toBe(false);
    expect(blocked.body.result.error).toContain("Refused");
  });

  it("evaluates JSONPath, header, numeric, and regex assertions and expands {{$uuid}} dynamic variables", async () => {
    const seenBodies: string[] = [];
    const mockReq = async (url: string, init?: { body?: string; headers?: Record<string, string> }) => {
      if (init?.body) seenBodies.push(init.body);
      return {
        status: 201,
        headers: { "content-type": "application/json; charset=utf-8", "x-ratelimit-remaining": "95" },
        url,
        ms: 42,
        timings: null,
        body: JSON.stringify({ ok: true, data: { lag_ms: 14, order_code: "ORD-9021" } }),
      };
    };
    const app = createApp({ db, sealer, guard: localOnly, secureCookies: false, probeToken: PROBE_TOKEN, request: mockReq });
    const { email } = await signup("Adaeze Obi", "Assertions Lab");
    const c = client(app);
    await c.post("/v1/signin", { email, password: "correct horse battery" });
    const org = (await c.get("/v1/me")).body.orgs[0].slug as string;

    const curlParsed = parseCurl(`curl -X POST 'https://api.kolafoods.ng/v1/orders' -H 'Authorization: Bearer tok_123' -d '{"idempotency":"{{$uuid}}"}'`);
    expect(curlParsed.method).toBe("POST");
    expect(curlParsed.headers.Authorization).toBe("Bearer tok_123");

    const apiParsed = await c.post(`/v1/orgs/${org}/curl/parse`, { command: `curl -u user:pass https://api.example.com/ping` });
    expect(apiParsed.status).toBe(200);
    expect(apiParsed.body.parsed.headers.authorization).toMatch(/^Basic /);

    const ran = await c.post(`/v1/orgs/${org}/api-checks/test`, {
      timeout_ms: 10_000,
      max_latency_ms: 2000,
      steps: [
        {
          name: "Create synthetic order",
          method: "POST",
          url: "https://api.kolafoods.ng/v1/orders?req={{$timestamp}}",
          headers: { "Idempotency-Key": "{{$uuid}}" },
          body: '{"trace":"{{$uuid}}"}',
          expect_status: 201,
          assertions: [
            { source: "header", target: "content-type", op: "contains", value: "application/json" },
            { source: "json", target: "$.ok", op: "equals", value: "true" },
            { source: "json", target: "$.data.lag_ms", op: "lt", value: "50" },
            { source: "json", target: "$.data.order_code", op: "matches", value: "^ORD-\\d+$" },
          ],
          extract: { code: "$.data.order_code" },
        },
      ],
    });
    expect(ran.status).toBe(200);
    expect(ran.body.result.ok).toBe(true);
    expect(ran.body.result.steps[0].assertions_passed).toBe(4);
    expect(seenBodies[0]).toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
  });
});

describe("monitors-as-code, OpenAPI discovery, SRE burn rate, iCal, and RSS/Atom feeds", () => {
  it("syncs monitors via API key, discovers OpenAPI endpoints, computes SRE burn, and serves .ics + RSS/Atom", async () => {
    const app = createApp({ db, sealer, guard: localOnly, secureCookies: false, probeToken: PROBE_TOKEN });
    const { email } = await signup("Tunde Bakare", "GitOps Cloud");
    const c = client(app);
    await c.post("/v1/signin", { email, password: "correct horse battery" });
    const me = (await c.get("/v1/me")).body;
    const org = me.orgs[0].slug as string;

    // Create API key with monitors:write & monitors:read scopes
    const keyRes = await c.post(`/v1/orgs/${org}/api-keys`, { name: "github-actions", scopes: ["monitors:read", "monitors:write"] });
    expect(keyRes.status).toBe(201);
    const apiKey = keyRes.body.key as string;

    // Discover & sync from an OpenAPI 3.0 spec using Bearer API key
    const openApiSync = await app.request(`http://beacon.test/v1/orgs/${org}/monitors/sync`, {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        regions: ["AFR", "WEUR", "APAC"],
        openapi: {
          openapi: "3.0.3",
          servers: [{ url: "https://api.gitopscloud.com" }],
          paths: {
            "/health": { get: { summary: "Gateway Health", tags: ["Core API"], responses: { "200": {} } } },
            "/v1/catalog": { get: { summary: "Product Catalog", tags: ["Store"], responses: { "200": {} } } },
            "/v1/orders/{id}": { get: { summary: "Parameterized Ignored", responses: { "200": {} } } },
          },
        },
      }),
    });
    expect(openApiSync.status).toBe(200);
    const syncBody = await openApiSync.json();
    expect(syncBody.created).toBe(2);

    // Export pack and re-sync idempotently (updates existing 2, creates 0)
    const expRes = await app.request(`http://beacon.test/v1/orgs/${org}/monitors/export`, {
      headers: { authorization: `Bearer ${apiKey}` },
    });
    expect(expRes.status).toBe(200);
    const exported = await expRes.json();
    expect(exported.monitors).toHaveLength(2);

    const resync = await app.request(`http://beacon.test/v1/orgs/${org}/monitors/sync`, {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ monitors: exported.monitors }),
    });
    expect((await resync.json()).updated).toBe(2);

    // SRE Burn Rate math + /reports
    const fastBurn = computeSreBurn({ slaTarget: 99.9, total1h: 100, fail1h: 5, total6h: 600, fail6h: 10, total24h: 2400, fail24h: 12, total30d: 10_000, fail30d: 12 });
    expect(fastBurn.state).toBe("critical");
    expect(fastBurn.burn_1h).toBeGreaterThan(14.4);

    const rep = await c.get(`/v1/orgs/${org}/reports`);
    expect(rep.status).toBe(200);
    expect(rep.body.sre_burn.state).toBe("healthy");
    expect(rep.body.seal_head.seq).toBeGreaterThanOrEqual(1);

    // Create rota and fetch signed RFC 5545 .ics calendar feed
    const rota = await c.post(`/v1/orgs/${org}/schedules`, {
      name: "Primary SRE",
      starts_at: new Date().toISOString(),
      shift_hours: 12,
      participants: [me.id],
    });
    expect(rota.status).toBe(201);
    const schedules = (await c.get(`/v1/orgs/${org}/schedules`)).body.schedules;
    const icsUrl = new URL(schedules[0].ics_url);
    const icsRes = await app.request(`http://beacon.test${icsUrl.pathname}${icsUrl.search}`);
    expect(icsRes.status).toBe(200);
    expect(icsRes.headers.get("content-type")).toContain("text/calendar");
    const icsText = await icsRes.text();
    expect(icsText).toContain("BEGIN:VCALENDAR");
    expect(icsText).toContain("On-Call: Tunde Bakare (Primary SRE)");

    // Invalid signature must 404
    const badIcs = await app.request(`http://beacon.test${icsUrl.pathname}?sig=tampered`);
    expect(badIcs.status).toBe(404);

    // Public RSS 2.0 & Atom 1.0 status feeds
    const rss = await app.request(`http://beacon.test/status/${org}/rss.xml`);
    expect(rss.status).toBe(200);
    expect(rss.headers.get("content-type")).toContain("application/rss+xml");
    expect(await rss.text()).toContain("<rss version=\"2.0\"");

    const atom = await app.request(`http://beacon.test/status/${org}/atom.xml`);
    expect(atom.status).toBe(200);
    expect(atom.headers.get("content-type")).toContain("application/atom+xml");
    expect(await atom.text()).toContain("<feed xmlns=\"http://www.w3.org/2005/Atom\">");
  });
});

describe("layer-4 TCP socket checks and inbound alert webhooks (Sentry & Grafana)", () => {
  it("probes a real TCP socket with banner validation, blocks SSRF & port 25, and exports/syncs TCP checks", async () => {
    const tcpServer = net.createServer((sock) => {
      sock.on("data", (chunk) => {
        if (chunk.toString("utf8").includes("PING")) {
          sock.write("+PONG beacon-redis\r\n");
        }
      });
    });
    await new Promise<void>((r) => tcpServer.listen(0, "127.0.0.1", r));
    const tcpPort = (tcpServer.address() as AddressInfo).port;

    try {
      const app = createApp({ db, sealer, guard: localOnly, secureCookies: false, probeToken: PROBE_TOKEN });
      const { email } = await signup("Chinedu Eze", "Socket Ops");
      const c = client(app);
      await c.post("/v1/signin", { email, password: "correct horse battery" });
      const org = (await c.get("/v1/me")).body.orgs[0].slug as string;

      // Live TCP test against real socket with probe payload + banner check
      const okTest = await c.post(`/v1/orgs/${org}/tcp/test`, {
        host: "127.0.0.1",
        port: tcpPort,
        tls: false,
        send: "PING\r\n",
        expect_banner: "+PONG",
      });
      expect(okTest.status).toBe(200);
      expect(okTest.body.result.ok).toBe(true);
      expect(okTest.body.result.banner).toContain("+PONG beacon-redis");

      // Failing banner check
      const badBanner = await c.post(`/v1/orgs/${org}/tcp/test`, {
        host: "127.0.0.1",
        port: tcpPort,
        tls: false,
        send: "PING\r\n",
        expect_banner: "SSH-2.0",
      });
      expect(badBanner.status).toBe(200);
      expect(badBanner.body.result.ok).toBe(false);

      // SSRF private IP blocked (10.0.0.1 is rejected by localOnly)
      const ssrfBlocked = await c.post(`/v1/orgs/${org}/tcp/test`, {
        host: "10.0.0.1",
        port: 6379,
        tls: false,
      });
      expect(ssrfBlocked.status).toBe(200);
      expect(ssrfBlocked.body.result.ok).toBe(false);
      expect(ssrfBlocked.body.result.error).toMatch(/refused/i);

      // Port 25 rejected by schema validation
      const smtp25 = await c.post(`/v1/orgs/${org}/tcp`, {
        host: "127.0.0.1",
        port: 25,
        regions: ["AFR"],
      });
      expect(smtp25.status).toBe(422);

      // Create persistent TCP monitor and verify enrichment + export
      const created = await c.post(`/v1/orgs/${org}/tcp`, {
        name: "Redis Primary Socket",
        host: "127.0.0.1",
        port: tcpPort,
        tls: false,
        send: "PING\r\n",
        expect_banner: "+PONG",
        regions: ["AFR", "WEUR"],
      });
      expect(created.status).toBe(201);
      expect(created.body.monitor.tcp).toMatchObject({ host: "127.0.0.1", port: tcpPort, tls: false });

      const exp = await c.get(`/v1/orgs/${org}/monitors/export`);
      expect(exp.body.monitors[0]).toMatchObject({ kind: "tcp", host: "127.0.0.1", port: tcpPort });
    } finally {
      await new Promise<void>((r) => tcpServer.close(() => r()));
    }
  });

  it("ingests Sentry and Grafana Alertmanager inbound webhooks to open and auto-resolve incidents without cron sweep false alarms", async () => {
    const app = createApp({ db, sealer, guard: localOnly, secureCookies: false, probeToken: PROBE_TOKEN });
    const { email } = await signup("Ngozi Nwosu", "Webhook Ops");
    const c = client(app);
    await c.post("/v1/signin", { email, password: "correct horse battery" });
    const org = (await c.get("/v1/me")).body.orgs[0].slug as string;

    const created = await c.post(`/v1/orgs/${org}/inbound`, {
      name: "Sentry Production Errors",
      provider: "sentry",
      component: "Core API",
    });
    expect(created.status).toBe(201);
    expect(created.body.monitor.inbound).toEqual({ provider: "sentry" });

    const pingUrl = new URL(created.body.webhook_url as string);
    expect(pingUrl.pathname).toMatch(/^\/hb\/in\/[A-Za-z0-9_-]+$/);

    // Heartbeat sweep must NEVER treat inbound webhooks (next_due_at IS NULL) as missed cron check-ins
    await heartbeatSweep(db, new Date(Date.now() + 86_400_000));
    expect((await c.get(`/v1/orgs/${org}/incidents`)).body.incidents).toHaveLength(0);

    // 1. Sentry triggered webhook opens incident immediately & seals audit log
    const fireRes = await app.request(`http://beacon.test${pingUrl.pathname}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "triggered",
        data: { issue: { title: "TypeError: Cannot read properties of undefined (checkout.ts)" } },
      }),
    });
    expect(fireRes.status).toBe(200);
    expect(await fireRes.json()).toMatchObject({ ok: true, state: "firing", provider: "sentry" });

    const openIncs = (await c.get(`/v1/orgs/${org}/incidents?status=open`)).body.incidents;
    expect(openIncs).toHaveLength(1);
    expect(openIncs[0].title).toContain("Sentry Production Errors:");
    expect(openIncs[0].title).toContain("TypeError: Cannot read properties of undefined");

    // 2. Grafana / Alertmanager resolved payload closes the incident cleanly
    const resolveRes = await app.request(`http://beacon.test${pingUrl.pathname}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        status: "resolved",
        alerts: [{ status: "resolved", labels: { alertname: "HighErrorRate" }, annotations: { summary: "Error rate back below 0.1%" } }],
      }),
    });
    expect(resolveRes.status).toBe(200);
    expect(await resolveRes.json()).toMatchObject({ ok: true, state: "resolved" });

    expect((await c.get(`/v1/orgs/${org}/incidents?status=open`)).body.incidents).toHaveLength(0);
    expect((await c.get(`/v1/orgs/${org}/incidents?status=resolved`)).body.incidents).toHaveLength(1);
  });
});
