// World 1, the Code World, in real projects. Each check: where it happens in Beacon, Ajo and Kyrier, with the code
// read from the file at build time (file + a line it contains + how many lines). "notYet" says honestly when a
// project doesn't do it. The book's own words are never here: this file only adds to them.
const B = (file, find, lines, says) => ({ project: "beacon", file, find, lines, says });
const A = (file, find, lines, says) => ({ project: "ajo", file: `apps/api/${file}`, find, lines, says });
const K = (file, find, lines, says) => ({ project: "kyrier", file: `kyrier-auth-service/${file}`, find, lines, says });
const none = (project, notYet) => ({ project, notYet });

export default {
  part: "w1",
  intro: [
    { project: "anywhere", says: "Every line of every program lives in this world: a name is looked up in the scope where the code was written, then outward. The three projects below are written in TypeScript, but what runs is JavaScript (check 1.2), so everything in this world applies to all three exactly as the book says." },
  ],
  checks: {
    "1.1": [
      B("apps/api/wrangler.jsonc", '"compatibility_date"', 2, "Beacon's core runs on Cloudflare's engine (workerd, V8). The **compatibility date** pins how that engine behaves, so an update at Cloudflare can't change Beacon's behaviour under it. The same code also runs on Node (`apps/api/src/server.ts`): two engines, one code."),
      A("wrangler.jsonc", '"compatibility_date"', 2, "Ajo pins the same date: both run on the same engine behaviour."),
      K("wrangler.toml", "compatibility_date", 1, "Kyrier's auth service is pinned to an older behaviour date, 2024-09-23. Its own config notes a flag that is only the default from 2025-04-01: an older date means some behaviour has to be switched on by hand."),
    ],
    "1.2": [
      B("apps/api/src/app.ts", "const MonitorIn = z.object({", 8, "TypeScript's types vanish when the code runs, so a monitor sent as JSON is checked again at runtime by a Zod schema. `interval_seconds: \"60\"` (a string) is refused here, even though TypeScript was happy at build time."),
      A("src/kernel/http.ts", "input = (spec.body as ZodTypeAny).parse(raw);", 1, "Ajo checks every request body the same way, in one place for all routes."),
      K("src/modules/auth/services/oauth.service.ts", "function text(value: unknown): string {", 3, "Kyrier checks by hand: a value from outside is `unknown` until `typeof` proves it's a string."),
    ],
    "1.3": [
      B("apps/api/tsconfig.json", '"strict"', 1, "`strict` makes TypeScript stop the build at a name that was never declared (a typo like `totl`), before it can become a ReferenceError at runtime. CI runs the same check on every push (check 1.19)."),
      A("tsconfig.json", '"strict"', 1, "Ajo: strict too."),
      K("tsconfig.json", '"strict"', 1, "Kyrier: strict too."),
    ],
    "1.4": [
      B("apps/api/src/alerts.ts", "inc.changed?.[0]", 1, "An incident may have no recorded change before it. `?.[0]` reads the first one only if the list exists, so the alert says \"Changed before…\" or nothing, never a TypeError."),
      A("src/jobs.ts", "job?.data?.id", 1, "Ajo's job log: a failed job might have no data, so each step of the path is guarded."),
      K("src/middleware/service-token.guard.ts", "?.[1] ?? \"\"", 1, "Kyrier: no Authorization header, or one that doesn't match, gives an empty string instead of a crash."),
    ],
    "1.5": [
      B("apps/api/src/app.ts", "export function createApp(d: Deps) {", 3, "Every route in Beacon is written inside `createApp`. When a route uses `db`, JavaScript doesn't find it in the route, so it looks outward and finds this `const { db } = d`. That's how one setting reaches 150 routes without a global."),
      K("src/modules/auth/guards/mail-permissions.ts", "export function mailPermissionsOf(role", 3, "`BY_ROLE` isn't declared in this function: the lookup goes outward to the module, where the table is defined once."),
      none("ajo", "Ajo works the same way (its routes read their dependencies from the scope they were written in); there's nothing different to show here."),
    ],
    "1.6": [
      B("apps/api/src/app.ts", 'const { org, role } = await access(c, "viewer", "monitors:read");', 4, "`.rows[0]` is one hop that may find nothing. Beacon checks the result at once (`if (!m) throw …NOT_FOUND`) before taking any further dot, so a missing monitor is a 404, never `Cannot read properties of undefined`."),
      K("src/middleware/service-token.guard.ts", "?.[1] ?? \"\"", 1, "One hop at a time: `exec(...)` may be null, so `?.[1]`, then a default."),
      none("ajo", "Ajo guards its hops the same way (see 1.4); no extra example."),
    ],
    "1.7": [
      B("apps/api/src/app.ts", "const shown = (m: Record<string, unknown>) => {", 4, "Before a monitor leaves the API, Beacon makes a **copy without** the sealed steps. Changing the copy can't change the row object other code still holds."),
      B("apps/web/src/s-api.jsx", "const move = (i, by) =>", 1, "Reordering steps on the form copies the list first (`[...all]`): React only notices a change when it gets a new array, not the same one changed in place."),
      none("kyrier", "Not shown in Kyrier's auth service: nothing there copies and then changes shared objects."),
    ],
    "1.8": [
      B("apps/api/src/kernel.ts", "export function sameText(a: string, b: string) {", 5, "Comparing secrets (the checkers' token, a webhook signature) with `===` stops at the first wrong character, and the time it takes leaks how much was right. `timingSafeEqual` always takes the same time."),
      A("src/kernel/crypto.ts", "timingSafeEqual(x, y)", 1, "Ajo: the same rule."),
      K("src/middleware/ingress.guard.ts", "timingSafeEqual(ab, bb)", 1, "Kyrier: the same rule, for the gateway's shared secret."),
    ],
    "1.9": [
      B("apps/api/src/engine.ts", "if (!open && fail >= need && !(await inMaintenance(q, m, now))) {", 1, "`inMaintenance` is called here but written further down the file. It works because a `function` declaration is hoisted: it exists before the line that defines it runs. A `const inMaintenance = …` arrow would not be."),
      none("ajo", "Ajo has the same pattern; nothing different to show."),
      none("kyrier", "Kyrier has the same pattern; nothing different to show."),
    ],
    "1.10": [
      B("apps/api/src/app.ts", "const appUrl = (c: Context<Env>) => d.appUrl ?? new URL(c.req.url).origin;", 1, "`??` on purpose: only a missing setting (null or undefined) falls back to the request's own address."),
      B("apps/web/src/s-monitors.jsx", "name: f.name.trim() || hostOf(f.url),", 1, "`||` on purpose: an empty name (`\"\"`) also falls back, to the site's host. With `??`, an empty box would save a monitor with no name."),
      K("src/config/env.ts", "const raw = readRaw(key) ?? fallback;", 1, "Kyrier's settings: `??` keeps a setting that is set but empty, instead of silently replacing it."),
    ],
    "1.11": [
      B("apps/api/src/steps.ts", 'else vars[name] = typeof v === "string" ? v : JSON.stringify(v);', 1, "A value read from an answer may be a string, a number or an object. `typeof` decides: strings are used as they are, everything else as JSON (so `{{id}}` of `7` becomes `7`, not `[object Object]`)."),
      K("src/modules/auth/services/preferences.service.ts", 'typeof input === "string" && /^#[0-9a-fA-F]{6}$/', 1, "Kyrier: a colour preference must be a string AND look like `#a1b2c3`; anything else is ignored."),
      none("ajo", "Ajo checks types through its Zod schemas (see 1.2) rather than `typeof` by hand."),
    ],
    "1.12": [
      B("apps/api/src/app.ts", 'Number(c.req.param("n")) || 0', 1, "An incident number comes from the address as text. `Number(\"abc\")` is `NaN`; `|| 0` turns that into incident 0, which doesn't exist, so the answer is a clean 404."),
      K("src/config/env.ts", "function integer(key: string, fallback: number, min: number): number {", 8, "Kyrier refuses to start with a setting like `PORT=80a`: `Number.isInteger` catches what `Number()` lets through as `NaN`."),
      A("src/job-handlers.ts", "Number(minute) === lagos.getUTCMinutes()", 1, "Ajo's scheduler compares a schedule's text minute with the clock's number, after converting it."),
    ],
    "1.13": [
      B("apps/api/src/steps.ts", "const fill = (text: string", 4, "A value put into an address is encoded first (`encodeURIComponent`): an order id `o 7` becomes `o%207`, so a space or `/` in a value can't change which address is called."),
      none("ajo", "No special string handling in Ajo worth showing here."),
      none("kyrier", "No special string handling in Kyrier worth showing here."),
    ],
    "1.14": [
      B("apps/api/src/app.ts", "export const REGIONS = [", 1, "`as const` makes the list read-only and its type the exact names, so a typo like `\"AFRICA\"` is a build error everywhere the list is used."),
      A("src/kernel/errors.ts", "} as const satisfies Record", 1, "Ajo's table of error codes, frozen the same way."),
      K("src/config/env.ts", 'LOG_LEVEL: oneOf("LOG_LEVEL"', 1, "Kyrier: a setting may only be one of a fixed, frozen list."),
    ],
    "1.15": [
      B("apps/api/src/app.ts", "const b = MonitorIn.parse(await c.req.json());", 1, "TypeScript can't see what a browser sends. Beacon parses every body before using it; a wrong field becomes a 422 that names the field, not a crash later."),
      A("src/kernel/http.ts", "input = (spec.body as ZodTypeAny).parse(raw);", 1, "Ajo: the same, in one place."),
      K("src/modules/auth/services/oauth.service.ts", "function text(value: unknown): string {", 3, "Kyrier: by hand, value by value."),
    ],
    "1.16": [
      B("apps/api/src/steps.ts", "const vars: Record<string, string> = Object.create(null);", 1, "**Found while joining this book to Beacon (8 Nov 2026):** a multi-step check keeps values under names people choose. On a plain `{}`, the name `constructor` already exists (inherited), so `{{constructor}}` would have been filled with a function's text. The form already refused it, so nobody could reach it; the runner now uses an object with no prototype, safe on its own."),
      K("src/modules/auth/guards/mail-permissions.ts", "export function mailPermissionsOf(role", 3, "Kyrier does it right: a role name from outside is looked up only if `Object.hasOwn` says the table itself has it, so `__proto__` or `constructor` gets no permissions."),
      none("ajo", "No place in Ajo's API was found where a person's text becomes an object key. If one is added: `Object.hasOwn`, a `Map`, or `Object.create(null)`."),
    ],
    "1.17": [
      B("apps/api/src/app.ts", "if (e instanceof z.ZodError) return c.json(", 1, "One error handler reads each error's type: a ZodError is the caller's mistake (422, with the fields), an AppError has its own status, anything else is logged and becomes a plain 500 that leaks nothing."),
      A("src/app.ts", "app.onError((e, c) => {", 4, "Ajo: the same idea, with a request id in every answer."),
      K("src/modules/auth/emails/delivery.ts", "if (error instanceof EmailProviderError) return error.message;", 1, "Kyrier: a provider's error is shown in its own words; any other error isn't."),
    ],
    "1.18": [
      B("apps/api/package.json", '"type": "module"', 1, "Every file is an ES module, so strict mode is always on: assigning to an undeclared name throws instead of creating a global."),
      A("package.json", '"type": "module"', 1, "Ajo: the same."),
      K("package.json", '"type": "module"', 1, "Kyrier: the same."),
    ],
    "1.19": [
      B(".github/workflows/ci.yml", "npm run typecheck -w @beacon/api", 4, "Before anything is deployed, CI runs the type check and the tests; a failure stops the deploy."),
      A("package.json", '"typecheck": "tsc --noEmit"', 4, "Ajo's checks, the same commands."),
      K("package.json", '"typecheck": "tsc --noEmit"', 2, "Kyrier: type check, then unit tests and contract tests."),
    ],
    "1.20": [
      { project: "beacon", says: "**A real case, 8 Nov 2026:** the status page answered 500. The log (`wrangler tail beacon-core`) showed the real error in one line: `Connection terminated unexpectedly`, on every route and on the cron. That pointed away from the code and to the database connection, then to the free plan's daily query limit. Read the real error first; guess after." },
      none("ajo", "Ajo was hit by the same limit the same day; its `/health/ready` said `\"db\": \"down\"`."),
      none("kyrier", "No Kyrier example yet."),
    ],
    "1.21": [
      B("apps/api/test/core.test.ts", 'describe("changing a monitor", () => {', 3, "After a real bug (Pause reset a monitor's settings, 8 Nov 2026), this test was written to prove it can't come back: it changes one field and checks every other one is untouched."),
      A("test/api/circle-life.test.ts", 'describe("sign-up and sign-in", () => {', 3, "Ajo tests the real API with a real database, the way a person uses it."),
      K("tests/guards/mail-permissions.test.ts", 'describe("mailPermissionsOf", () => {', 2, "Kyrier proves its permission table, including that an unknown role gets nothing."),
    ],
  },
  extra: [
    {
      title: "Two engines, one code",
      says: "Beacon's core runs on Cloudflare (workerd) in production and on Node on a laptop or server, from the same files. Only the doors differ: `worker.ts` for Cloudflare and `server.ts` for Node. Everything in World 1 behaves the same in both, because both are V8 running the same JavaScript.",
      items: [B("apps/api/src/worker.ts", "export default {", 3, "Cloudflare's door."), B("apps/api/src/server.ts", "const server = serve({ fetch: fetchFor", 1, "Node's door: the same `app.fetch`.")],
    },
  ],
};
