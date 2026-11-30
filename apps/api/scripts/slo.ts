// Beacon's service levels, measured from its own data (docs/SLO.md says what each one means and why).
// Run: DATABASE_URL=... npx tsx scripts/slo.ts [hours=24]
import { createPool } from "../src/kernel.js";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");
const hours = Number(process.argv[2] ?? 24);
const db = createPool(url, 1);

// 1. Checks on time: for every running URL monitor and each of its regions, the gaps between one check and the next.
// A gap longer than twice the monitor's interval is a check that ran late or never.
const fresh = (await db.query(
  `with gaps as (
     select r.monitor_id, r.region, m.interval_seconds,
       extract(epoch from r.checked_at - lag(r.checked_at) over (partition by r.monitor_id, r.region order by r.checked_at)) gap
     from check_results r join monitors m on m.id = r.monitor_id
     where m.kind = 'http' and not m.paused and r.checked_at > now() - make_interval(hours => $1)
   )
   select count(*)::int gaps, count(*) filter (where gap <= 2 * interval_seconds)::int on_time,
     round(percentile_cont(0.95) within group (order by gap / interval_seconds)::numeric, 2)::float p95_ratio
   from gaps where gap is not null`, [hours])).rows[0];

// 2. Alert speed: from an incident opening to the first alert actually delivered for it.
const alert = (await db.query(
  `with first as (
     select i.id, extract(epoch from min(d.sent_at) - i.opened_at) secs
     from incidents i join deliveries d on d.incident_id = i.id
     where d.status = 'sent' and i.opened_at > now() - make_interval(hours => $1) group by i.id, i.opened_at
   )
   select count(*)::int incidents, count(*) filter (where secs <= 60)::int within_60s,
     round(percentile_cont(0.5) within group (order by secs)::numeric, 1)::float p50, round(percentile_cont(0.95) within group (order by secs)::numeric, 1)::float p95
   from first`, [hours])).rows[0];

// 3. Detection: from a monitor's first failing check in a streak to its incident opening.
const detect = (await db.query(
  `select count(*)::int incidents,
     round(percentile_cont(0.5) within group (order by secs)::numeric, 1)::float p50, round(percentile_cont(0.95) within group (order by secs)::numeric, 1)::float p95
   from (
     select extract(epoch from i.opened_at - (
       select min(r.checked_at) from check_results r
       where r.monitor_id = i.monitor_id and not r.ok and r.checked_at <= i.opened_at
         and r.checked_at > coalesce((select max(p.checked_at) from check_results p where p.monitor_id = i.monitor_id and p.ok and p.checked_at < i.opened_at), '-infinity')
     )) secs
     from incidents i join monitors m on m.id = i.monitor_id
     where m.kind = 'http' and i.opened_at > now() - make_interval(hours => $1)
   ) x where secs is not null`, [hours])).rows[0];

const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(2)}%` : "no data");
console.log(JSON.stringify({ window_hours: hours, checks_on_time: { ...fresh, share: pct(fresh.on_time, fresh.gaps) }, alert_after_open: { ...alert, share_within_60s: pct(alert.within_60s, alert.incidents) }, detection_seconds: detect }, null, 2));
await db.end();
