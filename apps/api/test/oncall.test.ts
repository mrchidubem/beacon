// On-call and escalation: who is on call, steps that fire once and stop when someone answers, people's own
// contacts, Slack/Discord/Telegram, and acknowledging from the alert itself.
import { afterAll, describe, expect, it } from "vitest";
import { ackToken, type Email, fanOut, sendDue } from "../src/alerts.js";
import { runCheck } from "../src/check.js";
import { recordResult } from "../src/engine.js";
import { escalate, onCallAt, upcoming } from "../src/escalation.js";
import { readSeal, verifyChain } from "../src/seal.js";
import { app, client, db, localOnly, sealer, signup, site } from "./world.js";

afterAll(() => db.end());
const edges = { sendEmail: async (_: Email) => {}, sealer, guard: localOnly, appUrl: "https://beacon.test" };
const H = 3_600_000;

describe("who is on call", () => {
  const s = { id: "s", starts_at: "2026-11-02T08:00:00Z", shift_hours: 24, participants: ["ada", "femi", "chioma"] };
  it("takes turns one shift each, before and after the first handover", () => {
    expect(onCallAt(s, [], new Date("2026-11-02T09:00:00Z")).user_id).toBe("ada");
    expect(onCallAt(s, [], new Date("2026-11-03T08:00:00Z")).user_id).toBe("femi");
    expect(onCallAt(s, [], new Date("2026-11-05T07:59:00Z")).user_id).toBe("chioma");
    expect(onCallAt(s, [], new Date("2026-11-05T08:00:00Z")).user_id).toBe("ada");
    expect(onCallAt(s, [], new Date("2026-11-01T09:00:00Z")).user_id).toBe("chioma");
  });
  it("an override covers part of a shift, the newest override wins, and the rota shows it", () => {
    const o = [
      { user_id: "tunde", starts_at: "2026-11-02T12:00:00Z", ends_at: "2026-11-02T18:00:00Z", created_at: "2026-11-01T00:00:00Z" },
      { user_id: "bola", starts_at: "2026-11-02T14:00:00Z", ends_at: "2026-11-02T15:00:00Z", created_at: "2026-11-01T01:00:00Z" },
    ];
    expect(onCallAt(s, o, new Date("2026-11-02T13:00:00Z"))).toMatchObject({ user_id: "tunde", override: true });
    expect(onCallAt(s, o, new Date("2026-11-02T14:30:00Z")).user_id).toBe("bola");
    const rota = upcoming(s, o, new Date("2026-11-02T09:00:00Z"), 5).map((x) => [x.user_id, x.from.toISOString().slice(11, 16), x.until.toISOString().slice(5, 16)]);
    expect(rota).toEqual([["ada", "09:00", "11-02T12:00"], ["tunde", "12:00", "11-02T14:00"], ["bola", "14:00", "11-02T15:00"], ["tunde", "15:00", "11-02T18:00"], ["ada", "18:00", "11-03T08:00"]]);
  });
});

/** An organisation with an owner (Ada) and a responder (Femi), and a monitor on a local site we control. */
async function team() {
  const s = await site();
  const owner = await signup("Ada Obi", "Oncall Org");
  const femi = await signup("Femi Adeyemi", "Femi's own");
  await owner.c.post(`/v1/orgs/${owner.org}/members`, { email: femi.email, role: "responder" });
  const ids = Object.fromEntries((await owner.c.get(`/v1/orgs/${owner.org}/members`)).body.members.map((m: { name: string; id: string }) => [m.name, m.id]));
  const m = (await owner.c.post(`/v1/orgs/${owner.org}/monitors`, { name: "Checkout API", url: `${s.url}/health`, interval_seconds: 30 })).body.monitor;
  const check = async () => recordResult(db, m.id, "LOS", await runCheck(m, localOnly));
  return { s, owner, femi, ids, m, check, org: owner.org };
}

describe("rotas", () => {
  it("admins make rotas of members only; responders cover shifts only for themselves; viewers change nothing", async () => {
    const { owner, femi, ids, org, s } = await team();
    const stranger = await signup("Stranger", "Other");
    const strangerId = (await stranger.c.get("/v1/me")).body.id;
    const body = { name: "Checkout", starts_at: new Date(Date.now() - H).toISOString(), shift_hours: 24, participants: [ids["Femi Adeyemi"], ids["Ada Obi"]] };
    expect((await owner.c.post(`/v1/orgs/${org}/schedules`, { ...body, participants: [strangerId] })).status).toBe(422);
    expect((await femi.c.post(`/v1/orgs/${org}/schedules`, body)).status).toBe(403);
    const sch = (await owner.c.post(`/v1/orgs/${org}/schedules`, body)).body.schedule;
    const list = (await femi.c.get(`/v1/orgs/${org}/schedules`)).body;
    expect(list.schedules[0].now.user_id).toBe(ids["Femi Adeyemi"]);
    expect(list.names[ids["Femi Adeyemi"]]).toBe("Femi Adeyemi");
    const cover = (who: string) => ({ user_id: who, starts_at: new Date(Date.now() - 60_000).toISOString(), ends_at: new Date(Date.now() + H).toISOString(), reason: "swap" });
    expect((await femi.c.post(`/v1/orgs/${org}/schedules/${sch.id}/overrides`, cover(ids["Ada Obi"]))).status).toBe(403);
    expect((await femi.c.post(`/v1/orgs/${org}/schedules/${sch.id}/overrides`, cover(ids["Femi Adeyemi"]))).status).toBe(201);
    const o = (await owner.c.post(`/v1/orgs/${org}/schedules/${sch.id}/overrides`, cover(ids["Ada Obi"]))).body.override;
    expect((await owner.c.get(`/v1/orgs/${org}/schedules`)).body.schedules[0].now).toMatchObject({ user_id: ids["Ada Obi"], override: true });
    expect((await femi.c.call("DELETE", `/v1/orgs/${org}/overrides/${o.id}`)).status).toBe(403);
    expect((await owner.c.call("DELETE", `/v1/orgs/${org}/overrides/${o.id}`)).status).toBe(200);
    expect((await stranger.c.get(`/v1/orgs/${org}/schedules`)).status).toBe(404);
    await s.close();
  });
});

describe("channels", () => {
  it("checks Slack, Discord and Telegram details, and never shows a webhook address that is itself a secret", async () => {
    const { owner, femi, org, s } = await team();
    const slackUrl = "https://hooks.slack.com/services/T000/B000/abcdefghijklmnopqrstuvwx";
    expect((await owner.c.post(`/v1/orgs/${org}/channels`, { kind: "slack", target: "https://evil.example/services/x" })).status).toBe(422);
    expect((await owner.c.post(`/v1/orgs/${org}/channels`, { kind: "discord", target: "https://discord.com/not-a-webhook" })).status).toBe(422);
    expect((await owner.c.post(`/v1/orgs/${org}/channels`, { kind: "telegram", target: "12345", token: "not a token" })).status).toBe(422);
    const slack = (await owner.c.post(`/v1/orgs/${org}/channels`, { kind: "slack", target: slackUrl })).body.channel;
    expect(slack.target).toBe("hooks.slack.com/services/T000/…uvwx");
    const listed = JSON.stringify((await femi.c.get(`/v1/orgs/${org}/channels`)).body);
    expect(listed).not.toContain("abcdefghijklmnop");
    const stored = (await db.query("select secret_sealed from alert_channels where id=$1", [slack.id])).rows[0].secret_sealed;
    expect(sealer.unseal(stored)).toBe(slackUrl);
    // responders can't add the organisation's channels, but anyone can add their own contact
    expect((await femi.c.post(`/v1/orgs/${org}/channels`, { kind: "email", target: "femi@example.com" })).status).toBe(403);
    const mine = (await femi.c.post(`/v1/orgs/${org}/channels`, { kind: "email", target: "femi@example.com", personal: true })).body.channel;
    expect(mine.user_id).toBeTruthy();
    // and remove it; the owner can't be stopped from removing an organisation channel, Femi can't remove it
    expect((await femi.c.call("DELETE", `/v1/orgs/${org}/channels/${slack.id}`)).status).toBe(403);
    expect((await femi.c.call("DELETE", `/v1/orgs/${org}/channels/${mine.id}`)).status).toBe(200);
    expect((await owner.c.get(`/v1/orgs/${org}/channels`)).body.channels.map((c: { id: string }) => c.id)).toEqual([slack.id]);
    await s.close();
  });

  it("Slack, Discord and Telegram messages arrive in each one's own format, with the Acknowledge link", async () => {
    const { owner, org, check, s } = await team();
    const hook = await site();
    const orgId = (await db.query("select id from orgs where slug=$1", [org])).rows[0].id;
    // stored as the API would store them, but pointing at a local site we can read
    const add = (kind: string, target: string, secret: string) => db.query("insert into alert_channels (org_id, kind, target, secret_sealed) values ($1,$2,$3,$4)", [orgId, kind, target, sealer.seal(secret)]);
    await add("slack", "hooks.slack.com/…", `${hook.url}/slack`);
    await add("discord", "discord.com/…", `${hook.url}/discord`);
    await add("telegram", "-100123", "123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghij");
    s.state.status = 503;
    for (let i = 0; i < 3; i++) await check();
    await fanOut(db);
    await sendDue(db, { ...edges, telegramApi: `${hook.url}/tg` });
    const got = hook.state.received.map((r) => JSON.parse(r.body));
    const slack = got.find((x) => "text" in x && !("chat_id" in x));
    const discord = got.find((x) => "content" in x);
    const tg = got.find((x) => "chat_id" in x);
    expect(slack.text).toMatch(/^🔴 Down · Checkout API/);
    expect(slack.text).toMatch(/Acknowledge: https:\/\/beacon\.test\/a\/\d+\.[A-Za-z0-9_-]{32}/);
    expect(discord.content).toContain("Evidence: https://beacon.test/o/");
    expect(tg).toMatchObject({ chat_id: "-100123", disable_web_page_preview: true });
    expect((await owner.c.get(`/v1/orgs/${org}/deliveries`)).body.deliveries.every((d: { status: string }) => d.status === "sent")).toBe(true);
    await s.close();
    await hook.close();
  });

  it("a removed channel keeps its delivery history and is never alerted again", async () => {
    const { owner, org, check, s } = await team();
    const hook = await site();
    const ch = (await owner.c.post(`/v1/orgs/${org}/channels`, { kind: "webhook", target: `${hook.url}/h` })).body.channel;
    s.state.status = 503;
    for (let i = 0; i < 3; i++) await check();
    await fanOut(db);
    await sendDue(db, edges);
    await owner.c.call("DELETE", `/v1/orgs/${org}/channels/${ch.id}`);
    s.state.status = 200;
    await check();
    await check();
    await fanOut(db);
    await sendDue(db, edges);
    const log = (await owner.c.get(`/v1/orgs/${org}/deliveries`)).body.deliveries;
    expect(log.map((d: { event: string }) => d.event)).toEqual(["incident.opened"]);
    expect(hook.state.received).toHaveLength(1);
    await s.close();
    await hook.close();
  });
});

describe("escalation", () => {
  it("fires each step once when due, reaches the person on call, stops when they acknowledge from the alert, and tells them it's fixed", async () => {
    const { owner, femi, ids, org, m, check, s } = await team();
    const hook = await site();
    const sch = (await owner.c.post(`/v1/orgs/${org}/schedules`, { name: "Checkout", starts_at: new Date(Date.now() - H).toISOString(), shift_hours: 24, participants: [ids["Femi Adeyemi"]] })).body.schedule;
    // each person's own contact
    await femi.c.post(`/v1/orgs/${org}/channels`, { kind: "webhook", target: `${hook.url}/femi`, personal: true });
    await owner.c.post(`/v1/orgs/${org}/channels`, { kind: "webhook", target: `${hook.url}/ada`, personal: true });
    const policy = (await owner.c.post(`/v1/orgs/${org}/policies`, { name: "Checkout", steps: [
      { after_minutes: 0, targets: [{ type: "oncall", schedule_id: sch.id }] },
      { after_minutes: 5, targets: [{ type: "user", user_id: ids["Ada Obi"] }] },
      { after_minutes: 10, targets: [{ type: "user", user_id: ids["Ada Obi"] }] },
    ] })).body.policy;
    expect((await owner.c.patch(`/v1/orgs/${org}/monitors/${m.id}`, { policy_id: policy.id })).status).toBe(200);

    s.state.status = 503;
    for (let i = 0; i < 3; i++) await check();
    const now = Date.now();
    await fanOut(db); // no organisation channel: nobody but escalation is told
    expect(await escalate(db, new Date(now))).toBe(1);
    expect(await escalate(db, new Date(now + 60_000))).toBe(0); // step 2 isn't due yet
    await sendDue(db, edges);
    const paths = () => hook.state.received.map((r) => JSON.parse(r.body).event);
    expect(paths()).toEqual(["escalation.1"]);
    const toFemi = JSON.parse(hook.state.received[0]!.body);
    expect(toFemi.links.ack).toMatch(/^https:\/\/beacon\.test\/a\//);

    expect(await escalate(db, new Date(now + 6 * 60_000))).toBe(1);
    await sendDue(db, edges);
    expect(paths()).toEqual(["escalation.1", "escalation.2"]);

    // Femi acknowledges from his alert, without signing in: the last step never fires
    const token = toFemi.links.ack.split("/a/")[1];
    const anyone = client();
    expect((await anyone.get(`/v1/ack/${token}`)).body).toMatchObject({ incident: { status: "open", acknowledged_at: null }, to: "Femi Adeyemi" });
    expect((await anyone.post(`/v1/ack/${token}x`)).status).toBe(404);
    expect((await anyone.post(`/v1/ack/${token}`)).body).toMatchObject({ ok: true, by: "Femi Adeyemi" });
    expect((await anyone.post(`/v1/ack/${token}`)).status).toBe(409);
    expect(await escalate(db, new Date(now + 11 * 60_000))).toBe(0);

    // fixed: both people who were told hear it's back, once each
    s.state.status = 200;
    await check();
    await check();
    await fanOut(db);
    await sendDue(db, edges);
    const events = hook.state.received.map((r) => JSON.parse(r.body).event);
    expect(events.filter((e) => e === "incident.resolved")).toHaveLength(2);

    const orgId = (await db.query("select id from orgs where slug=$1", [org])).rows[0].id;
    const seal = await readSeal(db, orgId);
    expect(seal.map((e) => e.kind)).toEqual(["page.created", "incident.opened", "incident.escalated", "incident.escalated", "incident.acknowledged", "incident.resolved"]);
    expect(seal[2]!.body).toMatchObject({ step: 1, to: ["Femi Adeyemi"] });
    expect(seal[4]!.body).toMatchObject({ by: "Femi Adeyemi", via: "webhook" });
    expect(verifyChain(seal).ok).toBe(true);
    const detail = (await owner.c.get(`/v1/orgs/${org}/incidents/1`)).body;
    expect(detail.incident).toMatchObject({ policy_name: "Checkout", escalation_step: 2 });
    await s.close();
    await hook.close();
  });

  it("refuses a policy naming another organisation's rota or channel, steps out of order, or someone else's policy on a monitor", async () => {
    const { owner, org, m, s } = await team();
    const other = await team();
    const theirs = (await other.owner.c.post(`/v1/orgs/${other.org}/channels`, { kind: "email", target: "x@example.com" })).body.channel;
    const step = (t: object, after = 0) => ({ after_minutes: after, targets: [t] });
    expect((await owner.c.post(`/v1/orgs/${org}/policies`, { name: "P", steps: [step({ type: "channel", channel_id: theirs.id })] })).status).toBe(422);
    expect((await owner.c.post(`/v1/orgs/${org}/policies`, { name: "P", steps: [step({ type: "channel", channel_id: theirs.id }, 5), step({ type: "channel", channel_id: theirs.id }, 5)] })).status).toBe(422);
    const ok = (await other.owner.c.post(`/v1/orgs/${other.org}/policies`, { name: "Theirs", steps: [step({ type: "channel", channel_id: theirs.id })] })).body.policy;
    expect((await owner.c.patch(`/v1/orgs/${org}/monitors/${m.id}`, { policy_id: ok.id })).status).toBe(422);
    await s.close();
    await other.s.close();
  });

  it("an Acknowledge link with a forged signature or for an unknown delivery does nothing", async () => {
    const anyone = client();
    expect((await anyone.get(`/v1/ack/999999999.${"a".repeat(32)}`)).status).toBe(404);
    expect((await anyone.post(`/v1/ack/${ackToken(sealer, 999999999)}`)).status).toBe(404);
    expect((await anyone.get("/v1/ack/not-a-token")).status).toBe(404);
  });
});

describe("the status badge", () => {
  it("is an image saying the page's status now", async () => {
    const { org, check, s } = await team();
    const up = await app.request(`/status/${org}/badge.svg`);
    expect(up.headers.get("content-type")).toContain("image/svg+xml");
    expect(await up.text()).toContain("operational");
    s.state.status = 503;
    for (let i = 0; i < 3; i++) await check();
    expect(await (await app.request(`/status/${org}/badge.svg`)).text()).toContain(">down<");
    await s.close();
  });
});
