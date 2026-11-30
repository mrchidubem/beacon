// The incident engine. Every result is stored; 3 failures in a row open an incident once enough regions agree;
// 2 passes in a row resolve it. Opening or resolving writes the sealed entry and the alert event in the same
// transaction, so an incident can never exist without its alert, nor an alert without its incident.
import type { CheckResult } from "./check.js";
import { type Db, lockOrg, type Q, tx } from "./kernel.js";
import { appendSeal } from "./seal.js";
import { messages, pageOf, queueForSubscribers } from "./subscribers.js";

export const OPEN_AFTER = 3;
export const RESOLVE_AFTER = 2;
export const CONFIRM_REGIONS = 2;
const CHANGE_WINDOW_MIN = 30;

export async function recordResult(db: Db, monitorId: string, region: string, r: CheckResult, now = new Date(), colo: string | null = null) {
  return tx(db, async (q) => {
    const m = (await q.query("select * from monitors where id=$1 for update", [monitorId])).rows[0];
    if (!m) return null;
    await q.query(
      "insert into check_results (org_id, monitor_id, region, checked_at, ok, status_code, latency_ms, timings, error, colo) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
      [m.org_id, m.id, region, now, r.ok, r.statusCode, r.latencyMs, r.timings ? JSON.stringify(r.timings) : null, r.error, colo],
    );
    // a failure from one region asks every other region to check now, so confirmation takes seconds, not minutes
    if (!r.ok) await q.query("update monitor_regions set next_check_at = $3 where monitor_id=$1 and region<>$2 and next_check_at > $3", [m.id, region, now]);
    const fail = r.ok ? 0 : m.fail_streak + 1;
    const pass = r.ok ? m.pass_streak + 1 : 0;
    const open = (await q.query("select * from incidents where monitor_id=$1 and status='open'", [m.id])).rows[0];
    let event: { kind: "opened" | "resolved"; incident: Record<string, unknown> } | null = null;

    // a URL or an API journey is checked from several regions and must fail 3 times; a heartbeat or an expiry is one fact, from Beacon itself
    const regional = m.kind === "http" || m.kind === "api";
    const need = regional ? OPEN_AFTER : 1;
    if (!open && fail >= need && !(await inMaintenance(q, m, now))) {
      const regions = regional ? await failingRegions(q, m.id, fail) : [region];
      if (regions.length >= (regional ? await neededRegions(q, m.id) : 1)) event = { kind: "opened", incident: await openIncident(q, m, r, regions, now) };
    }
    if (open && pass >= (regional ? RESOLVE_AFTER : 1)) event = { kind: "resolved", incident: await resolveIncident(q, open, m, now) };

    await q.query("update monitors set fail_streak=$2, pass_streak=$3, state=$4 where id=$1", [m.id, fail, pass, r.ok ? "up" : fail >= need ? "down" : m.state]);
    return event;
  });
}

/** "Checkout journey failing at step 2, Get order" from "Step 2 (Get order): status was 500, expected 200". */
function apiTitle(name: string, error: string | null) {
  const at = /^Step (\d+) \((.*?)\):/.exec(error ?? "");
  return at ? `${name} failing at step ${at[1]}, ${at[2]}` : error?.startsWith("all steps took") ? `${name} too slow` : `${name} failing`;
}

/** Planned work covering this monitor right now: failures are recorded, but nobody is paged. */
async function inMaintenance(q: Q, m: Record<string, any>, now: Date) {
  return !!(await q.query(
    "select 1 from maintenance where org_id=$1 and cancelled_at is null and $3 between starts_at and ends_at and (cardinality(monitor_ids)=0 or $2 = any(monitor_ids)) limit 1",
    [m.org_id, m.id, now])).rowCount;
}

/** The regions whose results in the current failing streak failed. */
async function failingRegions(q: Q, monitorId: string, streak: number): Promise<string[]> {
  const rows = (await q.query("select region, ok from check_results where monitor_id=$1 order by checked_at desc, id desc limit $2", [monitorId, streak])).rows;
  return [...new Set(rows.filter((x) => !x.ok).map((x) => x.region as string))];
}

/** Confirmation asks for 2 regions, but never more regions than have actually been checking this monitor. */
async function neededRegions(q: Q, monitorId: string): Promise<number> {
  const seen = (await q.query("select count(distinct region)::int n from (select region from check_results where monitor_id=$1 order by checked_at desc limit 50) r", [monitorId])).rows[0].n as number;
  return Math.max(1, Math.min(CONFIRM_REGIONS, seen));
}

async function openIncident(q: Q, m: Record<string, any>, r: CheckResult, regions: string[], now: Date) {
  await lockOrg(q, m.org_id);
  const number = (await q.query("select coalesce(max(number), 0) + 1 n from incidents where org_id=$1", [m.org_id])).rows[0].n as number;
  const title = m.kind === "heartbeat"
    ? (String(r.error).startsWith("Alert: ")
        ? `${m.name}: ${String(r.error).slice(7, 110)}`
        : String(r.error).startsWith("The job reported")
        ? `${m.name} reported a failure`
        : `${m.name} missed its check-in`)
    : m.kind === "tls" || m.kind === "domain" ? `${m.name}: ${String(r.error).replace(/^The (certificate|domain) /, "")}`
    : m.kind === "api" ? apiTitle(m.name, r.error)
    : r.statusCode ? `${m.name} answering ${r.statusCode}` : `${m.name} not answering`;
  // us or them: a service this monitor depends on that is degraded or down right now
  const cause = (await q.query(
    `select d.name, d.status, d.description, d.since from dependencies d join monitor_dependencies md on md.dependency_id=d.id
     where md.monitor_id=$1 and d.status in ('degraded','down') order by d.since nulls last limit 1`, [m.id])).rows[0] ?? null;
  // what changed: the latest changes in the half hour before
  const changed = (await q.query(
    "select kind, ref, description, actor, at from changes where org_id=$1 and at <= $2 and at > $2 - make_interval(mins => $3) order by at desc limit 3",
    [m.org_id, now, CHANGE_WINDOW_MIN])).rows;
  const inc = (await q.query(
    `insert into incidents (org_id, number, monitor_id, title, opened_at, regions, cause, changed)
     values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict (monitor_id) where status='open' do nothing returning *`,
    [m.org_id, number, m.id, title, now, regions, cause ? JSON.stringify(cause) : null, JSON.stringify(changed)])).rows[0];
  if (!inc) return (await q.query("select * from incidents where monitor_id=$1 and status='open'", [m.id])).rows[0];
  await appendSeal(q, m.org_id, "incident.opened", { incident: number, monitor: m.name, title, regions, error: r.error, cause: cause?.name ?? null }, now);
  await q.query("insert into outbox (org_id, incident_id, event) values ($1,$2,'incident.opened')", [m.org_id, inc.id]);
  return inc;
}

async function resolveIncident(q: Q, open: Record<string, any>, m: Record<string, any>, now: Date) {
  const inc = (await q.query("update incidents set status='resolved', resolved_at=$2 where id=$1 and status='open' returning *", [open.id, now])).rows[0];
  if (!inc) return open;
  const minutes = Math.max(1, Math.round((now.getTime() - new Date(inc.opened_at).getTime()) / 60_000));
  await appendSeal(q, m.org_id, "incident.resolved", { incident: inc.number, monitor: m.name, minutes }, now);
  // subscribers heard about it only if someone posted an update; then they hear it's over, in the update's own words
  const said = (await q.query("select body from status_updates where incident_id=$1 order by posted_at desc limit 1", [inc.id])).rows[0];
  const page = said ? await pageOf(q, m.org_id) : null;
  if (page) {
    const msg = messages.resolved(page.title, said.body, `{{app}}/s/${page.slug}/incidents/${inc.number}`); // the sender fills in the address
    await queueForSubscribers(q, m.org_id, msg.subject, msg.body);
  }
  await q.query("insert into outbox (org_id, incident_id, event) values ($1,$2,'incident.resolved')", [m.org_id, inc.id]);
  return inc;
}

/** Claims the checks due in one region, moving each one's next check forward in the same statement, so two
 *  checkers (or two servers) can never run the same check twice. */
export async function claimDue(db: Db, region: string, limit = 25) {
  return (await db.query(
    `with due as (
       select r.monitor_id from monitor_regions r join monitors m on m.id = r.monitor_id
       where r.region = $1 and not m.paused and r.next_check_at <= now()
       order by r.next_check_at limit $2 for update of r skip locked
     ), moved as (
       update monitor_regions r set next_check_at = now() + make_interval(secs => m.interval_seconds)
       from monitors m, due where r.monitor_id = due.monitor_id and r.region = $1 and m.id = r.monitor_id
       returning r.monitor_id
     )
     select m.* from monitors m join moved on moved.monitor_id = m.id`, [region, limit])).rows;
}

/** A checker saying it is alive, and the city it runs in; called every time it asks for work. */
export async function heartbeat(db: Db, region: string, colo: string | null) {
  await db.query(
    `insert into probe_heartbeats (region, colo, last_at) values ($1, $2, now())
     on conflict (region) do update set colo = coalesce(excluded.colo, probe_heartbeats.colo), last_at = now()`, [region, colo]);
}

/** Rolls whole days older than 30 days into uptime_days, then deletes those results, in one transaction. */
export async function rollUpAndExpire(db: Db, keepDays = 30) {
  // wrong-password counts are only needed for 15 minutes; a day is plenty
  await db.query("delete from sign_in_failures where at < now() - interval '1 day'");
  // finished queue rows aren't kept forever (World 15, 15.19): sent or failed alerts and emails after 90 days,
  // events already turned into deliveries after 30; pending ones are never touched
  await db.query("delete from deliveries where status in ('sent','failed') and coalesce(sent_at, next_attempt_at) < now() - interval '90 days'");
  await db.query("delete from subscriber_mail where status in ('sent','failed') and coalesce(sent_at, next_attempt_at) < now() - interval '90 days'");
  await db.query("delete from outbox where fanned_out_at < now() - interval '30 days'");
  return tx(db, async (q) => {
    const cutoff = "date_trunc('day', now() - make_interval(days => $1))";
    await q.query(
      `insert into uptime_days (monitor_id, org_id, day, checks, ok)
       select monitor_id, org_id, checked_at::date, count(*), count(*) filter (where ok) from check_results
       where checked_at < ${cutoff} group by 1, 2, 3
       on conflict (monitor_id, day) do update set checks = uptime_days.checks + excluded.checks, ok = uptime_days.ok + excluded.ok`, [keepDays]);
    return (await q.query(`delete from check_results where checked_at < ${cutoff}`, [keepDays])).rowCount;
  });
}
