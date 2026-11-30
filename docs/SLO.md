# Service levels

What Beacon promises about itself, how each is measured, and the latest measurement. Measured from Beacon's own data
by `apps/api/scripts/slo.ts`, so anyone with the database can check the numbers.

## 1. Checks run on time (the SLO)

**Objective:** 99% of checks run within twice their monitor's interval, per region, over any 7 days.

**Why this one:** a monitor that stops checking is worse than one that's down, because nobody knows. Every other promise
depends on checks running.

**Measured as:** for every running URL monitor and each of its regions, the gap between one check and the next. A gap
of more than twice the interval is a miss. Error budget: 1% of checks, about 100 minutes of silence a week for a
monitor checked every minute.

**Latest (48 hours to 8 November 2026):** 112 of 112 gaps on time (100%); the slowest 5% took 1.03× their interval.
The sample is small because most test monitors are paused; the demo company's monitors run every 5 minutes.

## 2. Failures are confirmed quickly (watched, not yet promised)

**Measured as:** from a monitor's first failing check in a streak to its incident opening.

**Latest (48 hours):** across 25 real incidents, half opened within 6.7 seconds of the first failure and 95% within
51 seconds. A second region is asked to check at once when the first sees a failure, which is why it is this fast.

## 3. Alerts go out quickly (watched, not yet promised)

**Measured as:** from an incident opening to the first alert actually delivered for it.

**Latest:** no data in the window. The tests deliberately use webhooks that fail, and no longer send email to made-up
addresses, so no alert was successfully delivered. This is measured as soon as real channels deliver; until then
Beacon makes no claim about it.

## Observability

- Cloudflare Workers logs and traces are on for beacon-core (`"observability": { "enabled": true }`): every request,
  every cron run and every error, searchable in the dashboard.
- Each checker's last run, city and error: `https://beacon-probe.josephbeacon.workers.dev/health`.
- Live regions and their checks per hour: `/v1/regions`. The delivery log keeps every alert attempt and its reason.
