// Planned maintenance, heartbeats, certificate and domain expiry, postmortems and reports.
import { afterAll, describe, expect, it } from "vitest";
import { runCheck } from "../src/check.js";
import { recordResult } from "../src/engine.js";
import type { Requester } from "../src/net.js";
import { expirySweep, heartbeatSweep } from "../src/watchers.js";
import { app, client, db, localOnly, signup, site } from "./world.js";

afterAll(() => db.end());
const H = 3_600_000;
const D = 86_400_000;

async function withSite(name = "Checkout API") {
  const s = await site();
  const o = await signup();
  const m = (await o.c.post(`/v1/orgs/${o.org}/monitors`, { name, url: `${s.url}/health`, interval_seconds: 30, component: "Checkout" })).body.monitor;
  const check = async (at = new Date()) => recordResult(db, m.id, "LOS", await runCheck(m, localOnly), at);
  return { ...o, s, m, check };
}
const open = async (c: ReturnType<typeof client>, org: string) => (await c.get(`/v1/orgs/${org}/incidents`)).body.incidents.filter((i: { status: string }) => i.status === "open");

describe("planned maintenance", () => {
  it("keeps failures from paging anyone while it lasts, says so publicly, and once cancelled the next failure opens an incident", async () => {
    const { c, org, s, m, check } = await withSite();
    const viewer = await signup("Viewer", "Elsewhere");
    await c.post(`/v1/orgs/${org}/members`, { email: viewer.email, role: "viewer" });
    const body = { title: "Database upgrade", notice: "Checkout may pause for a few minutes.", starts_at: new Date(Date.now() - 60_000).toISOString(), ends_at: new Date(Date.now() + H).toISOString(), monitor_ids: [m.id] };
    expect((await viewer.c.post(`/v1/orgs/${org}/maintenance`, body)).status).toBe(403);
    const other = await withSite();
    expect((await c.post(`/v1/orgs/${org}/maintenance`, { ...body, monitor_ids: [other.m.id] })).status).toBe(422);
    const w = (await c.post(`/v1/orgs/${org}/maintenance`, body)).body.maintenance;
    s.state.status = 503;
    for (let i = 0; i < 4; i++) await check();
    expect(await open(c, org)).toHaveLength(0);
    expect((await c.get(`/v1/orgs/${org}/monitors`)).body.monitors[0].in_maintenance).toBe(true);
    const summary = (await client().get(`/status/${org}/summary.json`)).body;
    expect(summary.maintenance).toMatchObject([{ title: "Database upgrade", notice: "Checkout may pause for a few minutes.", active: true }]);
    const pub = JSON.stringify((await client().get(`/status/${org}/seal.json`)).body.entries);
    expect(pub).toContain("Database upgrade");
    expect((await c.call("DELETE", `/v1/orgs/${org}/maintenance/${w.id}`)).status).toBe(200);
    await check();
    expect(await open(c, org)).toHaveLength(1);
    await s.close();
    await other.s.close();
  });
});

describe("heartbeats", () => {
  it("a job checks in at its own address; a missed deadline opens an incident, and the next check-in resolves it", async () => {
    const { c, org } = await signup();
    const out = (await c.post(`/v1/orgs/${org}/heartbeats`, { name: "Nightly backup", every_seconds: 3600, grace_seconds: 600 })).body;
    const token = out.ping_url.split("/hb/")[1];
    expect(out.monitor).toMatchObject({ kind: "heartbeat", interval_seconds: 3600, grace_seconds: 600 });
    const ping = (path: string, init?: RequestInit) => app.request(`/hb/${path}`, init);
    expect((await ping(token)).status).toBe(200);
    expect((await ping("not-a-real-token")).status).toBe(404);
    expect(await heartbeatSweep(db, new Date(Date.now() + 30 * 60_000))).toBe(0); // within the hour and its grace: fine
    await heartbeatSweep(db, new Date(Date.now() + H + 11 * 60_000));
    const [inc] = await open(c, org);
    expect(inc).toMatchObject({ title: "Nightly backup missed its check-in", regions: ["PING"] });
    expect((await ping(token, { method: "POST" })).status).toBe(200);
    expect(await open(c, org)).toHaveLength(0);
    expect((await ping(`${token}/fail`, { method: "POST", body: "disk full" })).status).toBe(200);
    expect((await open(c, org))[0].title).toBe("Nightly backup reported a failure");
    const results = (await c.get(`/v1/orgs/${org}/monitors/${out.monitor.id}`)).body.results;
    expect(results.find((r: { error: string | null }) => r.error?.startsWith("The job"))?.error).toBe("The job reported a failure: disk full");
  });
});

describe("certificate and domain expiry", () => {
  const fake = (answers: Record<string, [number, unknown]>): Requester => async (url) => {
    const key = Object.keys(answers).find((k) => url.includes(k))!;
    const [status, body] = answers[key]!;
    return { status, headers: {}, body: JSON.stringify(body), timings: null, ms: 1, url };
  };
  it("reads when a domain and a certificate run out, opens an incident inside the warning, resolves once renewed, and says why when it can't read", async () => {
    const { c, org } = await signup();
    const dom = (await c.post(`/v1/orgs/${org}/expiry`, { kind: "domain", host: "kolafoods.ng" })).body.monitor;
    const cert = (await c.post(`/v1/orgs/${org}/expiry`, { kind: "tls", host: "shop.kolafoods.ng", warn_days: 14 })).body.monitor;
    expect(dom).toMatchObject({ kind: "domain", name: "Domain · kolafoods.ng", warn_days: 30 });
    expect((await c.post(`/v1/orgs/${org}/expiry`, { kind: "tls", host: "https://x.com/path" })).status).toBe(422);
    const now = new Date();
    const soon = new Date(now.getTime() + 10 * D).toISOString();
    const later = new Date(now.getTime() + 200 * D).toISOString().slice(0, 19);
    await expirySweep(db, fake({ "rdap.org": [200, { events: [{ eventAction: "expiration", eventDate: soon }] }], "crt.sh": [200, [{ name_value: "*.kolafoods.ng\nkolafoods.ng", not_after: later }, { name_value: "other.ng", not_after: soon.slice(0, 19) }]] }), undefined, now);
    const incs = await open(c, org);
    expect(incs.map((i: { title: string }) => i.title)).toEqual([`Domain · kolafoods.ng: runs out in 10 days, on ${soon.slice(0, 10)}`]);
    const certNow = (await c.get(`/v1/orgs/${org}/monitors/${cert.id}`)).body.monitor;
    expect(certNow.state).toBe("up");
    expect(certNow.expires_at.slice(0, 10)).toBe(later.slice(0, 10));
    // renewed: the next reading (12 hours on) resolves it
    await expirySweep(db, fake({ "rdap.org": [200, { events: [{ eventAction: "expiration", eventDate: new Date(now.getTime() + 400 * D).toISOString() }] }], "crt.sh": [200, []] }), undefined, new Date(now.getTime() + 13 * H));
    expect(await open(c, org)).toHaveLength(0);
    const certAfter = (await c.get(`/v1/orgs/${org}/monitors/${cert.id}`)).body.monitor;
    expect(certAfter.watch_note).toBe("no current certificate for shop.kolafoods.ng is in the public logs");
    expect(certAfter.state).toBe("up"); // not being able to read the logs alarms nobody
  });
});

describe("postmortems", () => {
  it("are written by responders, need a summary to publish, and publish only what customers should read", async () => {
    const { c, org, s, check } = await withSite();
    s.state.status = 503;
    for (let i = 0; i < 3; i++) await check();
    s.state.status = 200;
    await check();
    await check();
    const pm = `/v1/orgs/${org}/incidents/1/postmortem`;
    expect((await c.get(pm)).body.postmortem).toBeNull();
    await c.call("PUT", pm, { summary: "", cause: "A bad deploy", actions: [{ text: "Compare flags before deploys", owner: "Chioma" }] });
    expect((await c.post(`${pm}/publish`)).status).toBe(422);
    await c.call("PUT", pm, { summary: "Checkout failed for 4 minutes.", cause: "A deploy shipped without its flag.", went_well: "Paged once.", actions: [{ text: "Compare flags before deploys", owner: "Chioma", due: "15 Nov" }] });
    expect((await c.post(`${pm}/publish`)).status).toBe(200);
    expect((await c.get(`/v1/orgs/${org}/postmortems`)).body.incidents[0]).toMatchObject({ number: 1, written: true });
    const pub = (await client().get(`/status/${org}/seal.json`)).body.entries.at(-1);
    expect(pub).toMatchObject({ kind: "postmortem.published", body: { incident: 1, summary: "Checkout failed for 4 minutes.", cause: "A deploy shipped without its flag." } });
    expect(JSON.stringify(pub)).not.toContain("Chioma");
    await s.close();
  });
});

describe("reports", () => {
  it("give each component's uptime against the promise, its downtime and incidents, and how fast incidents were answered", async () => {
    const { c, org, s, check } = await withSite();
    await check();
    s.state.status = 503;
    for (let i = 0; i < 3; i++) await check();
    await c.post(`/v1/orgs/${org}/incidents/1/ack`);
    const r = (await c.get(`/v1/orgs/${org}/reports`)).body;
    expect(r.sla_target).toBe(99.9);
    expect(r.components).toMatchObject([{ name: "Checkout", uptime: 25, checks: 4, incidents: 1, met: false }]);
    expect(r.answering).toMatchObject({ incidents: 1 });
    expect(r.answering.ack_seconds).toBeGreaterThanOrEqual(0);
    expect((await c.call("PATCH", `/v1/orgs/${org}/settings`, { sla_target: 20 })).status).toBe(422);
    expect((await c.call("PATCH", `/v1/orgs/${org}/settings`, { sla_target: 99.5 })).body).toEqual({ sla_target: 99.5 });
    expect((await c.get(`/v1/orgs/${org}/reports?from=2026-01-01&to=2026-12-31`)).status).toBe(422);
    await s.close();
  });
});
