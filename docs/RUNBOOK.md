# Runbook

What to do when Beacon itself has a problem. Each entry: how you notice, how to confirm, what to do.
Beacon runs on its own Cloudflare account (mrchidubem9@gmail.com's, 8bf27179…) since 8 Nov 2026, so it never shares the free plan's daily database allowance with Ajo. Run wrangler with `XDG_CONFIG_HOME="$HOME/.cf-beacon"`. The database connection (Hyperdrive) verifies Supabase's certificate (`verify-full`, CA uploaded as `supabase-ca`) and logs in as `beacon_app`, a role that can only read and write rows in Beacon's tables (no create, alter or drop). Migrations are applied from a laptop as the owner (`postgres`), with `?sslmode=verify-full&sslrootcert=<Supabase's prod-ca-2021.crt>`; new tables get beacon_app's rights automatically (default privileges). To give beacon_app a new password, set it on the role, wait until it logs in through the pooler, then `wrangler hyperdrive update … --origin-user beacon_app.<project> --origin-password …` (Hyperdrive refuses a password the pooler doesn't accept yet).

## The checkers have gone quiet

**Notice:** the board says "No checks in the last hour", or the sidebar says "Starting" instead of "3 regions live";
`https://beacon-core.josephbeacon.workers.dev/v1/regions` lists no regions.

**Confirm:** `https://beacon-probe.josephbeacon.workers.dev/health` shows each region's last run and its error.

**Do:**
1. If a region shows an error, read it: a `claim answered 401` means the PROBE_TOKEN differs between beacon-probe and
   beacon-core. Set the same value on both: `npx wrangler secret put PROBE_TOKEN` in `apps/api` and in `apps/probe`.
2. If the alarms stopped, wake every region at once:
   `curl -X POST -H "authorization: Bearer $PROBE_TOKEN" https://beacon-probe.josephbeacon.workers.dev/start`.
   The cron does this every minute anyway.
3. If neither helps, redeploy the checkers: `npx wrangler deploy` in `apps/probe`.

A checker that is alive but has nothing due still counts as live: it reports on every claim (`probe_heartbeats`).

## Sign-ins fail with error 1102

**Meaning:** a request ran out of CPU time. On the free plan this happens if password hashing runs in the request.
**Do:** check that `apps/api/wrangler.jsonc` still aliases `@node-rs/argon2` to `./src/argon2-do.ts` and binds `HASHER`.
See `docs/postmortems/2026-11-07-sign-ins-out-of-cpu.md`.

## Alerts aren't arriving

1. Open the incident, then **Alerts**, or Settings → Delivery log. Every attempt is there with its reason.
2. `not sent: email isn't set up`: the RESEND_API_KEY secret is missing on beacon-core.
3. `email provider answered 429`: Resend's free quota (100 a day, shared with Ajo) is used up. It recovers the next day.
4. `slack answered 404` / `discord answered 404`: the webhook was deleted on their side. The channel's owner adds a new one.
5. A channel's **Send a test** button shows the exact answer from the other side.
6. Status page subscribers not getting an update: `select status, count(*) from subscriber_mail group by 1`. Pending
   rows are sent at most 10 a minute and 50 a day across every page; failed rows say why in `last_error`. A subscriber
   who never clicked the confirmation link gets nothing, by design.

## A bad deploy

Roll back to the last good version at once, then look:

```sh
cd apps/api && npx wrangler deployments list     # find the last good version
npx wrangler rollback <version-id>               # beacon-core: the API and the web app together
```

The checkers (`apps/probe`) roll back the same way. A rollback never touches the database.

## Changing the database

Migrations live in `apps/api/migrations` and only ever add. They're applied by the person who holds the database
password, never stored anywhere (with "/" written as %2F):

```sh
DATABASE_URL='postgresql://postgres.<project>:<password>@aws-0-eu-west-2.pooler.supabase.com:5432/postgres' \
  npx tsx apps/api/scripts/migrate.ts
```

Apply migrations before deploying code that needs them.

## The database is unreachable

**Notice:** every page shows "Something went wrong"; `/health` still answers (it doesn't touch the database).
**Do:** check Supabase's status and the project's dashboard. Hyperdrive config `8af85fc6…` holds the connection; if the
password was changed, update it: `npx wrangler hyperdrive update 8af85fc607a441f399499877f6e96583 --origin-password …`.
Keep Hyperdrive's cache off: a monitoring dashboard must never show minute-old data.

## Measuring how Beacon is doing

`DATABASE_URL=… npx tsx apps/api/scripts/slo.ts 24` prints the service levels in `docs/SLO.md` for the last 24 hours.

## Secrets

`SECRET` (seals channel secrets and signs Acknowledge links: rotating it breaks existing links and sealed secrets),
`PROBE_TOKEN` (the checkers' key, on both workers), `RESEND_API_KEY` (email). Set with `npx wrangler secret put NAME`.
Never print them; never commit them.
