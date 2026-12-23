# Beacon

**Uptime monitoring, incidents and status pages that answer the first minute of an outage, not just announce it.**

Teams add the sites, APIs, multi-step API journeys, DNS records, TCP and TLS ports, scheduled jobs and certificates they depend on. Beacon checks them from six regions, confirms a failure from a second region before anyone is woken, answers the first minute's five questions (is it real, is it us or them, what changed, who is affected, have customers been told), pages whoever is on call until someone answers, and keeps a status history nobody can quietly rewrite.

**[Open Beacon](https://beacon-core.josephbeacon.workers.dev)** · **[Try the demo, no account](https://beacon-core.josephbeacon.workers.dev/o/demo)** · **[A public status page](https://beacon-core.josephbeacon.workers.dev/s/demo)**

The demo is a sample company in the middle of an outage. The regional checkers are paused for now to keep costs down, so real monitors show when they were last checked instead of a green light.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screens/beacon-home-dark.webp">
  <img alt="Beacon's Overview during an outage: what is down, which cities see it, and every monitor on one clock" src="docs/screens/beacon-home-light.webp" width="100%">
</picture>

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screens/beacon-incident-dark.webp">
    <img alt="An incident: is it real, us or them, what changed, who is affected, have customers been told" src="docs/screens/beacon-incident-light.webp" width="72%">
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screens/beacon-phone-dark.webp">
    <img alt="The same outage on a phone" src="docs/screens/beacon-phone-light.webp" width="24%">
  </picture>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screens/beacon-status-dark.webp">
  <img alt="The public status page customers see" src="docs/screens/beacon-status-light.webp" width="100%">
</picture>

## Engineering

| Promise | How it is kept |
|:--|:--|
| **Confirmed before anyone is woken** | Three failures in a row open an incident, and only once a second region agrees: 13 s from a broken monitor to a confirmed incident. |
| **Every alert goes out once** | Incidents and their alerts are written in one transaction through an outbox; one tap on the link inside an alert stops the escalation. |
| **No requests into private networks** | Private and internal addresses are refused after DNS resolution and again on every redirect (SSRF protection). |
| **A history nobody can rewrite** | Every incident and update is sealed into a hash chain that any visitor's browser can verify, while private details stay hidden behind salted hashes. The idea as a small library you can read: [sealed-log](https://github.com/mrchidubem/sealed-log). |
| **Never a false green** | When checks stop arriving, the status page says "We can't confirm this right now" and gives the time of the last real answer. Each check records the city it really ran in. |
| **Tested** | 82 server tests on a real PostgreSQL and 9 tests for the regional checkers, plus a browser run of every screen at desktop and phone sizes. |

```mermaid
flowchart LR
  subgraph Regions[Six regional checkers: Durable Objects]
    C1[Probe] --- C2[Probe]
  end
  Regions -->|claim checks / report results| A[Beacon Worker: Hono API + web app]
  A --> D[(PostgreSQL via Hyperdrive)]
  A -->|alerts, once| N[Slack · Discord · Telegram · email · signed webhooks]
  A --> S[Public status pages + RSS/Atom]
```

**Stack:** React, TypeScript, Vite, Tailwind CSS, Hono, Zod, PostgreSQL, Cloudflare Workers, Durable Objects, Hyperdrive, Resend, Vitest, Playwright.

## Source code

The code lives in a private repository. I'm glad to walk an engineering team through it, live and in detail.

**[mrchidubem8@gmail.com](mailto:mrchidubem8@gmail.com)** · [Portfolio](https://portfolio.josephokafor.workers.dev) · [LinkedIn](https://www.linkedin.com/in/dubicventures)
