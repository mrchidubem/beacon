// World 12 told in full for each project: the book's seven steps (what you know, the problem, the story, the tool,
// right, wrong, in your words), from what really happened in Beacon, Ajo and Kyrier. Plus the eight stages.
const card = (project, c, code) => ({ project, card: c, ...(code ?? {}) });
const at = (file, find, lines) => ({ file, find, lines });
const say = (project, says) => ({ project, says });
const BEACON_URL = "https://beacon-core.josephbeacon.workers.dev";

const FULL = {
  /* ---------- the eight stages, for each project ---------- */
  "w12-s1": [
    say("beacon", "**Machine.** Beacon's core runs in Cloudflare's data centres as the Worker `beacon-core`; its checkers run as `beacon-probe` (one Durable Object per region: Paris and Atlanta today); the database is Supabase in London. On a laptop the same core runs on Node (`apps/api/src/server.ts`)."),
    say("ajo", "**Machine.** Ajo's API runs as a Worker (`ajo.josephokafor.workers.dev`) and also as a Node container; its jobs run on Cloudflare Queues or BullMQ."),
    say("kyrier", "**Machine.** Kyrier's auth service runs as the Worker `kyrier-edge` and as a Node container (`Dockerfile`), from the same code."),
  ],
  "w12-s2": [
    say("beacon", "**Exists.** `export default { fetch, scheduled }` in `apps/api/src/worker.ts`, and every binding the code uses is declared in `wrangler.jsonc`: `HYPERDRIVE`, `HASHER`, `ASSETS`. The checkers declare `CORE` and `PROBE`."),
    say("ajo", "**Exists.** Ajo exports `fetch`, `scheduled` and `queue`, and declares its Queue and Hyperdrive bindings."),
    say("kyrier", "**Exists.** Kyrier exports `fetch` and turns on `nodejs_compat` and `nodejs_compat_populate_process_env`, without which `pg` and its settings wouldn't exist."),
  ],
  "w12-s3": [
    say("beacon", "**Pointer.** `run_worker_first` decides which addresses reach Beacon's code (`/v1/*`, `/status/*`, `/health`, `/hb/*`, `/book-data/*`); everything else is the web app's files. Inside, the path is read from `new URL(request.url)`."),
    say("ajo", "**Pointer.** Ajo's list: `/api/*`, `/health/*`, `/metrics`, `/openapi.json`, `/docs`, `/invites/*`."),
    say("kyrier", "**Pointer.** Kyrier's Worker answers every path and lets its Hono app route them (`/api/v1/auth`, `/api/v1/users`, `/internal/v1`)."),
  ],
  "w12-s4": [
    say("beacon", "**Order.** Every call returns a Response; the answer goes first and slower work (alerts, emails, closing the database pool) follows under `ctx.waitUntil`."),
    say("ajo", "**Order.** The same: cron work runs under `ctx.waitUntil`."),
    say("kyrier", "**Order.** Kyrier closes its database connection BEFORE answering, on purpose (see 12.9)."),
  ],
  "w12-s5": [
    say("beacon", "**State.** A body is read once: the shared status copy hands each reader its own bytes. Headers of a fetched Response can't be changed: Beacon makes a new Response. A Durable Object alarm has no request, so the checker reads its city from Cloudflare's trace page instead of `request.cf`."),
    say("ajo", "**State.** Ajo reads a webhook's body once, as raw text, for its signature."),
    say("kyrier", "**State.** Kyrier's per-request database client lives only for that request."),
  ],
  "w12-s6": [
    say("beacon", "**Protected.** Secrets come from `env` (set with `wrangler secret put`); the app built once per isolate keeps no person's data; the checkers reach the core over a Service Binding with their own token, never through the public address."),
    say("ajo", "**Protected.** Secrets in Cloudflare; a local `.env.live` never committed or printed."),
    say("kyrier", "**Protected.** Secrets in Cloudflare; the frontend proves itself with a key in a header (`X-Kyrier-Frontend-PSK`)."),
  ],
  "w12-s7": [
    say("beacon", "**Fails safely.** Every throw is caught by the app's error handler, so Cloudflare's error 1101 never shows. The free plan's limits (CPU per request, Hyperdrive queries per day) shaped Beacon: the password hasher moved into a Durable Object, and the checkers slowed to every 30 seconds."),
    say("ajo", "**Fails safely.** A failed queue job goes back on the queue; Cloudflare gives up after 5 retries."),
    say("kyrier", "**Fails safely.** One error handler for the app; a failed close of the database is caught and ignored, never thrown into the answer."),
  ],
  "w12-s8": [
    say("beacon", "**Seen and ended.** `npx wrangler tail beacon-core` shows every request live; `scheduled` and `alarm` are the other doors, each ending on its own when its work is done."),
    say("ajo", "**Seen and ended.** Logs as JSON lines; Sentry for unexpected errors; `scheduled` and `queue` doors."),
    say("kyrier", "**Seen and ended.** Its logger writes JSON lines, read with `wrangler tail kyrier-edge`."),
  ],

  /* ---------- checks told in full ---------- */
  "12.3": [
    card("beacon", {
      know: "Cloudflare runs Beacon by calling the `fetch` function in the default export of `apps/api/src/worker.ts`, once per request. Beacon's export also has `scheduled`, which Cloudflare calls every minute for the cron.",
      problem: "If the default export had no `fetch`, every page of Beacon, the API, the status pages and the checkers' calls would all fail with the same 500.",
      story: "When Beacon first moved onto Cloudflare (7 Nov 2026), `worker.ts` became the second door to the same app: Node's door is `server.ts`, Cloudflare's is this export. Both hand requests to one Hono app, so the code behind them is identical.",
      steps: [["A request reaches Cloudflare for `beacon-core`", "Cloudflare loads the bundle and looks for `default.fetch`"], ["`fetch(request, env, ctx)` runs", "the status data is served from memory, or the request goes to the Hono app"], ["Every minute, the cron fires", "Cloudflare calls `default.scheduled` instead"]],
      tool: { what: "Ask Beacon's live Worker for its health, then watch its log while you do.", where: "Git Bash, in `C:/Users/dubicventures/my-world/beacon/apps/api`. For the log, a second Git Bash window.", type: `curl -i ${BEACON_URL}/health\n\n# in the second window (Beacon's own Cloudflare account, 8bf27179):\nXDG_CONFIG_HOME="$HOME/.cf-beacon" npx wrangler tail beacon-core`, good: 'HTTP/2 200\ncontent-type: application/json\n\n{"ok":true}', bad: "500  Handler does not export a fetch() function." },
      right: "`export default { async fetch(...) {...}, scheduled(...) {...} }`: both doors present.",
      wrong: "`export default app` from a Hono app works for `fetch` but has no `scheduled`, so the every-minute work (heartbeats, alerts, expiry) would never run, silently.",
      words: "Cloudflare doesn't start Beacon; it calls Beacon's `fetch`, once per request.",
    }, at("apps/api/src/worker.ts", "export default {", 3)),
    card("ajo", {
      know: "Ajo's Worker exports three doors: `fetch` for requests, `scheduled` for its cron, `queue` for background jobs from Cloudflare Queues.",
      problem: "A missing `queue` door would leave every payment webhook stored but never processed.",
      story: "Ajo runs the same app on Node (with BullMQ) and on Workers (with Cloudflare Queues). The Workers door adapts: jobs arrive in batches through `queue`.",
      tool: { what: "Run Ajo locally the Workers way.", where: "Git Bash, in `C:/Users/dubicventures/my-world/ajo/apps/api`.", type: "npm run dev:workers", good: "Ready on http://localhost:8787", bad: "Handler does not export a fetch() function." },
      right: "All three doors exported; each does one job.", wrong: "Jobs enqueued with no consumer: they pile up and nothing happens.", words: "Ajo has three doors on Cloudflare: requests, the clock, and the queue.",
    }, at("apps/api/src/worker.ts", "fetch(request: Request, env: Env, ctx: Ctx) {", 3)),
    card("kyrier", {
      know: "Kyrier's Worker is `kyrier-edge`. Its `fetch` opens a database client for the request, hands the request to the Hono app, then closes the client.",
      problem: "Without the export, the Worker deploys but every request fails.",
      story: "Kyrier wraps each request with `withRequestDb`, so a connection exists exactly as long as one request.",
      tool: { what: "Run Kyrier's Worker locally.", where: "Git Bash, in `C:/Users/dubicventures/yuniq-technologies/kyrier-backend/kyrier-auth-service` (read only for you here: run it, don't change it).", type: "npx wrangler dev", good: "Ready on http://localhost:8787", bad: "No such module \"node:net\"  (nodejs_compat is missing)" },
      right: "`export default { async fetch(request, env, ctx) {...} }`.", wrong: "An export that forgets to return the app's Response.", words: "Kyrier's Worker opens a database client per request, runs the app, closes it.",
    }, at("kyrier-auth-service/src/worker.ts", "async () => app.fetch(request, env, ctx as never),", 3)),
  ],

  "12.9": [
    card("beacon", {
      know: "After `fetch` returns, Cloudflare may stop the isolate. `ctx.waitUntil(promise)` keeps it alive until that promise settles.",
      problem: "Beacon must answer the checker fast, but it also has to send alerts and close the request's database pool after answering.",
      story: "When a checker reports a failure that opens an incident, Beacon answers the checker at once, then sends the alerts under `waitUntil`, so Tunde's phone rings seconds later instead of at the next minute's cron. Every request's database pool is closed the same way, after the answer.",
      steps: [["The checker posts its results", "`/v1/probe/results` answers `{recorded, opened}` at once"], ["`later(alerts())` is collected", "nothing waits for it before the answer"], ["`ctx.waitUntil(...)` runs the alerts, then `pool.end()`", "the email or Slack message arrives seconds later"]],
      tool: { what: "Watch the work that happens after the answer.", where: "Git Bash, in `my-world/beacon/apps/api`.", type: 'XDG_CONFIG_HOME="$HOME/.cf-beacon" npx wrangler tail beacon-core --format pretty', good: "POST /v1/probe/results - Ok\n  (log) …alerts sent", bad: "(error) alerts Error: …   ← the after-work failed, but the answer had already gone out fine" },
      right: "`ctx.waitUntil(Promise.allSettled(after).finally(() => pool.end()))`: every piece of after-work finishes, then the pool closes.",
      wrong: "Starting the alerts without `waitUntil`: Cloudflare may cut them off the moment the answer leaves (12.10).",
      words: "Answer first; `waitUntil` keeps the Worker alive for what comes after.",
    }, at("apps/api/src/worker.ts", "ctx.waitUntil(Promise.allSettled(after).finally(() => pool.end()));", 1)),
    card("ajo", {
      know: "Ajo's cron work runs under `ctx.waitUntil(run)` so the scheduled handler can return at once.",
      problem: "A scheduled job that takes longer than the handler would be cut off.",
      story: "Every minute Ajo's `scheduled` checks which jobs are due on Lagos time and runs them under `waitUntil`.",
      right: "`ctx.waitUntil(run)`.", wrong: "`scheduled` returning before its work, with no `waitUntil`.", words: "Ajo's clock work runs under `waitUntil`.",
    }, at("apps/api/src/worker.ts", "ctx.waitUntil(run);", 1)),
    card("kyrier", {
      know: "Kyrier does the opposite for its database connection: it awaits the close BEFORE returning the answer.",
      problem: "Its team saw an isolate stop answering after a few requests when sockets were still closing in the background while the next request arrived.",
      story: "So `fetch` runs the app, awaits `close()`, and only then returns the result. The answer is a few milliseconds later; the isolate stays healthy.",
      right: "For Kyrier: `await close().catch(() => {}); return result;`", wrong: "For Kyrier, closing under `waitUntil`, which is what made isolates stop answering.", words: "Same tool, different measured choice: Kyrier closes first, Beacon closes after. If Beacon's isolates ever stop answering under load, this is the first thing to try.",
    }, at("kyrier-auth-service/src/worker.ts", "Awaited before the response is returned, not deferred with `waitUntil`", 6)),
  ],

  "12.15": [
    card("beacon", {
      know: "A Service Binding lets one Worker call another directly inside Cloudflare, through `env.NAME.fetch(...)`, without going out to the internet.",
      problem: "Beacon's checkers (`beacon-probe`) must call the core (`beacon-core`) to claim checks and report results.",
      story: "The first version called the core's public workers.dev address. Cloudflare refused: one Worker can't call another on the same account by its workers.dev address. The fix was a Service Binding called `CORE`; the checker still builds the same URLs, but sends them through `env.CORE.fetch`.",
      steps: [["The checker's alarm fires", "it calls `tick(...)` with `this.env.CORE.fetch` as its way to the core"], ["`POST /v1/probe/claim` goes through the binding", "the core answers with the checks due in that region"], ["Results go back the same way", "the core records them and opens incidents"]],
      tool: { what: "See each region's checker and its last run.", where: "Any browser, or Git Bash.", type: "curl -s https://beacon-probe.josephbeacon.workers.dev/health", good: '[{"region":"AFR","last":{"ok":true,"checks":3,"colo":"CDG"}}, …]', bad: '"error":"claim answered 401"   ← wrong token, or the core is down' },
      right: '`"services": [{ "binding": "CORE", "service": "beacon-core" }]` and `this.env.CORE.fetch(url, init)`.',
      wrong: "`fetch(\"https://beacon-core.josephbeacon.workers.dev/…\")` from another Worker on the same account: refused.",
      words: "Worker to Worker inside Cloudflare: use a Service Binding, not the public address.",
    }, at("apps/probe/wrangler.jsonc", '"services": [{ "binding": "CORE", "service": "beacon-core" }],', 1)),
    say("ajo", "Ajo is one Worker; it calls no other Worker of its own. **Expect a Service Binding** if its job runner ever becomes a separate Worker."),
    card("kyrier", {
      know: "Kyrier's services call each other on internal routes (`/internal/v1`), proving themselves with a service token instead of the frontend's key.",
      problem: "The Mail service has to check a person's session with the auth service.",
      story: "The auth service mounts internal routes guarded by `service-token`; the Mail service calls them. On Cloudflare a Service Binding between the two Workers is the natural next step (not configured yet).",
      right: "Internal routes, their own guard, not reachable with the public key.", wrong: "Internal routes reachable by anyone who finds the address.", words: "Services talk on their own internal door, with their own key.",
    }, at("kyrier-auth-service/src/app.ts", 'app.route("/internal/v1", createInternalRoutes({ verifySession }, "service-token"));', 1)),
  ],

  "12.17": [
    card("beacon", {
      know: "Cloudflare's free plan limits each request's CPU time (about 10 ms), and Hyperdrive's free plan allows 100,000 database queries a day for the whole account.",
      problem: "Hashing a password with argon2 takes far more than 10 ms of CPU. And a busy day of tests can use 100,000 queries.",
      story: "On 7 Nov 2026, two in three sign-ins failed with error 1102 (CPU exceeded). The fix moved hashing into a Durable Object, which may use more CPU. On 8 Nov 2026, load tests and live tests used the day's 100,000 queries: every database call failed with `Connection terminated unexpectedly` until midnight UTC, for Beacon and for Ajo, which shares the account. The checkers now run every 30 seconds instead of 10.",
      steps: [["A burst of tests", "queries pile up past the day's allowance"], ["Hyperdrive refuses connections", "`Connection terminated unexpectedly` on every route"], ["Midnight UTC", "the allowance resets; everything answers again"]],
      tool: { what: "See today's query count, the number that ran out.", where: "A browser: dash.cloudflare.com → your personal account → Workers & Pages → Hyperdrive → `beacon` → Metrics.", type: "(no command: it's a dashboard page)", good: "Queries today: well under 100,000", bad: "Queries today: 100,000   ← every query fails until 00:00 UTC" },
      right: "Measure the budget before load testing; keep background work slow enough to leave room.",
      wrong: "Load testing a shared free account: it took down two products for a night.",
      words: "On the free plan, CPU per request and queries per day are the walls; know where they are before you run into them.",
    }),
    card("ajo", {
      know: "Ajo shares the same Cloudflare account, so the same 100,000-a-day Hyperdrive allowance.",
      problem: "Beacon's tests used it up, and Ajo's database calls failed too.",
      story: "On 8 Nov 2026 Ajo's `/health/ready` answered `{\"status\":\"unavailable\",\"db\":\"down\"}` while its home page still loaded (static files need no queries).",
      tool: { what: "Ask Ajo whether its database is reachable.", where: "Git Bash or a browser.", type: "curl -s https://ajo.josephokafor.workers.dev/health/ready", good: '{"status":"ok", …}', bad: '{"status":"unavailable","db":"down","redis":"ok"}' },
      right: "Readiness that reports the database separately: it told the truth at once.", wrong: "Assuming the home page loading means the app works.", words: "Two products on one account share one allowance.",
    }),
    say("kyrier", "Kyrier runs on a different account with its own limits; **expect** the same walls if it moves to a free plan."),
  ],

  "12.18": [
    card("beacon", {
      know: "`wrangler tail` streams a Worker's live log: every request, its outcome, and anything logged with `console.log` or `console.error`.",
      problem: "On 8 Nov 2026 the status page and the portfolio's Beacon section showed nothing, and the cause wasn't visible from outside.",
      story: "The tail showed one line on every request and on the cron: `Connection terminated unexpectedly`. That ruled out the new code (it failed everywhere, old routes too) and pointed at the database connection, then at Hyperdrive's daily limit.",
      tool: { what: "Watch Beacon live.", where: "Git Bash, in `my-world/beacon/apps/api`.", type: 'XDG_CONFIG_HOME="$HOME/.cf-beacon" npx wrangler tail beacon-core --format pretty', good: "GET https://beacon-core…/status/kola-foods/summary.json - Ok", bad: "(error) unexpected Error: Connection terminated unexpectedly" },
      right: "Read the real error first, then the guess.", wrong: "Changing code before reading the log.", words: "The log said where to look in one line.",
    }),
    say("ajo", "Ajo writes JSON log lines and sends unexpected errors to Sentry; `npx wrangler tail` (in `my-world/ajo/apps/api`) shows the same live stream."),
    say("kyrier", "Kyrier logs JSON lines through its own logger; `npx wrangler tail kyrier-edge` shows them."),
  ],
};

/* plain English beside the code, and the buttons each step opens */
const EXTRA = {
  "12.3": {
    beacon: { plain: "This is the door Cloudflare knocks on. Every request to Beacon arrives at `fetch`; every minute Cloudflare also calls `scheduled`.", explain: [["export default {", "Everything Cloudflare can call lives in this one exported object."], ["async fetch(request", "Called once for every request: a page, an API call, a checker reporting."], ["const url = new URL(request.url);", "Reads the address asked for, to decide how to answer."]], tool: { request: { method: "GET", path: "/health" } } },
    ajo: { plain: "Ajo's door: the same `fetch`, handing each request to its Hono app.", explain: [["fetch(request: Request, env: Env, ctx: Ctx) {", "Cloudflare calls this for every request to Ajo."]] },
    kyrier: { plain: "Kyrier's door opens a database connection for this one request, runs the app, then closes it.", explain: [["withRequestDb", "A database client that exists only while this request runs."], ["app.fetch(request, env, ctx", "The Hono app answers the request."]] },
  },
  "12.9": {
    beacon: { plain: "After the answer has gone, this line keeps the Worker alive until every bit of after-work is done, then closes the database.", explain: [["ctx.waitUntil", "Tells Cloudflare: don't stop yet, there's still work."], ["Promise.allSettled(after)", "Waits for every piece of after-work, even ones that fail."], ["pool.end()", "Closes this request's database connections at the very end."]] },
    ajo: { plain: "Ajo's clock work (every minute) runs under `waitUntil` so Cloudflare doesn't cut it off.", explain: [["ctx.waitUntil(run);", "Keep running until the scheduled jobs are done."]] },
    kyrier: { plain: "Kyrier closes its database connection before it answers, on purpose, and says why in the comment.", explain: [["Awaited before the response is returned", "The reason: closing in the background made isolates stop answering."]] },
  },
  "12.15": {
    beacon: { plain: "The checkers reach the core through a private line inside Cloudflare called `CORE`, not through the public address.", explain: [['"services"', "Declares the private line: the binding is called CORE and leads to the Worker beacon-core."]] },
    kyrier: { plain: "Kyrier's internal door: other Kyrier services call these routes with their own service key.", explain: [['app.route("/internal/v1"', "Mounts the internal routes; only callers with the service token get in."]] },
  },
};
for (const [check, byProject] of Object.entries(EXTRA)) {
  for (const item of FULL[check] ?? []) {
    const extra = byProject[item.project];
    if (!extra || !item.card) continue;
    item.card.plain = extra.plain;
    item.card.explain = extra.explain;
    if (extra.tool) item.card.tool = { ...item.card.tool, ...extra.tool };
  }
}
// the rest of World 12, and the missing steps of the cards above
import { MORE, PATCH } from "./w12-more.mjs";
for (const [k, v] of Object.entries(MORE)) FULL[k] = v;
for (const [k, byProject] of Object.entries(PATCH)) {
  for (const [project, part] of Object.entries(byProject)) {
    const item = FULL[k].find((x) => x.project === project);
    if (!item) continue;
    item.card = { ...(item.card ?? {}), ...part, tool: { ...(item.card?.tool ?? {}), ...(part.tool ?? {}) } };
    delete item.says;
  }
}
export default FULL;
