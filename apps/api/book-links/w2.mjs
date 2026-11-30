// World 2, the Global World (config, env, secrets), in real projects.
const B = (file, find, lines, says) => ({ project: "beacon", file, find, lines, says });
const A = (file, find, lines, says) => ({ project: "ajo", file: `apps/api/${file}`, find, lines, says });
const K = (file, find, lines, says) => ({ project: "kyrier", file: `kyrier-auth-service/${file}`, find, lines, says });
const say = (project, says) => ({ project, says });
const none = (project, notYet) => ({ project, notYet });

export default {
  part: "w2",
  intro: [say("anywhere", "Every program needs settings it must not hard-code: where the database is, which email service, which secrets. On a server they arrive as environment variables when the process starts; on Cloudflare they arrive as `env`, a parameter of every call. Both kinds appear below, in the same three projects.")],
  checks: {
    "2.1": [
      B("apps/api/src/server.ts", "const env = process.env;", 6, "On Node, Beacon reads `process.env`, filled when the process starts."),
      B("apps/api/src/worker.ts", "type Env = {", 1, "On Cloudflare, the same settings arrive as `env`, typed here: bindings (the database, the hasher), secrets and plain vars."),
      A("src/config.ts", "export function loadConfig(", 8, "Ajo reads `process.env` once, through one schema."),
      K("wrangler.toml", "nodejs_compat_populate_process_env", 1, "Kyrier on Cloudflare asks for `process.env` to be filled from `env`, so the same code reads settings the same way on both runtimes."),
    ],
    "2.2": [
      B("apps/api/src/worker.ts", "let booted:", 1, "One copy of Beacon (an isolate) serves many requests, so the app is built once per isolate and kept here. Nothing about one request may be kept in it: requests from different people share this variable."),
      B("apps/api/src/worker.ts", "const kept = new Map<string, { until: number; got: Promise<Kept> }>();", 1, "The 10-second copy of the public status page is also per isolate: two copies of Beacon may each hold their own, which is fine for public data."),
      none("ajo", "Ajo builds its app the same way; see World 12 (12.7) for the Worker entry."),
      none("kyrier", "Kyrier's Worker entry has the same rule; see World 12 (12.7)."),
    ],
    "2.3": [
      A("src/config.ts", "export function loadConfig(", 8, "Every required key is checked at once; the error lists all that are wrong, by name, and the app refuses to start."),
      K("src/config/env.ts", "function required(key: string): string {", 4, "Kyrier: `required(...)` stops the start, naming the variable and never echoing a value."),
      B("apps/api/src/server.ts", "const need = (k: string) => {", 5, "Beacon on Node: `need()` stops the start at the first missing key. Ajo's way (all at once, in one schema) is better: you see every missing key in one go."),
    ],
    "2.4": [
      B("apps/api/package.json", "--env-file-if-exists=.env", 1, "Beacon's dev command loads `.env` from the folder it runs in, and doesn't fail if there's none (the tests start their own database)."),
      none("ajo", "Ajo's `.env` handling is in its scripts; on Cloudflare there's no `.env` at all (see 2.5)."),
      K("wrangler.toml", "# Secrets are NOT read from .env.", 1, "Kyrier says it plainly: on Cloudflare, `.env` isn't read; secrets come from Cloudflare."),
    ],
    "2.5": [
      B("apps/api/wrangler.jsonc", '"hyperdrive":', 1, "Beacon's database binding. A binding in code but missing here is `undefined` at runtime: the build doesn't catch it."),
      K("wrangler.toml", "# Secrets are NOT read from .env.", 1, "Kyrier's secrets are set with `wrangler secret put`, never in the file."),
      none("ajo", "Ajo's bindings are in its `wrangler.jsonc` the same way (Hyperdrive, KV)."),
    ],
    "2.6": [
      K("src/config/env.ts", "function readRaw(key: string): string | undefined {", 4, "A typo like `env.DATABSE_URL` is just `undefined`, no error. Kyrier reads every key through one function, so a missing or empty key is caught in one place."),
      A("src/config.ts", "export type Config = Readonly<z.infer<typeof schema>>;", 1, "Ajo gets a type for its config from the schema: `cfg.DATABSE_URL` is then a build error."),
      B("apps/api/src/worker.ts", "type Env = {", 1, "Beacon types `env` on Cloudflare, so `env.SECRT` fails the type check."),
    ],
    "2.7": [
      B("apps/api/package.json", '"type": "module"', 1, "Modules are strict (World 1, 1.18): assigning to an undeclared name throws instead of quietly creating a global."),
      none("ajo", "Same in Ajo (`\"type\": \"module\"`)."),
      none("kyrier", "Same in Kyrier."),
    ],
    "2.8": [
      B("apps/api/src/worker.ts", "async fetch(request: Request, env: Env, ctx: Ctx) {", 1, "On Cloudflare, settings are a parameter of each call, not a global. Beacon passes `env` down when it builds the app."),
      K("wrangler.toml", "nodejs_compat_populate_process_env", 1, "Kyrier chose the other way: copy `env` into `process.env`, so the Node code works unchanged."),
      none("ajo", "Ajo passes `env` the same way as Beacon; see World 12."),
    ],
    "2.9": [
      A("src/server.ts", "const cfg = loadConfig();", 1, "Read once at start, then frozen. Changing an env var later changes nothing until a restart (2.23)."),
      K("src/config/env.ts", "export const ENV = Object.freeze({", 1, "Kyrier: one frozen object made at start."),
      B("apps/api/src/worker.ts", "function boot(env: Env) {", 3, "Beacon on Cloudflare builds once per isolate from the first call's `env`."),
    ],
    "2.10": [
      say("beacon", "For Beacon on Cloudflare, the order is: a secret (`wrangler secret put`) or a var in `wrangler.jsonc`; the dashboard shows both. On Node: what the shell exports wins over `.env` with `--env-file`. Measured: a var and a secret can't share a name on Cloudflare."),
      none("ajo", "Ajo follows the same rules; nothing different to show."),
      none("kyrier", "Kyrier: `[vars]` in wrangler.toml, secrets from Cloudflare; see 2.19."),
    ],
    "2.11": [
      B("apps/api/package.json", "--env-file-if-exists=.env", 1, "Node loads `.env` before any of Beacon's modules run, so a module reading `process.env` at import time sees the values (World 5, 5.13)."),
      none("ajo", "Same in Ajo's start command."),
      none("kyrier", "Kyrier tests set env per case before importing; see its test setup."),
    ],
    "2.12": [
      K("src/config/env.ts", "function integer(key: string, fallback: number, min: number): number {", 8, "Every env value is a string: `\"3000\"`, `\"true\"`. Kyrier turns numbers into numbers once, and refuses `80a`."),
      A("src/config.ts", "export function loadConfig(", 3, "Ajo's schema converts strings to numbers and booleans as it validates."),
      B("apps/api/src/server.ts", "port: Number(env.PORT ?? 8787)", 1, "Beacon: `PORT` arrives as text, made a number here."),
    ],
    "2.13": [
      K("src/config/env.ts", "function integer(key: string, fallback: number, min: number): number {", 8, "Kyrier: `Number.isInteger` and a minimum. `Number(\"\")` is 0 and `Number(\"5 \")` is 5, so the rule is checked after converting."),
      none("beacon", "Beacon has only `PORT` as a number; expect a `integer()` helper like Kyrier's if more numeric settings arrive."),
      none("ajo", "Ajo converts in its Zod schema (`z.coerce.number()`)."),
    ],
    "2.14": [B("apps/api/package.json", "--env-file-if-exists=.env", 1, "Beacon uses Node's own `--env-file` (no dotenv package). Quotes and `#` comments follow Node's rules, which the book describes."), none("ajo", "Ajo: see its package scripts."), none("kyrier", "Kyrier uses Wrangler's `.dev.vars` locally; see 2.4.")],
    "2.15": [
      A("src/jobs.ts", 'tz: "Africa/Lagos"', 1, "Ajo's scheduled jobs run on Lagos time, said explicitly, so the server's own time zone (often UTC) can't move them."),
      say("beacon", "Beacon stores every time as an instant (`timestamptz`) and shows it in each viewer's own zone; the server's zone never matters. Cloudflare Workers always run in UTC."),
      none("kyrier", "Kyrier stores instants too; no zone-specific code."),
    ],
    "2.16": [
      B("apps/api/wrangler.jsonc", '"vars":', 1, "Only non-secret values are written in the file (`APP_URL`, `MAIL_FROM`). `SECRET`, `PROBE_TOKEN` and `RESEND_API_KEY` are Cloudflare secrets, never in git."),
      K("wrangler.toml", "# Secrets are NOT read from .env.", 1, "Kyrier, the same rule."),
      say("ajo", "Ajo's secrets live in Cloudflare and in a local `.env.live` that git ignores. That file is never printed or committed."),
    ],
    "2.17": [
      K("src/config/env.ts", "They never echo a value.", 1, "Kyrier's error messages name the variable and the rule, never the value: an error log can't leak a password."),
      A("src/config.ts", "const lines = parsed.error.issues.map((i) => `${i.path.join(\".\")} ${i.message}`);", 1, "Ajo: the same, the key's name and the rule only."),
      B("apps/api/src/server.ts", "if (!v) throw new Error(`${k} is required`);", 1, "Beacon: the name only."),
    ],
    "2.18": [
      say("beacon", "Beacon has one live environment on Cloudflare and a local one (`localConnectionString` for the database). A staging environment is still to come; expect it as a `\"env\": { \"staging\": … }` block in `wrangler.jsonc`."),
      K("wrangler.toml", "[vars]", 2, "Kyrier's production vars; its other environments are separate `[env.*]` blocks."),
      none("ajo", "Ajo: the same layout as Beacon."),
    ],
    "2.19": [
      K("wrangler.toml", "[vars]", 2, "`[vars]` are plain text: anyone who can read the config or the dashboard sees them. Only non-secrets go here."),
      B("apps/api/wrangler.jsonc", '"vars":', 1, "Beacon's vars: the app's address and the email sender, nothing secret."),
      none("ajo", "Same in Ajo."),
    ],
    "2.20": [
      A("src/config.ts", "export function loadConfig(", 8, "Missing or wrong: Ajo refuses to start and names every problem."),
      K("src/config/env.ts", "function required(key: string): string {", 4, "Kyrier: the same."),
      B("apps/api/src/server.ts", "const need = (k: string) => {", 5, "Beacon on Node: the same, one key at a time."),
    ],
    "2.21": [
      B("apps/api/src/worker.ts", "function boot(env: Env) {", 3, "Cloudflare has no start step where a missing secret could stop the boot. Beacon builds on the first request; a missing secret shows up as a failing request, so check after every deploy (the CI smoke test does)."),
      none("ajo", "Ajo has the same limit on Cloudflare."),
      none("kyrier", "Kyrier's `populate_process_env` has the same limit."),
    ],
    "2.22": [none("beacon", "Not yet: Beacon doesn't log its config's shape at start. Expect a line like `config: DATABASE_URL set, RESEND_API_KEY set, APP_URL=https://…` (names and set or missing, never values) in `server.ts`."), none("ajo", "Not yet in Ajo either; same place: its `server.ts`."), none("kyrier", "Not yet in Kyrier.")],
    "2.23": [
      say("beacon", "After rotating a secret on Cloudflare (`wrangler secret put`), new isolates get it at once; old ones keep the old value until they're replaced. Rotating `SECRET` would also make every sealed value (webhook addresses, API-check steps) unreadable, so it needs a re-seal step first: expect it in `docs/RUNBOOK.md`."),
      none("ajo", "Ajo: restart the process after changing `.env`; on Cloudflare, the same as Beacon."),
      none("kyrier", "Kyrier: the same as Beacon."),
    ],
  },
};
