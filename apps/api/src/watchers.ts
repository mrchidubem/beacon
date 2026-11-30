// The monitors Beacon doesn't fetch from its regions. A heartbeat is a scheduled job checking in at its own address:
// a missed check-in is a failure. TLS certificate and domain expiry are read from public records: certificate
// transparency logs (crt.sh) and the registries' RDAP service (rdap.org), because the edge can't see a site's
// certificate itself. Each feeds the same incident engine as every other check.
import type { Db } from "./kernel.js";
import { recordResult } from "./engine.js";
import { type Guard, guardedRequest, type Requester } from "./net.js";

const DAY = 86_400_000;
const result = (ok: boolean, error: string | null) => ({ ok, statusCode: null, latencyMs: 0, timings: null, error, failed: error ? [error] : [] });
const minutes = (ms: number) => (ms < 90 * 60_000 ? `${Math.max(1, Math.round(ms / 60_000))} min` : `${Math.round(ms / 3_600_000)} h`);

/** A job checked in: \`ok\` false when it reported its own failure. Returns false for an unknown address. */
export async function checkIn(db: Db, token: string, ok: boolean, note: string | null, now = new Date()) {
  const m = (await db.query("select id, url, interval_seconds, grace_seconds, paused from monitors where heartbeat_token=$1 and kind='heartbeat'", [token])).rows[0];
  if (!m || String(m.url ?? "").includes("/hb/in/")) return false;
  if (m.paused) return true;
  await recordResult(db, m.id, "PING", result(ok, ok ? null : `The job reported a failure${note ? `: ${note.slice(0, 200)}` : ""}`), now);
  await db.query("update monitors set last_ping_at=$2, next_due_at=$3 where id=$1", [m.id, now, new Date(now.getTime() + (m.interval_seconds + m.grace_seconds) * 1000)]);
  return true;
}

/** An external tool (Sentry, Grafana, GitHub Actions, or custom backend) pushed an alert or resolution event. */
export async function recordInboundAlert(db: Db, token: string, ok: boolean, summary: string | null, now = new Date()) {
  const m = (await db.query("select id, url, paused from monitors where heartbeat_token=$1 and kind='heartbeat'", [token])).rows[0];
  if (!m || !String(m.url ?? "").includes("/hb/in/")) return null;
  if (m.paused) return { paused: true, event: null };
  const errText = ok ? null : `Alert: ${(summary || "External alert triggered").slice(0, 220)}`;
  const ev = await recordResult(db, m.id, "ALERT", result(ok, errText), now);
  await db.query("update monitors set last_ping_at=$2, next_due_at=null where id=$1", [m.id, now]);
  return { paused: false, event: ev?.kind ?? null };
}

/** Every heartbeat past its deadline: a failure, recorded once per expected period. */
export async function heartbeatSweep(db: Db, now = new Date()) {
  const due = (await db.query("select id, interval_seconds, last_ping_at from monitors where kind='heartbeat' and not paused and next_due_at <= $1 order by next_due_at limit 200", [now])).rows;
  for (const m of due) {
    const last = m.last_ping_at ? `the last one was ${minutes(now.getTime() - new Date(m.last_ping_at).getTime())} ago` : "it has never checked in";
    await recordResult(db, m.id, "PING", result(false, `No check-in in time: ${last}`), now);
    await db.query("update monitors set next_due_at=$2 where id=$1", [m.id, new Date(now.getTime() + m.interval_seconds * 1000)]);
  }
  return due.length;
}

/** When the newest certificate issued for a name runs out, from the public certificate transparency logs. */
export async function certificateExpiry(host: string, request: Requester = guardedRequest, guard?: Guard) {
  const r = await request(`https://crt.sh/?q=${encodeURIComponent(host)}&output=json&exclude=expired`, { timeoutMs: 25_000, guard, maxBytes: 4_000_000, headers: { accept: "application/json" } });
  if (r.status !== 200) throw new Error(`the certificate logs answered ${r.status}; Beacon tries again within the hour`);
  const list = JSON.parse(r.body) as { name_value: string; not_after: string }[];
  const covers = (n: string) => n === host || (n.startsWith("*.") && host.endsWith(n.slice(1)) && host.split(".").length === n.split(".").length);
  const mine = list.filter((x) => x.name_value.split("\n").some(covers));
  if (!mine.length) throw new Error(`no current certificate for ${host} is in the public logs`);
  return new Date(Math.max(...mine.map((x) => Date.parse(/Z|[+-]\d\d:?\d\d$/.test(x.not_after) ? x.not_after : `${x.not_after}Z`))));
}

/** When a domain's registration runs out, from its registry, through rdap.org. */
export async function domainExpiry(domain: string, request: Requester = guardedRequest, guard?: Guard) {
  const r = await request(`https://rdap.org/domain/${encodeURIComponent(domain)}`, { timeoutMs: 20_000, guard, maxBytes: 1_000_000, headers: { accept: "application/rdap+json, application/json" } });
  if (r.status === 404) throw new Error(`the registry has no record of ${domain}; is it the registered name, without www?`);
  if (r.status !== 200) throw new Error(`the registry answered ${r.status}; Beacon tries again within the hour`);
  const j = JSON.parse(r.body) as { events?: { eventAction: string; eventDate: string }[] };
  const ev = j.events?.find((e) => e.eventAction === "expiration");
  if (!ev) throw new Error(`${domain}'s registry doesn't publish an expiry date`);
  return new Date(ev.eventDate);
}

/** Reads the expiry of every certificate and domain that is due (twice a day), and records it as a check. */
export async function expirySweep(db: Db, request: Requester = guardedRequest, guard?: Guard, now = new Date()) {
  const due = (await db.query("select id, kind, url, warn_days from monitors where kind in ('tls','domain') and not paused and coalesce(next_due_at, '-infinity') <= $1 order by next_due_at nulls first limit 10", [now])).rows;
  for (const m of due) {
    try {
      const at = m.kind === "tls" ? await certificateExpiry(m.url, request, guard) : await domainExpiry(m.url, request, guard);
      const days = Math.floor((at.getTime() - now.getTime()) / DAY);
      const what = m.kind === "tls" ? "The certificate" : "The domain";
      const date = at.toISOString().slice(0, 10);
      const error = days < 0 ? `${what} ran out on ${date}` : days <= m.warn_days ? `${what} runs out in ${days} day${days === 1 ? "" : "s"}, on ${date}` : null;
      await recordResult(db, m.id, "WATCH", result(!error, error), now);
      await db.query("update monitors set expires_at=$2, watch_note=null, next_due_at=$3 where id=$1", [m.id, at, new Date(now.getTime() + DAY / 2)]);
    } catch (e) {
      // not being able to read a record says nothing about the site: say why, try again later, alert nobody
      await db.query("update monitors set watch_note=$2, next_due_at=$3 where id=$1", [m.id, String((e as Error).message).slice(0, 300), new Date(now.getTime() + 3_600_000)]);
    }
  }
  return due.length;
}
