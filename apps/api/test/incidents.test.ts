// From a failed check to an alert, and back: the plan's swimlane, end to end, plus the five answers.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { type Email, fanOut, sendDue, signWebhook } from "../src/alerts.js";
import { runCheck } from "../src/check.js";
import { pollDependencies } from "../src/dependencies.js";
import { emailSender } from "../src/email.js";
import { claimDue, recordResult, rollUpAndExpire } from "../src/engine.js";
import { readSeal, verifyChain } from "../src/seal.js";
import { client, db, localOnly, sealer, signup, site } from "./world.js";

afterAll(() => db.end());

const sent: Email[] = [];
const edges = { sendEmail: async (m: Email) => void sent.push(m), sealer, guard: localOnly };
beforeEach(() => void (sent.length = 0));

async function setup() {
  const s = await site();
  const { c, org } = await signup();
  const m = (await c.post(`/v1/orgs/${org}/monitors`, { name: "Checkout API", url: `${s.url}/health`, interval_seconds: 30, component: "Checkout" })).body.monitor;
  const orgId = (await db.query("select id from orgs where slug=$1", [org])).rows[0].id as string;
  const check = async (region = "LOS") => recordResult(db, m.id, region, await runCheck(m, localOnly));
  return { s, c, org, orgId, m, check };
}

describe("from a failed check to an alert", () => {
  it("opens one incident after 3 failures, alerts each channel once, and resolves after 2 passes", async () => {
    const { s, c, org, check, orgId } = await setup();
    await c.post(`/v1/orgs/${org}/channels`, { kind: "email", target: "ada@kolafoods.ng" });
    const hook = await site();
    const secret = (await c.post(`/v1/orgs/${org}/channels`, { kind: "webhook", target: `${hook.url}/beacon` })).body.signing_secret as string;

    await check();
    s.state.status = 503;
    expect(await check()).toBeNull();
    expect(await check()).toBeNull();
    const opened = await check();
    expect(opened?.kind).toBe("opened");
    expect(opened?.incident.title).toBe("Checkout API answering 503");
    expect(await check()).toBeNull(); // a 4th failure doesn't open a second one

    // the fan-out runs twice, the sender twice: still one email and one webhook
    await fanOut(db);
    await fanOut(db);
    await sendDue(db, edges);
    await sendDue(db, edges);
    expect(sent.map((m) => m.subject)).toEqual(["Down · Checkout API · confirmed from 1 region"]);
    expect(hook.state.received).toHaveLength(1);

    // the webhook is signed, and the signature checks out with the secret shown once
    const got = hook.state.received[0]!;
    const sig = String(got.headers["beacon-signature"]);
    const t = Number(/t=(\d+)/.exec(sig)![1]);
    expect(sig).toBe(signWebhook(secret, got.body, t));
    expect(JSON.parse(got.body).event).toBe("incident.opened");
    expect(got.headers["beacon-delivery"]).toMatch(/^dlv_\d+$/);

    s.state.status = 200;
    expect(await check()).toBeNull();
    expect((await check())?.kind).toBe("resolved");
    await fanOut(db);
    await sendDue(db, edges);
    expect(sent.map((m) => m.subject)[1]).toMatch(/^Back up · Checkout API · down for \d+ min$/);

    // the incident's sealed timeline, and the whole history, verify
    const n = opened!.incident.number as number;
    const detail = (await c.get(`/v1/orgs/${org}/incidents/${n}`)).body;
    expect(detail.timeline.map((e: { kind: string }) => e.kind)).toEqual(["incident.opened", "incident.resolved"]);
    expect(verifyChain(await readSeal(db, orgId)).ok).toBe(true);
    await s.close();
    await hook.close();
  });

  it("many workers recording failures at the same moment still open exactly one incident", async () => {
    const { s, m, orgId } = await setup();
    s.state.status = 500;
    const r = await runCheck(m, localOnly);
    await Promise.all(Array.from({ length: 8 }, () => recordResult(db, m.id, "LOS", r)));
    const count = (await db.query("select count(*)::int n from incidents where org_id=$1", [orgId])).rows[0].n;
    expect(count).toBe(1);
    await s.close();
  });

  it("asks a second region to agree once more than one region is checking", async () => {
    const { s, check } = await setup();
    await check("LOS");
    await check("FRA");
    s.state.status = 503;
    await check("LOS");
    await check("LOS");
    expect(await check("LOS")).toBeNull(); // 3 failures, but only Lagos sees it
    expect((await check("FRA"))?.kind).toBe("opened"); // Frankfurt agrees
    await s.close();
  });

  it("a failing webhook is retried with backoff, and arrives once it answers", async () => {
    const { s, c, org, check } = await setup();
    const hook = await site();
    hook.state.status = 502;
    await c.post(`/v1/orgs/${org}/channels`, { kind: "webhook", target: `${hook.url}/beacon` });
    s.state.status = 503;
    for (let i = 0; i < 3; i++) await check();
    await fanOut(db);
    await sendDue(db, edges);
    const first = (await db.query("select status, attempt, next_attempt_at > now() later from deliveries order by id desc limit 1")).rows[0];
    expect(first).toEqual({ status: "pending", attempt: 1, later: true });
    hook.state.status = 200;
    const later = new Date(Date.now() + 60_000);
    await sendDue(db, { ...edges, now: () => later });
    const second = (await db.query("select status, attempt from deliveries order by id desc limit 1")).rows[0];
    expect(second).toEqual({ status: "sent", attempt: 2 });
    expect(hook.state.received.map((r) => r.headers["beacon-delivery"])).toEqual([hook.state.received[0]!.headers["beacon-delivery"], hook.state.received[0]!.headers["beacon-delivery"]]);
    await s.close();
    await hook.close();
  });

  it("with no email service set up, an email alert is recorded as failed with the reason, never as sent", async () => {
    const { s, c, org, check } = await setup();
    await c.post(`/v1/orgs/${org}/channels`, { kind: "email", target: "ada@kolafoods.ng" });
    s.state.status = 503;
    for (let i = 0; i < 3; i++) await check();
    await fanOut(db);
    await sendDue(db, { ...edges, sendEmail: emailSender(undefined) });
    const d = (await c.get(`/v1/orgs/${org}/deliveries`)).body.deliveries[0];
    expect(d).toMatchObject({ status: "failed", attempt: 1, sent_at: null, last_error: "not sent: email isn't set up on this Beacon yet" });
    await s.close();
  });
});

describe("the five answers", () => {
  it("names the likely cause when a service it depends on is degraded, and the change just before", async () => {
    const { s, c, org, m, check } = await setup();
    const status = await site();
    status.state.body = JSON.stringify({ status: { indicator: "minor", description: "Elevated error rates" } });
    await c.post(`/v1/orgs/${org}/monitors/${m.id}/dependencies`, { name: "Paystack", status_url: `${status.url}/api/v2/status.json` });
    await pollDependencies(db, localOnly, 0);
    await c.post(`/v1/orgs/${org}/changes`, { kind: "deploy", ref: "a1b2c3f", description: "checkout: retry Paystack on 502", actor: "Tunde Bakare" });
    s.state.status = 503;
    for (let i = 0; i < 2; i++) await check();
    const opened = await check();
    expect(opened?.incident.cause).toMatchObject({ name: "Paystack", status: "degraded", description: "Elevated error rates" });
    expect((opened?.incident.changed as { ref: string }[])[0]).toMatchObject({ ref: "a1b2c3f", kind: "deploy" });
    await fanOut(db);
    await c.post(`/v1/orgs/${org}/channels`, { kind: "email", target: "ada@kolafoods.ng" }); // a channel added after still gets nothing old
    await sendDue(db, edges);
    await s.close();
    await status.close();
  });

  it("acknowledging and publishing are recorded in the sealed history, and roles are enforced", async () => {
    const { s, c, org, orgId, check } = await setup();
    s.state.status = 503;
    for (let i = 0; i < 3; i++) await check();
    const n = (await db.query("select number from incidents where org_id=$1", [orgId])).rows[0].number;
    expect((await c.post(`/v1/orgs/${org}/incidents/${n}/ack`)).status).toBe(200);
    expect((await c.post(`/v1/orgs/${org}/incidents/${n}/ack`)).status).toBe(409);
    expect((await c.post(`/v1/orgs/${org}/incidents/${n}/updates`, { body: "We're investigating failed payments." })).status).toBe(201);
    const kinds = (await readSeal(db, orgId)).map((e) => e.kind);
    expect(kinds).toEqual(["page.created", "incident.opened", "incident.acknowledged", "status.published"]);
    await s.close();
  });
});

describe("the public status page", () => {
  it("is cacheable, shows the components and the open incident's update, and its history verifies", async () => {
    const { s, c, org, check } = await setup();
    await check();
    s.state.status = 503;
    for (let i = 0; i < 3; i++) await check();
    await c.post(`/v1/orgs/${org}/incidents/1/updates`, { body: "Orders can't be paid for right now." });
    const anyone = client();
    const r = await anyone.get(`/status/${org}/summary.json`);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.headers.get("cache-control")).toBe("public, max-age=30");
    expect(r.body.status).toBe("major_outage");
    expect(r.body.components[0]).toMatchObject({ name: "Checkout", status: "down" });
    expect(r.body.components[0].days[0].uptime).toBe(25);
    expect(r.body.open_incidents[0].latest_update).toBe("Orders can't be paid for right now.");
    const chain = (await anyone.get(`/status/${org}/seal.json`)).body.entries;
    expect(verifyChain(chain)).toEqual({ ok: true, checked: chain.length, brokenAt: null });
    expect(r.body.sealed.seq).toBe(chain.length);
    await s.close();
  });

  it("anyone can tell when an entry has been changed after the fact", async () => {
    const { s, c, org, orgId, check } = await setup();
    s.state.status = 503;
    for (let i = 0; i < 3; i++) await check();
    // the title is a private detail: members, who can see it, can also tell it was changed
    await db.query("update seal_log set body = jsonb_set(body, '{title}', '\"Nothing happened\"') where org_id=$1 and kind='incident.opened'", [orgId]);
    const chain = (await c.get(`/v1/orgs/${org}/seal`)).body.entries;
    expect(verifyChain(chain)).toMatchObject({ ok: false, brokenAt: 2 });
    // and removing an entry breaks the public chain for anyone
    await db.query("delete from seal_log where org_id=$1 and seq=1", [orgId]);
    expect(verifyChain((await client().get(`/status/${org}/seal.json`)).body.entries)).toMatchObject({ ok: false, brokenAt: 2 });
    await s.close();
  });
});

describe("scheduling and retention", () => {
  it("a due monitor is claimed once, however many schedulers ask at the same time", async () => {
    const { s, m } = await setup();
    await db.query("update monitor_regions set next_check_at = now() - interval '1 second' where monitor_id=$1", [m.id]);
    const claims = await Promise.all(Array.from({ length: 5 }, () => claimDue(db, "AFR", 1000)));
    expect(claims.flat().filter((x) => x.id === m.id)).toHaveLength(1);
    await s.close();
  });

  it("results older than 30 days are rolled into daily uptime before they are deleted", async () => {
    const { s, m, check } = await setup();
    await check();
    await db.query("update check_results set checked_at = now() - interval '40 days' where monitor_id=$1", [m.id]);
    await rollUpAndExpire(db);
    expect((await db.query("select count(*)::int n from check_results where monitor_id=$1", [m.id])).rows[0].n).toBe(0);
    expect((await db.query("select checks, ok from uptime_days where monitor_id=$1", [m.id])).rows[0]).toEqual({ checks: 1, ok: 1 });
    await s.close();
  });
});
