// Following a status page by email: confirmed from the inbox before anything is sent, one-click unsubscribe,
// the same answer whoever asks, and a message queued for each public event and sent within the daily limit.
import { afterAll, describe, expect, it } from "vitest";
import type { Email } from "../src/alerts.js";
import { createApp } from "../src/app.js";
import { recordResult } from "../src/engine.js";
import { DAILY_CAP, sendSubscriberMail } from "../src/subscribers.js";
import { client, db, localOnly, PROBE_TOKEN, sealer, signup } from "./world.js";

afterAll(() => db.end());
const outbox: Email[] = [];
const sendEmail = async (m: Email) => void outbox.push(m);
const mailing = createApp({ db, sealer, guard: localOnly, secureCookies: false, probeToken: PROBE_TOKEN, sendEmail, appUrl: "https://beacon.test" });
const linkIn = (m: Email | undefined, kind: string) => new RegExp(`https://beacon\\.test/s/[^/]+/${kind}/(\\S+)`).exec(m?.text ?? "")?.[1];
// every test address is on example.com: nothing here leaves the machine
const someone = () => `reader-${Math.random().toString(36).slice(2)}@example.com`;

async function page() {
  const o = await signup();
  const c = client(mailing);
  await c.post("/v1/signin", { email: o.email, password: "correct horse battery" });
  return { ...o, c, pub: client(mailing) };
}
const drain = () => sendSubscriberMail(db, { sendEmail, sealer, appUrl: "https://beacon.test" }, new Date(), 100);

describe("subscribing to a status page", () => {
  it("confirms from the inbox before anything is sent, answers the same either way, and unsubscribes in one click", async () => {
    const { c, org, pub } = await page();
    const email = someone();
    const asked = await pub.post(`/status/${org}/subscribe`, { email });
    expect(asked.status).toBe(202);
    const confirm = linkIn(outbox.at(-1), "confirm");
    expect(outbox.at(-1)).toMatchObject({ to: email, subject: expect.stringContaining("Confirm email updates") });
    expect(confirm).toBeTruthy();

    // asking again a moment later says the same and sends nothing more
    const before = outbox.length;
    expect(await pub.post(`/status/${org}/subscribe`, { email })).toMatchObject({ status: 202, body: asked.body });
    expect(outbox.length).toBe(before);

    // unconfirmed, it gets nothing
    await c.post(`/v1/orgs/${org}/maintenance`, { title: "Database upgrade", starts_at: new Date(Date.now() + 3_600_000).toISOString(), ends_at: new Date(Date.now() + 7_200_000).toISOString() });
    await drain();
    expect(outbox.filter((m) => m.to === email)).toHaveLength(1);

    expect((await pub.post(`/status/${org}/confirm`, { token: "not-the-right-token" })).status).toBe(404);
    expect(await pub.post(`/status/${org}/confirm`, { token: confirm })).toMatchObject({ status: 200, body: { ok: true, email } });
    const list = (await c.get(`/v1/orgs/${org}/subscribers`)).body;
    expect(list).toMatchObject({ confirmed: 1, daily_cap: DAILY_CAP, can_send: true });

    await c.post(`/v1/orgs/${org}/maintenance`, { title: "Payments move", notice: "Card payments pause for 5 minutes.", starts_at: new Date(Date.now() + 3_600_000).toISOString(), ends_at: new Date(Date.now() + 7_200_000).toISOString() });
    expect(await drain()).toBe(1);
    const got = outbox.at(-1)!;
    expect(got).toMatchObject({ to: email, subject: expect.stringContaining("planned maintenance, Payments move") });
    expect(got.text).toContain("Card payments pause for 5 minutes.");
    expect(got.text).toMatch(/UTC/);

    const stop = linkIn(got, "unsubscribe")!;
    expect((await pub.post(`/status/${org}/unsubscribe`, { token: stop.replace(/.$/, (x) => (x === "a" ? "b" : "a")) })).status).toBe(404);
    expect((await pub.post(`/status/${org}/unsubscribe`, { token: stop })).status).toBe(200);
    expect((await c.get(`/v1/orgs/${org}/subscribers`)).body.subscribers).toHaveLength(0);
  });

  it("an update posted publicly reaches subscribers, and so does its resolution; a silent incident reaches nobody", async () => {
    const { c, org, pub } = await page();
    const email = someone();
    await pub.post(`/status/${org}/subscribe`, { email });
    await pub.post(`/status/${org}/confirm`, { token: linkIn(outbox.at(-1), "confirm") });
    const m = (await c.post(`/v1/orgs/${org}/monitors`, { name: "Checkout API", url: "https://shop.example/health", interval_seconds: 30, regions: ["AFR"] })).body.monitor;
    const fail = { ok: false, statusCode: 503, latencyMs: 90, timings: null, error: "status was 503, expected 200", failed: ["status was 503, expected 200"] };
    const pass = { ok: true, statusCode: 200, latencyMs: 90, timings: null, error: null, failed: [] };

    // a first incident nobody posts about: opens and resolves without a word to subscribers
    for (let i = 0; i < 3; i++) await recordResult(db, m.id, "AFR", fail);
    for (let i = 0; i < 2; i++) await recordResult(db, m.id, "AFR", pass);
    await drain();
    expect(outbox.filter((x) => x.to === email)).toHaveLength(1); // only the confirmation

    for (let i = 0; i < 3; i++) await recordResult(db, m.id, "AFR", fail);
    const n = (await c.get(`/v1/orgs/${org}/incidents`)).body.incidents.find((i: { status: string }) => i.status === "open").number;
    await c.post(`/v1/orgs/${org}/incidents/${n}/updates`, { body: "Card payments are failing for some customers. We're on it." });
    await drain();
    const update = outbox.at(-1)!;
    expect(update).toMatchObject({ to: email, subject: expect.stringContaining("Card payments are failing for some customers") });
    expect(update.text).toContain(`https://beacon.test/s/${org}/incidents/${n}`);
    expect(update.text).not.toContain("Checkout API"); // the monitor's name is private
    expect(update.text).not.toContain("503");

    for (let i = 0; i < 2; i++) await recordResult(db, m.id, "AFR", pass);
    await drain();
    const resolved = outbox.at(-1)!;
    expect(resolved.subject).toMatch(/resolved$/);
    expect(resolved.text).toContain("Card payments are failing for some customers");
    expect(resolved.text).toContain("https://beacon.test/s/");
  });

  it("a page that can't send email says so, and only admins see or remove subscribers", async () => {
    const { c, org } = await signup();
    expect((await client().post(`/status/${org}/subscribe`, { email: someone() })).status).toBe(422);
    expect((await client().get(`/status/${org}/summary.json`)).body.subscribe).toBe(false);
    const viewer = await signup("Viewer", "Elsewhere");
    await c.post(`/v1/orgs/${org}/members`, { email: viewer.email, role: "viewer" });
    expect((await viewer.c.get(`/v1/orgs/${org}/subscribers`)).status).toBe(403);
  });
});
