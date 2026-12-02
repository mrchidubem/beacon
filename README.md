# Beacon

Uptime monitoring, incidents and status pages that answer the first minute of an outage, not just announce it.

Teams add the sites, APIs, multi-step API journeys, scheduled jobs, certificates and domains they depend on. Beacon
checks them from several regions, confirms a failure from a second region before anyone is woken, answers the first minute's five questions
(is it real, is it us or them, what changed, who is affected, have customers been told), pages whoever is on call until
someone answers, tells the status page's email subscribers what was published, and keeps a status history nobody can
quietly rewrite.

- Live: https://beacon-core.josephbeacon.workers.dev
- A live status page (the demo company, Kola Foods): https://beacon-core.josephbeacon.workers.dev/s/kola-foods
- The approved design, every screen: https://beacon-design.josephokafor.workers.dev

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screens/beacon-home-dark.webp">
  <img alt="Beacon's home page: the first minute of an outage, answered" src="docs/screens/beacon-home-light.webp" width="100%">
</picture>

<p>
  <img alt="A public status page with its 90-day history" src="docs/screens/beacon-status-light.webp" width="66%">
  <img alt="An incident on a phone" src="docs/screens/beacon-inc-light-phone.webp" width="22%">
</p>

## How it fits together

```
 Cloudflare, one region each                Cloudflare Worker: beacon-core                  PostgreSQL (Supabase)
 ┌──────────────────────┐  claim / results  ┌──────────────────────────────────────┐  Hyperdrive  ┌────────────────┐
 │ apps/probe            │ ───────────────▶ │ apps/api  (Hono)                       │ ───────────▶ │ monitors        │
 │ a Durable Object per  │   service binding│  · the API and the web app (apps/web)  │              │ check_results   │
 │ region; every 30 s it │                  │  · the incident engine (3 fail / 2 pass)│              │ incidents       │
 │ claims due checks,     │                  │  · alerts: outbox → deliveries, once    │              │ seal_log (chain)│
 │ runs them, reports the │                  │  · escalation, heartbeats, expiry       │              │ …               │
 │ city it really ran in  │                  │  · cron each minute; Hasher DO for      │              └────────────────┘
 └──────────────────────┘                  │    passwords (free-plan CPU limit)      │
                                            └──────────────────────────────────────┘
                                               │ Slack · Discord · Telegram · email (Resend) · signed webhooks
```

The same core also runs on Node (`apps/api/src/server.ts`) with its own loops instead of the cron, from the same code.

## Run it on your machine

```sh
npm install
docker run -d -p 54330:5432 -e POSTGRES_USER=beacon -e POSTGRES_PASSWORD=beacon -e POSTGRES_DB=beacon postgres:17
DATABASE_URL=postgres://beacon:beacon@localhost:54330/beacon npx tsx apps/api/scripts/migrate.ts
DATABASE_URL=postgres://beacon:beacon@localhost:54330/beacon SECRET=$(openssl rand -hex 32) CORE_REGIONS=LOCAL npm run dev:api
BEACON_API=http://localhost:8787 npm run dev -w @beacon/web   # then open http://localhost:5191
```

With `CORE_REGIONS=LOCAL` the core checks monitors itself, so no regional checkers are needed locally.

## Tests

- `npm test -w @beacon/api`: 63 tests against a real PostgreSQL the tests start themselves (tenancy and roles, the
  SSRF guard, the incident engine, alerts sent once, escalation, the sealed history and its privacy, heartbeats, expiry,
  maintenance, postmortems, reports, password resets, invitations, multi-step API checks, email subscribers).
- `npx vitest run --root apps/probe`: the regional checker's logic, 8 tests.
- `node apps/web/live.mjs`: the whole product in a real browser against the live site, including a real incident,
  and every screen at 1440, 390 and 360 pixels wide.

## Deploying

`.github/workflows/ci.yml` checks every push and deploys `main` only after a person approves it in GitHub's
"production" environment. By hand, on Beacon's own Cloudflare account (8bf27179…, `XDG_CONFIG_HOME="$HOME/.cf-beacon"`): `npx wrangler deploy` in `apps/api` (it builds
the web app first) and in `apps/probe`. Database changes are applied by their owner: see `docs/RUNBOOK.md`.

## Documents

- `docs/RUNBOOK.md`: what to do when something goes wrong.
- `docs/WORLD-BOOK.md`: how to read the World Book, its Tools and practice labs, where it lives, and how to keep it true when code changes.
- `docs/SLO.md`: the service levels Beacon holds itself to, and how they're measured (`apps/api/scripts/slo.ts`).
- `docs/postmortems/`: what went wrong in production, and what changed.
- `load/`: the load test and its results.

## Honest limits

- Cloudflare decides where each checker runs: the region called Africa runs in Paris today. Every result records the
  real city. Checks from inside Africa need a small server there.
- SMS, WhatsApp, voice calls and browser journeys need paid providers and aren't built yet.
- Email goes through Resend on kyrier.com, sharing Ajo's free quota (100 a day) for now. Status page subscribers get
  at most 50 of those a day across every page (`apps/api/src/subscribers.ts`); anything beyond waits its turn.
