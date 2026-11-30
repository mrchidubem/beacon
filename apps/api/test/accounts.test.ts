// Forgotten passwords, changing a password, inviting people by email, and a public history that keeps
// private things private while anyone can still verify it.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Email } from "../src/alerts.js";
import { createApp } from "../src/app.js";
import { runCheck } from "../src/check.js";
import { recordResult } from "../src/engine.js";
import { verifyChain } from "../src/seal.js";
import { client, db, localOnly, sealer, site, unique } from "./world.js";

afterAll(() => db.end());
const sent: Email[] = [];
beforeEach(() => void (sent.length = 0));
// the same app, with email that we can read
const mailApp = createApp({ db, sealer, guard: localOnly, secureCookies: false, appUrl: "https://beacon.test", sendEmail: async (m) => void sent.push(m) });
const linkIn = (m: Email | undefined, path: string) => new RegExp(`https://beacon\\.test/${path}/([A-Za-z0-9_-]+)`).exec(m?.text ?? "")?.[1];

async function account(name = "Ada Obi", org = "Kola Foods") {
  const c = client(mailApp);
  const email = `${unique("u")}@example.com`;
  const r = await c.post("/v1/signup", { name, email, password: "correct horse battery", org });
  if (r.status !== 201) throw new Error(JSON.stringify(r.body));
  return { c, email, org: r.body.org as string };
}

describe("a forgotten password", () => {
  it("answers the same for any email, sends a link that works once, and signs out every other session", async () => {
    const { c: elsewhere, email } = await account();
    const anyone = client(mailApp);
    const unknown = await anyone.post("/v1/password/forgot", { email: "nobody@example.com" });
    const known = await anyone.post("/v1/password/forgot", { email });
    expect([unknown.status, known.status]).toEqual([200, 200]);
    expect(unknown.body).toEqual(known.body);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: email, subject: "Reset your Beacon password" });
    const token = linkIn(sent[0], "reset")!;
    expect((await anyone.post("/v1/password/reset", { token, password: "short" })).status).toBe(422);
    expect((await anyone.post("/v1/password/reset", { token, password: "a brand new passphrase" })).status).toBe(200);
    expect((await anyone.get("/v1/me")).status).toBe(200); // signed in by the reset
    expect((await elsewhere.get("/v1/me")).status).toBe(401); // the old session is gone
    expect((await anyone.post("/v1/password/reset", { token, password: "another passphrase!" })).status).toBe(404);
    expect((await client(mailApp).post("/v1/signin", { email, password: "correct horse battery" })).status).toBe(401);
    expect((await client(mailApp).post("/v1/signin", { email, password: "a brand new passphrase" })).status).toBe(200);
  });

  it("a link expires after 30 minutes, and at most 3 links an hour go to one account", async () => {
    const { email } = await account();
    const anyone = client(mailApp);
    await anyone.post("/v1/password/forgot", { email });
    await db.query("update password_resets set expires_at = now() - interval '1 second' where user_id=(select id from users where email=$1)", [email]);
    expect((await anyone.post("/v1/password/reset", { token: linkIn(sent[0], "reset"), password: "a brand new passphrase" })).status).toBe(404);
    for (let i = 0; i < 4; i++) await anyone.post("/v1/password/forgot", { email });
    expect(sent).toHaveLength(3);
  });
});

describe("changing a password while signed in", () => {
  it("needs the current one, and signs out every other session but this one", async () => {
    const { c, email } = await account();
    const other = client(mailApp);
    await other.post("/v1/signin", { email, password: "correct horse battery" });
    expect((await c.post("/v1/me/password", { current: "wrong one", password: "a brand new passphrase" })).status).toBe(401);
    expect((await c.post("/v1/me/password", { current: "correct horse battery", password: "a brand new passphrase" })).status).toBe(200);
    expect((await c.get("/v1/me")).status).toBe(200);
    expect((await other.get("/v1/me")).status).toBe(401);
  });
});

describe("inviting people by email", () => {
  it("someone without an account gets a link that creates it, joins once, and the link then stops working", async () => {
    const owner = await account("Ada Obi", "Invite Org");
    const email = `${unique("new")}@example.com`;
    const r = await owner.c.post(`/v1/orgs/${owner.org}/members`, { email, role: "responder" });
    expect(r.status).toBe(202);
    expect(sent[0]).toMatchObject({ to: email, subject: "Ada Obi invited you to Invite Org on Beacon" });
    const token = linkIn(sent[0], "invite")!;
    expect((await owner.c.get(`/v1/orgs/${owner.org}/invitations`)).body.invitations).toMatchObject([{ email, role: "responder", invited_by: "Ada Obi" }]);
    const them = client(mailApp);
    expect((await them.get(`/v1/invite/${token}`)).body).toMatchObject({ org: { name: "Invite Org" }, role: "responder", email, account_exists: false });
    expect((await them.post(`/v1/invite/${token}/accept`, { name: "Tunde", password: "short" })).status).toBe(422);
    expect((await them.post(`/v1/invite/${token}/accept`, { name: "Tunde Bakare", password: "tunde's own passphrase" })).body).toEqual({ org: owner.org });
    expect((await them.get("/v1/me")).body).toMatchObject({ email, name: "Tunde Bakare", orgs: [{ slug: owner.org, role: "responder" }] });
    expect((await client(mailApp).get(`/v1/invite/${token}`)).status).toBe(404);
    expect((await owner.c.get(`/v1/orgs/${owner.org}/invitations`)).body.invitations).toHaveLength(0);
  });

  it("someone with an account is added at once and told; a withdrawn or mismatched invitation does nothing", async () => {
    const owner = await account("Ada Obi", "Invite Org 2");
    const femi = await account("Femi Adeyemi", "Femi's");
    expect((await owner.c.post(`/v1/orgs/${owner.org}/members`, { email: femi.email, role: "viewer" })).body).toMatchObject({ ok: true, added: true });
    expect(sent.at(-1)).toMatchObject({ to: femi.email, subject: "You're now in Invite Org 2 on Beacon" });
    // changing their role later sends nothing
    await owner.c.post(`/v1/orgs/${owner.org}/members`, { email: femi.email, role: "responder" });
    expect(sent).toHaveLength(1);

    const email = `${unique("x")}@example.com`;
    await owner.c.post(`/v1/orgs/${owner.org}/members`, { email, role: "viewer" });
    const token = linkIn(sent.at(-1), "invite")!;
    // Femi, signed in as himself, can't take someone else's invitation
    expect((await femi.c.post(`/v1/invite/${token}/accept`, {})).status).toBe(403);
    const id = (await owner.c.get(`/v1/orgs/${owner.org}/invitations`)).body.invitations[0].id;
    expect((await femi.c.call("DELETE", `/v1/orgs/${owner.org}/invitations/${id}`)).status).toBe(403);
    expect((await owner.c.call("DELETE", `/v1/orgs/${owner.org}/invitations/${id}`)).status).toBe(200);
    expect((await client(mailApp).post(`/v1/invite/${token}/accept`, { name: "X", password: "a long enough one" })).status).toBe(404);
  });
});

describe("the public history", () => {
  it("shows the public what was published and when, never monitor names, errors or people; both views verify, and tampering shows", async () => {
    const s = await site();
    const { c, org } = await account("Ada Obi", "Private Org");
    const m = (await c.post(`/v1/orgs/${org}/monitors`, { name: "Secret Admin API", url: `${s.url}/internal-health`, interval_seconds: 30, component: "Checkout" })).body.monitor;
    s.state.status = 503;
    for (let i = 0; i < 3; i++) await recordResult(db, m.id, "LOS", await runCheck(m, localOnly));
    await c.post(`/v1/orgs/${org}/incidents/1/ack`);
    await c.post(`/v1/orgs/${org}/incidents/1/updates`, { body: "Payments are failing; we're on it." });
    const anyone = client(mailApp);

    const pub = (await anyone.get(`/status/${org}/seal.json`)).body.entries;
    const text = JSON.stringify(pub);
    for (const secret of ["Secret Admin API", "status was 503", "Ada Obi", "internal-health"]) expect(text).not.toContain(secret);
    expect(text).toContain("Payments are failing; we're on it.");
    expect(pub.map((e: { kind: string }) => e.kind)).toEqual(["page.created", "incident.opened", "incident.acknowledged", "status.published"]);
    expect(pub[1].body).toEqual({ incident: 1 });
    expect(verifyChain(pub)).toEqual({ ok: true, checked: 4, brokenAt: null });

    const summary = JSON.stringify((await anyone.get(`/status/${org}/summary.json`)).body);
    expect(summary).not.toContain("Secret Admin API");

    const members = (await c.get(`/v1/orgs/${org}/seal`)).body.entries;
    expect(members[1].body).toMatchObject({ incident: 1, monitor: "Secret Admin API" });
    expect(members[2].body).toMatchObject({ by: "Ada Obi" });
    expect(verifyChain(members).ok).toBe(true);

    // changing a private detail: members' check catches it; the public chain is untouched by it
    const orgId = (await db.query("select id from orgs where slug=$1", [org])).rows[0].id;
    await db.query("update seal_log set body = jsonb_set(body, '{title}', '\"Nothing happened\"') where org_id=$1 and kind='incident.opened'", [orgId]);
    expect(verifyChain((await c.get(`/v1/orgs/${org}/seal`)).body.entries)).toMatchObject({ ok: false, brokenAt: 2 });
    // changing a public detail: anyone's check catches it
    await db.query("update seal_log set public = jsonb_set(public, '{body}', '\"All fine\"') where org_id=$1 and kind='status.published'", [orgId]);
    expect(verifyChain((await anyone.get(`/status/${org}/seal.json`)).body.entries)).toMatchObject({ ok: false, brokenAt: 4 });
    await s.close();
  });
});
