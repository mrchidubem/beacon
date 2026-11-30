// Beacon's API. Every organisation's data is reached through membership: a route first proves the caller
// belongs to the organisation in its address, with a role allowed to do the thing, then scopes every query by it.
import { hash as argonHash, verify as argonVerify } from "@node-rs/argon2";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import { type AlertEdges, chatText, type Email, emailFor, payload, PermanentFailure, sendTest, signWebhook } from "./alerts.js";
import { runApiCheck, runCheck } from "./check.js";
import { claimDue, heartbeat, recordResult } from "./engine.js";
import { onCallAt, upcoming } from "./escalation.js";
import { checkIn, recordInboundAlert } from "./watchers.js";
import { AppError, type Db, problem, randomToken, sameText, type Sealer, sha256Hex, statusOf, tx } from "./kernel.js";
import { type Guard, guardedRequest, type Requester, UnsafeTarget } from "./net.js";
import { appendSeal, asEntry, readSeal } from "./seal.js";
import { isBuiltinVar, isSafeRegex, type Step, usedVars } from "./steps.js";
import { computeSreBurn, discoverOpenApiMonitors, normalizeInboundAlert, parseCurl, renderIcsSchedule, renderStatusAtom, renderStatusRss, tcpMeta, tcpProbeUrl } from "./suite.js";
import { ASKS_PER_HOUR, DAILY_CAP, messages, pageOf, queueForSubscribers, readUnsubscribe, usedToday } from "./subscribers.js";

export type Deps = {
  db: Db;
  sealer: Sealer;
  guard?: Guard;
  secureCookies?: boolean;
  probeToken?: string;
  request?: Requester;
  /** Sends an email; without one, email can't be sent and says so. */
  sendEmail?: (m: Email) => Promise<void>;
  /** Where Beacon's pages are, for links in messages. */
  appUrl?: string;
  /** Telegram's API, replaceable in tests. */
  telegramApi?: string;
  /** Which version of Beacon is running (Cloudflare's version id), shown on /health. */
  version?: string;
  /** Reads one file of the World Book (apps/web/public/book-data), or null when this Beacon wasn't built with it. */
  bookFile?: (name: string) => Promise<string | null>;
  /** Organisation slug opened by one-click Demo mode (defaults to kola-foods). */
  demoSlug?: string;
};
/** Cloudflare location hints: a region, not a city. LOCAL is the core server itself, for a single-machine setup. */
export const REGIONS = ["AFR", "WEUR", "EEUR", "ENAM", "WNAM", "SAM", "APAC", "OC", "ME", "LOCAL"] as const;
type Role = "owner" | "admin" | "responder" | "viewer";
const RANK: Record<Role, number> = { viewer: 0, responder: 1, admin: 2, owner: 3 };
type Caller = { userId: string | null; apiKey: { orgId: string; scopes: string[] } | null; viaCookie: boolean };
type Env = { Variables: { caller: Caller; requestId: string } };

const COOKIE = "beacon_session";
// argon2id, OWASP's settings, written out so the native package (Node) and the JS one (Workers) hash identically
const ARGON = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };
const SESSION_DAYS = 14;

const Signup = z.object({ name: z.string().trim().min(1).max(80), email: z.string().trim().toLowerCase().email().max(200), password: z.string().min(10).max(200), org: z.string().trim().min(1).max(80) });
const Signin = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1).max(200) });
const MonitorIn = z.object({
  name: z.string().trim().min(1).max(120),
  url: z.string().url().max(2000).refine((u) => /^https?:\/\//.test(u), "Use an http or https address"),
  method: z.enum(["GET", "HEAD", "POST"]).default("GET"),
  expected_status: z.number().int().min(100).max(599).default(200),
  body_contains: z.string().max(500).nullable().default(null),
  max_latency_ms: z.number().int().min(1).max(30_000).nullable().default(null),
  interval_seconds: z.number().int().min(30).max(86_400).default(60),
  timeout_ms: z.number().int().min(1000).max(30_000).default(10_000),
  component: z.string().trim().max(80).nullable().default(null),
  regions: z.array(z.enum(REGIONS)).min(1).max(10).default(["AFR"]).transform((r) => [...new Set(r)]),
  policy_id: z.string().uuid().nullable().default(null),
});
const personal = z.boolean().default(false);
const ChannelIn = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("email"), target: z.string().trim().toLowerCase().email(), personal }),
  z.object({ kind: z.literal("webhook"), target: z.string().url().refine((u) => u.startsWith("https://") || u.startsWith("http://"), "Use an http or https address"), personal }),
  z.object({ kind: z.literal("slack"), target: z.string().trim().refine((u) => /^https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/_-]+$/.test(u), "Use the incoming-webhook address Slack gave you: https://hooks.slack.com/services/…"), personal }),
  z.object({ kind: z.literal("discord"), target: z.string().trim().refine((u) => /^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+$/.test(u), "Use the webhook address Discord gave you: https://discord.com/api/webhooks/…"), personal }),
  z.object({ kind: z.literal("telegram"), target: z.string().trim().regex(/^(-?\d{1,20}|@[A-Za-z][A-Za-z0-9_]{4,31})$/, "A chat id (digits) or a channel's @name"), token: z.string().trim().regex(/^\d{5,12}:[A-Za-z0-9_-]{30,50}$/, "The token BotFather gave your bot"), personal }),
]);
/** What is shown for a channel whose address is itself a secret: enough to recognise it, not enough to use it. */
const masked = (url: string) => {
  const u = new URL(url);
  return `${u.host}${u.pathname.split("/").slice(0, 3).join("/")}/…${url.slice(-4)}`;
};
const uuidStr = z.string().uuid();
const TargetIn = z.discriminatedUnion("type", [
  z.object({ type: z.literal("oncall"), schedule_id: uuidStr }),
  z.object({ type: z.literal("user"), user_id: uuidStr }),
  z.object({ type: z.literal("channel"), channel_id: uuidStr }),
]);
const PolicyIn = z.object({
  name: z.string().trim().min(1).max(80),
  steps: z.array(z.object({ after_minutes: z.number().int().min(0).max(1440), targets: z.array(TargetIn).min(1).max(10) })).min(1).max(10)
    .refine((s) => s.every((x, i) => i === 0 || x.after_minutes > s[i - 1]!.after_minutes), "Each step must come later than the one before"),
});
const ScheduleIn = z.object({
  name: z.string().trim().min(1).max(80),
  starts_at: z.string().datetime({ offset: true }),
  shift_hours: z.number().int().min(1).max(720),
  participants: z.array(uuidStr).min(1).max(50),
});
const OverrideIn = z.object({ user_id: uuidStr, starts_at: z.string().datetime({ offset: true }), ends_at: z.string().datetime({ offset: true }), reason: z.string().trim().max(200).optional() })
  .refine((o) => new Date(o.ends_at) > new Date(o.starts_at), { message: "It must end after it starts", path: ["ends_at"] })
  .refine((o) => new Date(o.ends_at).getTime() - new Date(o.starts_at).getTime() <= 31 * 86_400_000, { message: "An override can last at most 31 days", path: ["ends_at"] });
const ChangeIn = z.object({ kind: z.enum(["deploy", "flag", "dns", "certificate", "response", "config", "other"]), description: z.string().trim().min(1).max(300), ref: z.string().trim().max(80).optional(), actor: z.string().trim().max(80).optional(), source: z.string().trim().max(80).optional(), at: z.string().datetime().optional() });

const Password = z.string().min(10, "Use at least 10 characters").max(200);
const when = z.string().datetime({ offset: true });
const MaintenanceIn = z.object({ title: z.string().trim().min(1).max(120), notice: z.string().trim().max(600).optional(), starts_at: when, ends_at: when, monitor_ids: z.array(z.string().uuid()).max(200).default([]) })
  .refine((m) => new Date(m.ends_at) > new Date(m.starts_at), { message: "It must end after it starts", path: ["ends_at"] })
  .refine((m) => new Date(m.ends_at).getTime() - new Date(m.starts_at).getTime() <= 14 * 86_400_000, { message: "A window can last at most 14 days", path: ["ends_at"] })
  .refine((m) => new Date(m.ends_at) > new Date(), { message: "It has already ended", path: ["ends_at"] });
const HeartbeatIn = z.object({ name: z.string().trim().min(1).max(120), every_seconds: z.number().int().min(60).max(604_800), grace_seconds: z.number().int().min(0).max(86_400).default(300), component: z.string().trim().max(80).nullable().default(null), policy_id: z.string().uuid().nullable().default(null) });
const ExpiryIn = z.object({
  kind: z.enum(["tls", "domain"]),
  host: z.string().trim().toLowerCase().regex(/^(?=.{1,253}$)([a-z0-9-]{1,63}\.)+[a-z]{2,63}$/, "A name like example.com, without https:// or a path"),
  warn_days: z.number().int().min(1).max(180).optional(),
  name: z.string().trim().min(1).max(120).optional(),
  component: z.string().trim().max(80).nullable().default(null),
  policy_id: z.string().uuid().nullable().default(null),
});
// an address that may hold {{values}} from earlier steps; it must still be http(s) with a real host
const stepUrl = z.string().trim().min(1).max(2000).refine((u) => {
  if (/^\{\{[^}]*\}\}$/.test(u)) return true; // the whole address read from an earlier answer
  const authority = /^https?:\/\/([^/?#]*)/i.exec(u)?.[1];
  if (!authority || authority.includes("{") || authority.includes("@")) return false;
  try {
    return !!new URL(u.replace(/\{\{[^}]*\}\}/g, "v")).host;
  } catch {
    return false;
  }
}, "Use an http or https address with a real host name; {{values}} can go in its path or query");
const StepAssertionIn = z.object({
  source: z.enum(["json", "header", "body", "status", "latency"]),
  target: z.string().trim().max(120).optional(),
  op: z.enum(["equals", "not_equals", "contains", "not_contains", "gt", "lt", "exists", "matches"]),
  value: z.string().max(300).optional(),
}).superRefine((a, ctx) => {
  if ((a.source === "json" || a.source === "header") && !a.target?.trim()) {
    ctx.addIssue({ code: "custom", path: ["target"], message: a.source === "json" ? "Enter a JSON path like $.status" : "Enter a header name like content-type" });
  }
  if (a.op === "matches" && !isSafeRegex(a.value ?? "")) {
    ctx.addIssue({ code: "custom", path: ["value"], message: "Enter a valid, bounded regular expression (max 120 chars)" });
  }
});
const StepIn = z.object({
  name: z.string().trim().min(1).max(60),
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"]).default("GET"),
  url: stepUrl,
  headers: z.record(z.string().trim().regex(/^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,64}$/, "Header names are letters, digits and dashes"), z.string().max(2000)).default({})
    .refine((h) => Object.keys(h).length <= 20, "At most 20 headers a step")
    .refine((h) => !Object.keys(h).some((k) => ["host", "content-length", "transfer-encoding", "connection"].includes(k.toLowerCase())), "Beacon sets Host, Content-Length and Connection itself"),
  body: z.string().max(10_000).nullable().default(null),
  expect_status: z.number().int().min(100).max(599).default(200),
  contains: z.string().max(500).nullable().default(null),
  assertions: z.array(StepAssertionIn).max(12, "At most 12 assertions a step").default([]),
  extract: z.record(z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,31}$/, "A value's name is letters, digits and _"), z.string().trim().regex(/^\$(\.[A-Za-z0-9_-]+|\[\d+\])*$/, "A path like $.data.token or $.items[0].id")).default({})
    .refine((x) => Object.keys(x).length <= 10, "At most 10 values a step"),
});
/** Every {{value}} a step uses must be kept by a step before it (or be a built-in like {{$uuid}}). */
const StepsIn = z.array(StepIn).min(1, "Add at least one step").max(10, "At most 10 steps").superRefine((steps, ctx) => {
  const kept = new Set<string>();
  steps.forEach((s, i) => {
    const used = [s.url, s.body ?? "", ...Object.values(s.headers)].flatMap(usedVars);
    for (const v of used) {
      if (!kept.has(v) && !isBuiltinVar(v)) {
        ctx.addIssue({ code: "custom", path: [i, "url"], message: `Step ${i + 1} uses {{${v}}}, but no step before it keeps a value called ${v}` });
      }
    }
    for (const k of Object.keys(s.extract)) kept.add(k);
  });
  const firstCustom = usedVars(steps[0]?.url ?? "").filter((v) => !isBuiltinVar(v));
  if (firstCustom.length) ctx.addIssue({ code: "custom", path: [0, "url"], message: "The first step's address can't use an extracted value: nothing has run before it" });
});
const ApiCheckIn = z.object({
  name: z.string().trim().min(1).max(120),
  steps: StepsIn,
  interval_seconds: z.number().int().min(30).max(86_400).default(300),
  timeout_ms: z.number().int().min(1000).max(30_000).default(15_000),
  max_latency_ms: z.number().int().min(1).max(30_000).nullable().default(null),
  component: z.string().trim().max(80).nullable().default(null),
  regions: z.array(z.enum(REGIONS)).min(1).max(10).default(["AFR"]).transform((r) => [...new Set(r)]),
  policy_id: z.string().uuid().nullable().default(null),
});
const DEMO_EMAIL = "demo@beacon.kyrier.com";
const DEMO_SLUG = "kola-foods";
const DNS_DOH_PREFIX = "https://cloudflare-dns.com/dns-query?";
const DNS_TYPES = ["A", "AAAA", "CNAME", "MX", "TXT", "NS"] as const;
const DnsCheckIn = z.object({
  host: z.string().trim().toLowerCase().regex(/^(?=.{1,253}$)([a-z0-9_-]{1,63}\.)+[a-z]{2,63}$/, "Enter a host or domain like api.example.com"),
  record_type: z.enum(DNS_TYPES).default("A"),
  expected: z.string().trim().max(250).nullable().default(null),
  name: z.string().trim().min(1).max(120).optional(),
  interval_seconds: z.number().int().min(30).max(86_400).default(300),
  timeout_ms: z.number().int().min(1000).max(30_000).default(10_000),
  component: z.string().trim().max(80).nullable().default(null),
  regions: z.array(z.enum(REGIONS)).min(1).max(10).default(["AFR", "WEUR"]).transform((r) => [...new Set(r)]),
  policy_id: z.string().uuid().nullable().default(null),
});
const dnsDohUrl = (host: string, recordType: string) => `${DNS_DOH_PREFIX}name=${encodeURIComponent(host)}&type=${encodeURIComponent(recordType)}`;
const dnsMeta = (url: unknown) => {
  if (typeof url !== "string" || !url.startsWith(DNS_DOH_PREFIX)) return null;
  try {
    const q = new URL(url).searchParams;
    const host = q.get("name");
    const record_type = q.get("type") ?? "A";
    return host ? { host, record_type } : null;
  } catch {
    return null;
  }
};
const TcpCheckIn = z.object({
  host: z.string().trim().toLowerCase().regex(/^(?=.{1,253}$)([a-z0-9_-]{1,63}\.)+[a-z0-9]{2,63}$|^\d{1,3}(\.\d{1,3}){3}$/, "Enter a host or public IP like db.example.com"),
  port: z.number().int().min(1).max(65535).refine((p) => p !== 25, "Port 25 (outbound SMTP) is not permitted"),
  tls: z.boolean().default(false),
  send: z.string().max(200).nullable().default(null),
  expect_banner: z.string().trim().max(200).nullable().default(null),
  name: z.string().trim().min(1).max(120).optional(),
  interval_seconds: z.number().int().min(30).max(86_400).default(60),
  timeout_ms: z.number().int().min(1000).max(30_000).default(5000),
  max_latency_ms: z.number().int().min(1).max(30_000).nullable().default(null),
  component: z.string().trim().max(80).nullable().default(null),
  regions: z.array(z.enum(REGIONS)).min(1).max(10).default(["AFR", "WEUR"]).transform((r) => [...new Set(r)]),
  policy_id: z.string().uuid().nullable().default(null),
});
const INBOUND_PROVIDERS = ["sentry", "grafana", "github", "generic"] as const;
const InboundIn = z.object({
  name: z.string().trim().min(1).max(120),
  provider: z.enum(INBOUND_PROVIDERS).default("generic"),
  component: z.string().trim().max(80).nullable().default(null),
  policy_id: z.string().uuid().nullable().default(null),
});
const inboundMeta = (url: unknown) => {
  if (typeof url !== "string" || !url.includes("/hb/in/")) return null;
  try {
    const q = new URL(url, "https://beacon.local").searchParams;
    const raw = q.get("src") ?? "generic";
    const provider = (INBOUND_PROVIDERS as readonly string[]).includes(raw) ? raw : "generic";
    return { provider };
  } catch {
    return { provider: "generic" };
  }
};
/** A monitor as the API shows it: the sealed steps never leave, and secret inbound tokens only show to admins. */
const shown = (m: Record<string, unknown>, isAdmin = true) => {
  const { steps_sealed: _s, ...rest } = m;
  const dns = dnsMeta(rest.url);
  if (dns) return { ...rest, display_kind: "dns", dns };
  const tcp = tcpMeta(rest.url);
  if (tcp) return { ...rest, display_kind: "tcp", tcp };
  const inbound = inboundMeta(rest.url);
  if (inbound) {
    return {
      ...rest,
      display_kind: "inbound",
      inbound,
      url: isAdmin ? rest.url : String(rest.url).replace(/\/hb\/in\/[^?]+/, "/hb/in/••••••••"),
      heartbeat_token: isAdmin ? rest.heartbeat_token : undefined,
    };
  }
  if (rest.kind === "heartbeat" && !isAdmin) {
    return { ...rest, url: String(rest.url).replace(/\/hb\/[^?]+/, "/hb/••••••••"), heartbeat_token: undefined };
  }
  return rest;
};
const PostmortemIn = z.object({
  summary: z.string().trim().max(4000).default(""),
  cause: z.string().trim().max(4000).default(""),
  went_well: z.string().trim().max(4000).default(""),
  actions: z.array(z.object({ text: z.string().trim().min(1).max(300), owner: z.string().trim().max(80).default(""), due: z.string().trim().max(20).default(""), done: z.boolean().default(false) })).max(30).default([]),
});
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** "an admin", "a responder", "a viewer" */
const a = (role: string) => (role === "admin" ? "an admin" : `a ${role}`);
const slugify =(s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 36) || "org";

export function createApp(d: Deps) {
  const { db } = d;
  const app = new Hono<Env>();
  // the hash of a random password that was thrown away; checked when the email has no account
  const dummyHash = "$argon2id$v=19$m=19456,t=2,p=1$qRDghvr5ABbl4R68uNVhEQ$E8C/7P7nK3rTrRNvTo/8FxxYBFfTN1D1ErKcWCO4x0E";
  // how a test message reaches a channel: the same edges the alert sender uses
  const openSteps = (m: Record<string, any>): Step[] => (m.steps_sealed ? JSON.parse(d.sealer.unseal(m.steps_sealed)) : []);
  const edges = (): AlertEdges => ({
    sendEmail: d.sendEmail ?? (async () => { throw new PermanentFailure("not sent: email isn't set up on this Beacon yet"); }),
    sealer: d.sealer,
    guard: d.guard,
    request: d.request,
    appUrl: d.appUrl,
    telegramApi: d.telegramApi,
  });
  const appUrl = (c: Context<Env>) => d.appUrl ?? new URL(c.req.url).origin;
  /** Sends an email to a person (a reset link, an invitation). A failure is logged, never shown to the caller. */
  const mail = (m: Email) => edges().sendEmail(m).catch((e) => console.error("email not sent:", m.subject, (e as Error).message));
  /** On Workers the email goes after the answer, so the answer's timing can't tell whether an account exists. */
  const later = (c: Context<Env>, p: Promise<unknown>) => {
    try {
      c.executionCtx.waitUntil(p);
      return undefined;
    } catch {
      return p; // Node and tests: no execution context, so wait for it
    }
  };

  // an address with no route answers in the same shape as every other error (World 13, check 13.21)
  app.notFound((c) => c.json({ ...problem("NOT_FOUND"), requestId: c.get("requestId") }, 404));
  app.onError((e, c) => {
    const requestId = c.get("requestId");
    if (e instanceof AppError) return c.json({ ...problem(e.code, e.message), requestId }, statusOf(e.code));
    if (e instanceof z.ZodError) return c.json({ ...problem("VALIDATION"), errors: e.issues.map((i) => ({ path: i.path.join("."), message: i.message })), requestId }, 422);
    console.error(JSON.stringify({ requestId, method: c.req.method, path: c.req.path, error: String((e as Error)?.stack ?? e).slice(0, 2000) }));
    return c.json({ ...problem("INTERNAL"), requestId }, 500);
  });

  // who is calling: a session cookie or an API key
  // every request gets a reference number (kept if a caller sent a sensible one), returned in x-request-id and in
  // every error, so a person can quote it; slow or failed requests leave one log line with it (World 13, 13.23 and 13.24)
  app.use("*", async (c, next) => {
    const sent = c.req.header("x-request-id");
    const id = sent && /^[\w-]{8,64}$/.test(sent) ? sent : crypto.randomUUID();
    c.set("requestId", id);
    const started = Date.now();
    await next();
    c.header("x-request-id", id);
    const ms = Date.now() - started;
    if (c.res.status >= 500 || ms > 1500) console.log(JSON.stringify({ requestId: id, method: c.req.method, path: c.req.path, status: c.res.status, ms }));
  });
  // a body over 256 KB is refused before it's read (World 13, 13.17; World 19, 19.8)
  app.use("*", bodyLimit({ maxSize: 256 * 1024, onError: (c) => c.json(problem("TOO_LARGE"), 413) }));
  app.use("*", async (c, next) => {
    const caller: Caller = { userId: null, apiKey: null, viaCookie: false };
    const bearer = c.req.header("authorization")?.match(/^Bearer (bk_live_[A-Za-z0-9_-]{20,})$/)?.[1];
    if (bearer) {
      const k = (await db.query("update api_keys set last_used_at=now() where key_hash=$1 and revoked_at is null returning org_id, scopes", [sha256Hex(bearer)])).rows[0];
      if (!k) throw new AppError("UNAUTHENTICATED");
      caller.apiKey = { orgId: k.org_id, scopes: k.scopes };
    } else {
      const token = getCookie(c, COOKIE);
      if (token) {
        const s = (await db.query("select user_id from sessions where token_hash=$1 and expires_at > now()", [sha256Hex(token)])).rows[0];
        if (s) {
          caller.userId = s.user_id;
          caller.viaCookie = true;
        }
      }
    }
    // a cookie can't be used by another site's form: changes need a header only our own pages send
    if (caller.viaCookie && !["GET", "HEAD", "OPTIONS"].includes(c.req.method) && c.req.header("x-beacon") !== "1") throw new AppError("CSRF");
    c.set("caller", caller);
    await next();
  });

  const user = (c: Context<Env>) => {
    const id = c.get("caller").userId;
    if (!id) throw new AppError("UNAUTHENTICATED");
    return id;
  };

  /** The organisation in the address, if the caller belongs to it with at least this role. Strangers get 404. */
  async function access(c: Context<Env>, min: Role, scope?: string) {
    const slug = c.req.param("org");
    const caller = c.get("caller");
    const org = (await db.query("select id, name, slug from orgs where slug=$1", [slug])).rows[0];
    if (caller.apiKey) {
      if (!org || org.id !== caller.apiKey.orgId) throw new AppError("NOT_FOUND");
      if (!scope || !caller.apiKey.scopes.includes(scope)) throw new AppError("FORBIDDEN");
      return { org, role: "admin" as Role };
    }
    const uid = user(c);
    const m = org && (await db.query("select role from org_members where org_id=$1 and user_id=$2", [org.id, uid])).rows[0];
    if (!m) throw new AppError("NOT_FOUND");
    if (RANK[m.role as Role] < RANK[min]) throw new AppError("FORBIDDEN");
    return { org, role: m.role as Role };
  }

  async function startSession(c: Context<Env>, userId: string) {
    const token = randomToken();
    await db.query("insert into sessions (token_hash, user_id, expires_at) values ($1,$2, now() + make_interval(days => $3))", [sha256Hex(token), userId, SESSION_DAYS]);
    setCookie(c, COOKIE, token, { httpOnly: true, sameSite: "Lax", secure: d.secureCookies ?? true, path: "/", maxAge: SESSION_DAYS * 86_400 });
  }

  /* ---------- accounts ---------- */

  const pingHits = new Map<string, { count: number; resetAt: number }>();

  app.get("/health", (c) => c.json({ ok: true, version: d.version ?? "local" }));

  /** Public & workspace instant HTTP + TLS + timing benchmark, protected by SSRF guard and per-IP rate limit. */
  app.post("/v1/public/ping", async (c) => {
    const ip = c.req.header("cf-connecting-ip") ?? "local";
    const nowMs = Date.now();
    if (pingHits.size > 500) {
      for (const [k, v] of pingHits) if (v.resetAt <= nowMs) pingHits.delete(k);
    }
    const slot = pingHits.get(ip);
    if (slot && slot.resetAt > nowMs) {
      if (slot.count >= 25) throw new AppError("RATE_LIMITED", "Too many instant checks from this address — wait a minute and try again.");
      slot.count++;
    } else {
      pingHits.set(ip, { count: 1, resetAt: nowMs + 60_000 });
    }

    const raw = z.object({
      url: z.string().trim().min(1).max(2000),
      method: z.enum(["GET", "HEAD"]).default("GET"),
    }).parse(await c.req.json());

    const normalized = /^https?:\/\//i.test(raw.url) ? raw.url : `https://${raw.url}`;
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(normalized);
    } catch {
      throw new AppError("VALIDATION", "Enter a valid domain or https:// URL");
    }
    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
      throw new AppError("VALIDATION", "Only http and https addresses can be checked");
    }

    const started = Date.now();
    try {
      const out = await (d.request ?? guardedRequest)(parsedUrl.toString(), {
        method: raw.method,
        timeoutMs: 10_000,
        guard: d.guard,
        maxBytes: 16_384,
      });
      const safeHeaderNames = ["content-type", "server", "cache-control", "strict-transport-security", "cf-ray", "x-vercel-id", "location"];
      const headers: Record<string, string> = {};
      for (const [k, v] of Object.entries(out.headers ?? {})) {
        const lk = k.toLowerCase();
        if (safeHeaderNames.includes(lk) && v != null) {
          headers[lk] = Array.isArray(v) ? v.join(", ") : String(v);
        }
      }
      const ok = out.status >= 200 && out.status < 400;
      return c.json({
        result: {
          ok,
          url: parsedUrl.toString(),
          final_url: out.url,
          status: out.status,
          latency_ms: out.ms ?? Date.now() - started,
          timings: out.timings,
          tls: out.url.startsWith("https:"),
          headers,
          body_preview: out.body.slice(0, 220),
          checked_at: new Date().toISOString(),
          error: ok ? null : `Answered HTTP ${out.status}`,
        },
      });
    } catch (e) {
      const unsafe = e instanceof UnsafeTarget || (e as { cause?: unknown }).cause instanceof UnsafeTarget;
      const msg = unsafe ? "Refused: private, loopback, or internal network address" : String((e as Error).message);
      return c.json({
        result: {
          ok: false,
          url: parsedUrl.toString(),
          final_url: parsedUrl.toString(),
          status: null,
          latency_ms: Date.now() - started,
          timings: null,
          tls: parsedUrl.protocol === "https:",
          headers: {},
          body_preview: "",
          checked_at: new Date().toISOString(),
          error: msg,
        },
      });
    }
  });

  /** An error in someone's browser, so it shows in Beacon's log too (World 10, 10.22). Nothing is stored. */
  app.post("/v1/client-errors", async (c) => {
    const b = z.object({ message: z.string().max(500), stack: z.string().max(2000).optional(), page: z.string().max(300).optional() }).parse(await c.req.json());
    console.error(JSON.stringify({ browserError: b.message, page: b.page, stack: b.stack, requestId: c.get("requestId") }));
    return c.json({ ok: true });
  });

  app.post("/v1/signup", async (c) => {
    const b = Signup.parse(await c.req.json());
    const passwordHash = await argonHash(b.password, ARGON);
    const out = await tx(db, async (q) => {
      const u = (await q.query("insert into users (email, name, password_hash) values ($1,$2,$3) on conflict (email) do nothing returning id", [b.email, b.name, passwordHash])).rows[0];
      if (!u) throw new AppError("EMAIL_TAKEN");
      let slug = slugify(b.org);
      if ((await q.query("select 1 from orgs where slug=$1", [slug])).rowCount) slug = `${slug.slice(0, 30)}-${randomToken(3).toLowerCase().replace(/[^a-z0-9]/g, "x")}`;
      const o = (await q.query("insert into orgs (name, slug) values ($1,$2) returning id, slug", [b.org, slug])).rows[0];
      await q.query("insert into org_members (org_id, user_id, role) values ($1,$2,'owner')", [o.id, u.id]);
      await q.query("insert into status_pages (org_id, slug, title) values ($1,$2,$3)", [o.id, o.slug, b.org]);
      await appendSeal(q, o.id, "page.created", { title: b.org });
      return { userId: u.id as string, org: o.slug as string };
    });
    await startSession(c, out.userId);
    return c.json({ org: out.org }, 201);
  });

  app.post("/v1/signin", async (c) => {
    const b = Signin.parse(await c.req.json());
    // wrong passwords are counted per email and per internet address: past the limit, even the right password waits,
    // so a password can't be guessed at speed (World 13, check 13.19)
    const emailHash = sha256Hex(b.email);
    const ip = c.req.header("cf-connecting-ip") ?? null;
    const tries = (await db.query(
      `select (count(*) filter (where email_hash=$1))::int by_email, (count(*) filter (where ip is not null and ip=$2))::int by_ip
       from sign_in_failures where at > now() - interval '15 minutes' and (email_hash=$1 or ip=$2)`, [emailHash, ip])).rows[0];
    if (tries.by_email >= 10 || tries.by_ip >= 30) throw new AppError("RATE_LIMITED", "Too many wrong passwords. Wait 15 minutes, or reset your password.");
    const u = (await db.query("select id, password_hash from users where email=$1", [b.email])).rows[0];
    // the same work whether or not the email exists, so timing doesn't reveal accounts
    const ok = await argonVerify(u?.password_hash ?? dummyHash, b.password).catch(() => false);
    if (!u || !ok) {
      await db.query("insert into sign_in_failures (email_hash, ip) values ($1, $2)", [emailHash, ip]);
      throw new AppError("BAD_CREDENTIALS");
    }
    await db.query("delete from sign_in_failures where email_hash=$1", [emailHash]);
    await startSession(c, u.id);
    return c.json({ ok: true });
  });

  app.post("/v1/signout", async (c) => {
    const token = getCookie(c, COOKIE);
    if (token) await db.query("delete from sessions where token_hash=$1", [sha256Hex(token)]);
    deleteCookie(c, COOKIE, { path: "/" });
    return c.json({ ok: true });
  });

  /** One-click read-only live demo session: joins Kola Foods as a viewer (creating showcase data if missing locally). */
  app.post("/v1/demo", async (c) => {
    const targetSlug = d.demoSlug ?? DEMO_SLUG;
    const out = await tx(db, async (q) => {
      const demoUser = (await q.query(
        "insert into users (email, name, password_hash) values ($1, 'Demo Visitor', $2) on conflict (email) do update set email=excluded.email returning id",
        [DEMO_EMAIL, dummyHash],
      )).rows[0];
      let org = (await q.query("select id, slug from orgs where slug=$1", [targetSlug])).rows[0];
      if (!org) {
        const owner = (await q.query(
          "insert into users (email, name, password_hash) values ('ada@kolafoods.example', 'Adaeze Nwosu', $1) on conflict (email) do update set email=excluded.email returning id",
          [dummyHash],
        )).rows[0];
        const responder = (await q.query(
          "insert into users (email, name, password_hash) values ('tunde@kolafoods.example', 'Tunde Bakare', $1) on conflict (email) do update set email=excluded.email returning id",
          [dummyHash],
        )).rows[0];
        org = (await q.query("insert into orgs (name, slug, sla_target) values ('Kola Foods', $1, 99.95) returning id, slug", [targetSlug])).rows[0];
        await q.query("insert into org_members (org_id, user_id, role) values ($1,$2,'owner'), ($1,$3,'responder') on conflict do nothing", [org.id, owner.id, responder.id]);
        await q.query("insert into status_pages (org_id, slug, title) values ($1,$2,'Kola Foods') on conflict do nothing", [org.id, targetSlug]);
        await appendSeal(q, org.id, "page.created", { title: "Kola Foods" }, new Date(Date.now() - 14 * 86_400_000));

        const sch = (await q.query(
          "insert into schedules (org_id, name, starts_at, shift_hours, participants) values ($1,'Primary Platform Rota', now() - interval '3 days', 24, $2) returning id",
          [org.id, [owner.id, responder.id]],
        )).rows[0];
        const pol = (await q.query(
          "insert into escalation_policies (org_id, name, steps) values ($1,'Checkout Critical', $2) returning id",
          [org.id, JSON.stringify([{ after_minutes: 0, targets: [{ type: "oncall", schedule_id: sch.id }] }, { after_minutes: 5, targets: [{ type: "user", user_id: owner.id }] }])],
        )).rows[0];

        const mWeb = (await q.query(
          `insert into monitors (org_id, name, url, method, expected_status, interval_seconds, component, regions, state, pass_streak, policy_id)
           values ($1,'Storefront','https://example.com/','GET',200,60,'Storefront','{AFR,WEUR,ENAM}','up',12,$2) returning id`,
          [org.id, pol.id],
        )).rows[0];
        const mApi = (await q.query(
          `insert into monitors (org_id, name, url, method, expected_status, interval_seconds, component, regions, state, pass_streak, policy_id)
           values ($1,'Checkout API','https://example.com/','GET',200,60,'Checkout','{AFR,WEUR,ENAM}','up',8,$2) returning id`,
          [org.id, pol.id],
        )).rows[0];
        const journeySteps: Step[] = [
          { name: "Fetch catalogue", method: "GET", url: "https://jsonplaceholder.typicode.com/users/1", expect_status: 200, extract: { merchant: "$.id" } },
          { name: "Verify active menu", method: "GET", url: "https://jsonplaceholder.typicode.com/posts?userId={{merchant}}", expect_status: 200, contains: "userId" },
        ];
        const mJourney = (await q.query(
          `insert into monitors (org_id, kind, name, url, steps_sealed, interval_seconds, timeout_ms, component, regions, state, pass_streak, policy_id)
           values ($1,'api','Merchant Order Journey',$2,$3,300,15000,'Orders','{AFR,WEUR}','up',6,$4) returning id`,
          [org.id, journeySteps[0]!.url, d.sealer.seal(JSON.stringify(journeySteps)), pol.id],
        )).rows[0];
        const dnsUrl = dnsDohUrl("example.com", "A");
        const dnsSteps: Step[] = [
          { name: "DNS A · example.com", method: "GET", url: dnsUrl, headers: { Accept: "application/dns-json" }, expect_status: 200, contains: '"Status":0', extract: { dns_answer: "$.Answer[0].data" } },
        ];
        const mDns = (await q.query(
          `insert into monitors (org_id, kind, name, url, steps_sealed, interval_seconds, timeout_ms, component, regions, state, pass_streak)
           values ($1,'api','DNS A · example.com',$2,$3,300,10000,'Storefront','{AFR,WEUR}','up',6) returning id`,
          [org.id, dnsUrl, d.sealer.seal(JSON.stringify(dnsSteps))],
        )).rows[0];
        await q.query(
          `insert into monitors (org_id, name, url, kind, heartbeat_token, interval_seconds, grace_seconds, component, regions, state, last_ping_at, next_due_at)
           values ($1,'Nightly Settlement Job',$2,'heartbeat',$3,86400,900,'Settlements','{}','up', now() - interval '2 hours', now() + interval '22 hours')`,
          [org.id, `${appUrl(c)}/hb/demo_kola_hb_token_01`, `demo_kola_hb_${randomToken(10)}`],
        );
        for (const [id, regs] of [[mWeb.id, ["AFR", "WEUR", "ENAM"]], [mApi.id, ["AFR", "WEUR", "ENAM"]], [mJourney.id, ["AFR", "WEUR"]], [mDns.id, ["AFR", "WEUR"]]] as const) {
          await q.query("insert into monitor_regions (monitor_id, org_id, region) select $1, $2, unnest($3::text[]) on conflict do nothing", [id, org.id, regs]);
        }

        const dep = (await q.query(
          "insert into dependencies (org_id, name, status_url, status, description, checked_at) values ($1,'Paystack','https://status.paystack.com/api/v2/status.json','up','All payment rails operational', now()) returning id",
          [org.id],
        )).rows[0];
        await q.query("insert into monitor_dependencies (monitor_id, dependency_id) values ($1,$2) on conflict do nothing", [mApi.id, dep.id]);
        await q.query(
          "insert into changes (org_id, at, kind, ref, description, actor, source) values ($1, now() - interval '3 hours 18 minutes', 'deploy', 'a8f31c2', 'Adjust card gateway retry budget to 4s', 'Adaeze Nwosu', 'github-actions')",
          [org.id],
        );

        const nowMs = Date.now();
        for (let b = 24; b >= 0; b--) {
          const at = new Date(nowMs - b * 1800_000);
          for (const [reg, colo, baseMs] of [["AFR", "LOS", 118], ["WEUR", "FRA", 84], ["ENAM", "IAD", 142]] as const) {
            const duringOutage = b === 6;
            await q.query(
              "insert into check_results (org_id, monitor_id, region, colo, checked_at, ok, status_code, latency_ms, error) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
              [org.id, mApi.id, reg, colo, at, !duringOutage, duringOutage ? 502 : 200, duringOutage ? 1840 : baseMs + (b % 5) * 9, duringOutage ? "status was 502, expected 200" : null],
            );
            await q.query(
              "insert into check_results (org_id, monitor_id, region, colo, checked_at, ok, status_code, latency_ms, error) values ($1,$2,$3,$4,$5,true,200,$6,null)",
              [org.id, mWeb.id, reg, colo, at, baseMs - 18 + (b % 4) * 6],
            );
          }
        }

        const openedAt = new Date(nowMs - 3 * 3600_000);
        const ackAt = new Date(openedAt.getTime() + 95_000);
        const updateAt = new Date(openedAt.getTime() + 180_000);
        const resolvedAt = new Date(openedAt.getTime() + 11 * 60_000);
        for (let s = -120; s <= -10; s += 25) {
          await q.query(
            "insert into check_results (org_id, monitor_id, region, colo, checked_at, ok, status_code, latency_ms, error) values ($1,$2,'AFR','LOS',$3,false,502,1790,'status was 502, expected 200'), ($1,$2,'WEUR','FRA',$3,false,502,1620,'status was 502, expected 200')",
            [org.id, mApi.id, new Date(openedAt.getTime() + s * 1000)],
          );
        }
        await q.query(
          "insert into check_results (org_id, monitor_id, region, colo, checked_at, ok, status_code, latency_ms, error) values ($1,$2,'AFR','LOS',$3,true,200,114,null), ($1,$2,'WEUR','FRA',$3,true,200,82,null)",
          [org.id, mApi.id, new Date(resolvedAt.getTime() - 10_000)],
        );
        const cause = { name: "Paystack", status: "degraded", description: "Intermittent bank transfer delays" };
        const changed = [{ kind: "deploy", ref: "a8f31c2", description: "Adjust card gateway retry budget to 4s", actor: "Adaeze Nwosu", at: new Date(openedAt.getTime() - 18 * 60_000).toISOString() }];
        const inc = (await q.query(
          `insert into incidents (org_id, number, monitor_id, title, status, opened_at, acknowledged_at, acknowledged_by, resolved_at, regions, cause, changed, escalation_step)
           values ($1, 1, $2, 'Checkout API answering 502', 'resolved', $3, $4, $5, $6, '{AFR,WEUR}', $7, $8, 1) returning id`,
          [org.id, mApi.id, openedAt, ackAt, owner.id, resolvedAt, JSON.stringify(cause), JSON.stringify(changed)],
        )).rows[0];
        const updateBody = "We're seeing elevated errors on card checkout while upstream gateway retries settle. Orders in queue are safe.";
        await q.query("insert into status_updates (org_id, incident_id, body, posted_by, posted_at) values ($1,$2,$3,$4,$5)", [org.id, inc.id, updateBody, owner.id, updateAt]);
        await appendSeal(q, org.id, "incident.opened", { incident: 1, monitor: "Checkout API", title: "Checkout API answering 502", regions: ["AFR", "WEUR"], error: "status was 502, expected 200", cause: "Paystack" }, openedAt);
        await appendSeal(q, org.id, "incident.escalated", { incident: 1, step: 1, to: ["Adaeze Nwosu"] }, new Date(openedAt.getTime() + 5_000));
        await appendSeal(q, org.id, "incident.acknowledged", { incident: 1, by: "Adaeze Nwosu", via: "slack" }, ackAt);
        await appendSeal(q, org.id, "status.published", { incident: 1, body: updateBody }, updateAt);
        await appendSeal(q, org.id, "incident.resolved", { incident: 1, monitor: "Checkout API", minutes: 11 }, resolvedAt);
        await q.query(
          `insert into postmortems (org_id, incident_id, summary, cause, went_well, actions, author, published_at)
           values ($1,$2,'Checkout API returned 502 for 11 minutes during upstream card settlement latency.','Retry timeout in deploy a8f31c2 compounded brief upstream latency.','Confirmed across 2 regions in 42 seconds; acknowledged in 1m 35s; customers updated within 3 minutes.',$3,$4,$5)`,
          [org.id, inc.id, JSON.stringify([{ text: "Cap retry backoff jitter to 1.5s", owner: "Adaeze Nwosu", due: "Done", done: true }, { text: "Add circuit-breaker fallback queue", owner: "Tunde Bakare", due: "Next sprint", done: false }]), owner.id, new Date(resolvedAt.getTime() + 1800_000)],
        );
        await appendSeal(q, org.id, "postmortem.published", { incident: 1, summary: "Checkout API returned 502 for 11 minutes during upstream card settlement latency.", cause: "Retry timeout in deploy a8f31c2 compounded brief upstream latency.", actions: 2 }, new Date(resolvedAt.getTime() + 1800_000));
      }

      // Ensure showcase org monitors always span all 6 global regions and include API, DNS, TCP/TLS, and Inbound Webhook examples
      const allRegs = ["AFR", "WEUR", "ENAM", "WNAM", "APAC", "SAM"];
      const existingNames = new Set<string>(
        (await q.query("select name from monitors where org_id=$1", [org.id])).rows.map((r: { name: string }) => r.name),
      );
      if (!existingNames.has("Merchant Order Journey")) {
        const jSteps: Step[] = [
          { name: "Fetch catalogue", method: "GET", url: "https://jsonplaceholder.typicode.com/users/1", expect_status: 200, extract: { merchant: "$.id" } },
          { name: "Verify active menu", method: "GET", url: "https://jsonplaceholder.typicode.com/posts?userId={{merchant}}", expect_status: 200, contains: "userId" },
        ];
        await q.query(
          `insert into monitors (org_id, kind, name, url, steps_sealed, interval_seconds, timeout_ms, component, regions, state, pass_streak)
           values ($1,'api','Merchant Order Journey',$2,$3,300,15000,'Orders',$4,'up',6)`,
          [org.id, jSteps[0]!.url, d.sealer.seal(JSON.stringify(jSteps)), allRegs],
        );
      }
      if (!existingNames.has("DNS A · example.com")) {
        const dUrl = dnsDohUrl("example.com", "A");
        const dSteps: Step[] = [
          { name: "DNS A · example.com", method: "GET", url: dUrl, headers: { Accept: "application/dns-json" }, expect_status: 200, contains: '"Status":0', extract: { dns_answer: "$.Answer[0].data" } },
        ];
        await q.query(
          `insert into monitors (org_id, kind, name, url, steps_sealed, interval_seconds, timeout_ms, component, regions, state, pass_streak)
           values ($1,'api','DNS A · example.com',$2,$3,300,10000,'Storefront',$4,'up',6)`,
          [org.id, dUrl, d.sealer.seal(JSON.stringify(dSteps)), allRegs],
        );
      }
      if (!existingNames.has("TLS 443 · cloudflare.com")) {
        const tUrl = tcpProbeUrl({ host: "cloudflare.com", port: 443, tls: true });
        const tSteps: Step[] = [
          { name: "TLS cloudflare.com:443", method: "GET", url: tUrl, expect_status: 200 },
        ];
        await q.query(
          `insert into monitors (org_id, kind, name, url, steps_sealed, interval_seconds, timeout_ms, component, regions, state, pass_streak)
           values ($1,'api','TLS 443 · cloudflare.com',$2,$3,120,10000,'Edge & DNS',$4,'up',6)`,
          [org.id, tUrl, d.sealer.seal(JSON.stringify(tSteps)), allRegs],
        );
      }
      if (!existingNames.has("Sentry Checkout Alerts")) {
        const inbTok = `demo_kola_in_${randomToken(12)}`;
        await q.query(
          `insert into monitors (org_id, name, url, kind, heartbeat_token, interval_seconds, grace_seconds, component, regions, state, last_ping_at, next_due_at)
           values ($1,'Sentry Checkout Alerts',$2,'heartbeat',$3,3600,300,'Checkout','{}','up', now() - interval '45 minutes', null)`,
          [org.id, `${appUrl(c)}/hb/in/${inbTok}?src=sentry`, inbTok],
        );
      }
      const regionalMons = (await q.query("select id from monitors where org_id=$1 and kind in ('http','api')", [org.id])).rows;
      for (const rm of regionalMons) {
        await q.query("update monitors set regions=$2 where id=$1 and cardinality(regions) < 6", [rm.id, allRegs]);
        await q.query(
          "insert into monitor_regions (monitor_id, org_id, region, next_check_at) select $1, $2, unnest($3::text[]), now() on conflict do nothing",
          [rm.id, org.id, allRegs],
        );
      }

      await q.query("insert into org_members (org_id, user_id, role) values ($1, $2, 'viewer') on conflict (org_id, user_id) do nothing", [org.id, demoUser.id]);
      return { userId: demoUser.id as string, org: org.slug as string };
    });
    await startSession(c, out.userId);
    return c.json({ org: out.org, demo: true });
  });

  app.get("/v1/me", async (c) => {
    const uid = user(c);
    const me = (await db.query("select id, email, name, platform_admin from users where id=$1", [uid])).rows[0];
    const orgs = (await db.query("select o.slug, o.name, m.role from org_members m join orgs o on o.id=m.org_id where m.user_id=$1 order by o.name", [uid])).rows;
    return c.json({ ...me, demo: me.email === DEMO_EMAIL, orgs });
  });

  /** The World Book: only for platform admins (to everyone else it doesn't exist), and only where this Beacon was built with it. */
  app.get("/v1/book/:file", async (c) => {
    const admin = (await db.query("select platform_admin from users where id=$1", [user(c)])).rows[0]?.platform_admin;
    const name = c.req.param("file");
    if (!admin || !/^[a-z0-9-]{1,20}\.json$/.test(name)) throw new AppError("NOT_FOUND");
    const text = d.bookFile ? await d.bookFile(name) : null;
    if (!text) throw new AppError("NOT_FOUND", name === "index.json" ? "This Beacon was deployed without the World Book. Build it with apps/api/scripts/book.mjs, then deploy." : "Not found");
    c.header("cache-control", "private, max-age=300");
    return c.body(text, 200, { "content-type": "application/json; charset=utf-8" });
  });

  /* ---------- the World Book's "Look inside": Beacon's own database and queues, read-only ---------- */

  const platformAdmin = async (c: Context<Env>) => {
    const ok = (await db.query("select platform_admin from users where id=$1", [user(c)])).rows[0]?.platform_admin;
    if (!ok) throw new AppError("NOT_FOUND");
  };
  // a column whose name says it holds a secret is never shown, whatever the table
  const SECRET_COLUMN = /(hash|sealed|secret|token|password|salt)/i;

  /** Every table: its columns, its indexes, about how many rows; and each queue by state. A handful of cheap queries. */
  app.get("/v1/book-inside", async (c) => {
    await platformAdmin(c);
    const tables = (await db.query(
      `select t.relname as name, greatest(t.n_live_tup, 0)::int as rows,
         (select json_agg(json_build_object('name', col.column_name, 'type', col.data_type, 'nullable', col.is_nullable = 'YES') order by col.ordinal_position)
            from information_schema.columns col where col.table_schema = 'public' and col.table_name = t.relname) as columns,
         (select coalesce(json_agg(i.indexdef order by i.indexname), '[]') from pg_indexes i where i.schemaname = 'public' and i.tablename = t.relname) as indexes
       from pg_stat_user_tables t where t.schemaname = 'public' order by t.relname`)).rows;
    const queues = (await db.query(
      `select 'deliveries' as queue, status, count(*)::int as n from deliveries group by status
       union all select 'subscriber_mail', status, count(*)::int from subscriber_mail group by status
       union all select 'outbox', case when fanned_out_at is null then 'pending' else 'sent' end, count(*)::int from outbox group by 2`)).rows;
    for (const t of tables) for (const col of t.columns ?? []) col.secret = SECRET_COLUMN.test(col.name);
    return c.json({ tables, queues, at: new Date().toISOString() });
  });

  /** A request to any public address, made by Beacon for the World Book's request tool (Ajo, Kyrier, anything public):
   *  platform admins only, the same refusal of private and internal addresses as every check, 10 seconds, 64 KB. */
  app.post("/v1/book-fetch", async (c) => {
    await platformAdmin(c);
    const b = z.object({
      method: z.enum(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]).default("GET"),
      url: z.string().url().refine((u) => /^https?:\/\//.test(u), "Use an http or https address"),
      headers: z.record(z.string(), z.string().max(2000)).default({}),
      body: z.string().max(20_000).optional(),
    }).parse(await c.req.json());
    const started = Date.now();
    try {
      const r = await (d.request ?? guardedRequest)(b.url, { method: b.method, headers: b.headers, body: b.body, timeoutMs: 10_000, guard: d.guard });
      return c.json({ status: r.status, headers: r.headers, body: r.body, ms: r.ms, url: r.url });
    } catch (e) {
      const refused = e instanceof UnsafeTarget || (e as { cause?: unknown }).cause instanceof UnsafeTarget;
      return c.json({ status: 0, ms: Date.now() - started, headers: {}, body: refused ? "Refused: that's a private or internal address (World 21, 21.19)." : String((e as Error).message) });
    }
  });

  /** Up to 20 newest rows of one table, only from an organisation you belong to; secret columns blanked. */
  app.get("/v1/book-inside/:table", async (c) => {
    await platformAdmin(c);
    const name = c.req.param("table");
    const known = (await db.query(
      "select array_agg(column_name::text order by ordinal_position) cols from information_schema.columns where table_schema='public' and table_name=$1", [name])).rows[0]?.cols as string[] | null;
    if (!known) throw new AppError("NOT_FOUND");
    if (!known.includes("org_id")) return c.json({ rows: [], note: "This table isn't kept per organisation, so its rows aren't shown here: they could belong to anyone. Its columns are above." });
    const slug = c.req.query("org") ?? "";
    const org = (await db.query("select o.id from orgs o join org_members m on m.org_id=o.id where o.slug=$1 and m.user_id=$2", [slug, user(c)])).rows[0];
    if (!org) throw new AppError("NOT_FOUND");
    // the table name was checked against the database's own list above, so it's safe in the SQL
    const order = known.includes("created_at") ? "created_at desc" : known.includes("id") ? "id desc" : "1";
    const rows = (await db.query(`select * from "${name}" where org_id=$1 order by ${order} limit 20`, [org.id])).rows
      .map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, SECRET_COLUMN.test(k) && v != null ? "••• hidden" : v])));
    return c.json({ rows });
  });

  /**
   * Adds someone. With a Beacon account they're in at once (and told by email); without one they get an
   * invitation by email, a link that works once for 7 days and creates their account.
   */
  app.post("/v1/orgs/:org/members", async (c) => {
    const { org } = await access(c, "admin");
    const b = z.object({ email: z.string().trim().toLowerCase().email(), role: z.enum(["admin", "responder", "viewer"]) }).parse(await c.req.json());
    const inviter = (await db.query("select name from users where id=$1", [user(c)])).rows[0]?.name ?? "Someone";
    const u = (await db.query("select id, name from users where email=$1", [b.email])).rows[0];
    if (!u) {
      const token = randomToken();
      await db.query(
        `insert into invitations (org_id, email, role, token_hash, invited_by, expires_at) values ($1,$2,$3,$4,$5, now() + interval '7 days')
         on conflict (org_id, email) where accepted_at is null and revoked_at is null
         do update set role=excluded.role, token_hash=excluded.token_hash, invited_by=excluded.invited_by, expires_at=excluded.expires_at`,
        [org.id, b.email, b.role, sha256Hex(token), user(c)]);
      await later(c, mail({ to: b.email, subject: `${inviter} invited you to ${org.name} on Beacon`,
        text: `${inviter} invited you to join ${org.name} on Beacon as ${a(b.role)}.\n\nBeacon watches ${org.name}'s sites and tells the right people when something breaks.\n\nAccept the invitation (it works once, for 7 days):\n${appUrl(c)}/invite/${token}\n\nIf you weren't expecting this, you can ignore it.` }));
      return c.json({ invited: true, emailed: !!d.sendEmail }, 202);
    }
    // the owner's role never changes here, whoever asks
    const done = (await db.query(
      "insert into org_members (org_id, user_id, role) values ($1,$2,$3) on conflict (org_id, user_id) do update set role=excluded.role where org_members.role <> 'owner' returning (xmax = 0) added",
      [org.id, u.id, b.role])).rows[0];
    if (!done) throw new AppError("FORBIDDEN", "The owner's role can't be changed");
    if (done.added) {
      await later(c, mail({ to: b.email, subject: `You're now in ${org.name} on Beacon`,
        text: `Hello ${u.name},\n\n${inviter} added you to ${org.name} on Beacon as ${a(b.role)}.\n\nOpen it: ${appUrl(c)}/o/${org.slug}` }));
    }
    return c.json({ ok: true, added: !!done.added }, 201);
  });

  app.get("/v1/orgs/:org/invitations", async (c) => {
    const { org } = await access(c, "admin");
    const rows = (await db.query(
      `select i.id, i.email, i.role, i.expires_at, i.created_at, u.name invited_by from invitations i left join users u on u.id=i.invited_by
       where i.org_id=$1 and i.accepted_at is null and i.revoked_at is null order by i.created_at desc`, [org.id])).rows;
    return c.json({ invitations: rows });
  });

  app.delete("/v1/orgs/:org/invitations/:id", async (c) => {
    const { org } = await access(c, "admin");
    const r = (await db.query("update invitations set revoked_at=now() where id=$1 and org_id=$2 and accepted_at is null and revoked_at is null returning id", [uuid(c.req.param("id")), org.id])).rows[0];
    if (!r) throw new AppError("NOT_FOUND");
    return c.json({ ok: true });
  });

  /** The open invitation behind a link, or 404 for one that expired, was used, or was withdrawn. */
  async function invitation(token: string) {
    const r = (await db.query(
      `select i.*, o.name org_name, o.slug org_slug, u.name inviter from invitations i join orgs o on o.id=i.org_id left join users u on u.id=i.invited_by
       where i.token_hash=$1 and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()`, [sha256Hex(token)])).rows[0];
    if (!r) throw new AppError("NOT_FOUND", "This invitation has expired, was already used, or was withdrawn. Ask for a new one.");
    return r;
  }

  app.get("/v1/invite/:token", async (c) => {
    const r = await invitation(c.req.param("token"));
    const exists = !!(await db.query("select 1 from users where email=$1", [r.email])).rowCount;
    return c.json({ org: { name: r.org_name, slug: r.org_slug }, role: r.role, email: r.email, invited_by: r.inviter, account_exists: exists });
  });

  /**
   * Accepts an invitation. Signed in as the invited email: joins. No account for that email: the link proves
   * the email, so it creates the account with the name and password given, and signs in.
   */
  app.post("/v1/invite/:token/accept", async (c) => {
    const r = await invitation(c.req.param("token"));
    const me = c.get("caller").userId;
    let userId: string;
    if (me) {
      const email = (await db.query("select email from users where id=$1", [me])).rows[0].email;
      if (email !== r.email) throw new AppError("FORBIDDEN", `This invitation is for ${r.email}. Sign out, then open the link again.`);
      userId = me;
    } else {
      if ((await db.query("select 1 from users where email=$1", [r.email])).rowCount) throw new AppError("UNAUTHENTICATED", `Sign in as ${r.email} to accept.`);
      const b = z.object({ name: z.string().trim().min(1).max(80), password: Password }).parse(await c.req.json());
      const hash = await argonHash(b.password, ARGON);
      const made = (await db.query("insert into users (email, name, password_hash) values ($1,$2,$3) on conflict (email) do nothing returning id", [r.email, b.name, hash])).rows[0];
      if (!made) throw new AppError("UNAUTHENTICATED", `Sign in as ${r.email} to accept.`);
      userId = made.id;
    }
    await tx(db, async (q) => {
      const used = (await q.query("update invitations set accepted_at=now() where id=$1 and accepted_at is null and revoked_at is null returning id", [r.id])).rows[0];
      if (!used) throw new AppError("NOT_FOUND", "This invitation was already used.");
      await q.query("insert into org_members (org_id, user_id, role) values ($1,$2,$3) on conflict (org_id, user_id) do nothing", [r.org_id, userId, r.role]);
    });
    if (!me) await startSession(c, userId);
    return c.json({ org: r.org_slug });
  });

  /* ---------- passwords ---------- */

  /** Always the same answer, whether or not the email has an account; at most 3 links an hour per account. */
  app.post("/v1/password/forgot", async (c) => {
    const b = z.object({ email: z.string().trim().toLowerCase().email() }).parse(await c.req.json());
    const u = (await db.query("select id, name from users where email=$1", [b.email])).rows[0];
    if (u && (await db.query("select count(*)::int n from password_resets where user_id=$1 and created_at > now() - interval '1 hour'", [u.id])).rows[0].n < 3) {
      const token = randomToken();
      await db.query("insert into password_resets (token_hash, user_id, expires_at) values ($1,$2, now() + interval '30 minutes')", [sha256Hex(token), u.id]);
      await later(c, mail({ to: b.email, subject: "Reset your Beacon password",
        text: `Hello ${u.name},\n\nSomeone, hopefully you, asked to reset your Beacon password. Choose a new one here (the link works once, for 30 minutes):\n${appUrl(c)}/reset/${token}\n\nIf it wasn't you, ignore this email: your password stays as it is.` }));
    }
    return c.json({ ok: true });
  });

  /** A new password from a reset link: signs out every other session, then signs in here. */
  app.post("/v1/password/reset", async (c) => {
    const b = z.object({ token: z.string().min(20).max(200), password: Password }).parse(await c.req.json());
    const hash = await argonHash(b.password, ARGON);
    const userId = await tx(db, async (q) => {
      const r = (await q.query("update password_resets set used_at=now() where token_hash=$1 and used_at is null and expires_at > now() returning user_id", [sha256Hex(b.token)])).rows[0];
      if (!r) throw new AppError("NOT_FOUND", "This link has expired or was already used. Ask for a new one.");
      await q.query("update users set password_hash=$2 where id=$1", [r.user_id, hash]);
      await q.query("update password_resets set used_at=now() where user_id=$1 and used_at is null", [r.user_id]);
      await q.query("delete from sessions where user_id=$1", [r.user_id]);
      return r.user_id as string;
    });
    await startSession(c, userId);
    return c.json({ ok: true });
  });

  /** Changing your password while signed in: the current one first; every other session is signed out. */
  app.post("/v1/me/password", async (c) => {
    const uid = user(c);
    const b = z.object({ current: z.string().min(1).max(200), password: Password }).parse(await c.req.json());
    const u = (await db.query("select password_hash from users where id=$1", [uid])).rows[0];
    if (!(await argonVerify(u.password_hash, b.current).catch(() => false))) throw new AppError("BAD_CREDENTIALS", "Your current password is wrong");
    const hash = await argonHash(b.password, ARGON);
    await db.query("update users set password_hash=$2 where id=$1", [uid, hash]);
    await db.query("delete from sessions where user_id=$1 and token_hash <> $2", [uid, sha256Hex(getCookie(c, COOKIE) ?? "")]);
    return c.json({ ok: true });
  });

  app.get("/v1/orgs/:org/members", async (c) => {
    const { org } = await access(c, "viewer");
    const rows = (await db.query("select u.id, u.name, u.email, m.role from org_members m join users u on u.id=m.user_id where m.org_id=$1 order by (m.role='owner') desc, u.name", [org.id])).rows;
    return c.json({ members: rows });
  });

  app.get("/v1/orgs/:org/api-keys", async (c) => {
    const { org } = await access(c, "admin");
    const rows = (await db.query("select id, name, prefix, scopes, last_used_at, created_at from api_keys where org_id=$1 and revoked_at is null order by created_at desc", [org.id])).rows;
    return c.json({ keys: rows });
  });

  app.delete("/v1/orgs/:org/api-keys/:id", async (c) => {
    const { org } = await access(c, "admin");
    const k = (await db.query("update api_keys set revoked_at=now() where id=$1 and org_id=$2 and revoked_at is null returning id", [uuid(c.req.param("id")), org.id])).rows[0];
    if (!k) throw new AppError("NOT_FOUND");
    return c.json({ ok: true });
  });

  /** The organisation's whole sealed history, for its own members (the audit screen). */
  app.get("/v1/orgs/:org/seal", async (c) => {
    const { org } = await access(c, "viewer");
    return c.json({ entries: await readSeal(db, org.id) });
  });

  /** Which regions are checking now, the city each last ran in, and how much. Counts only: no organisation's data. */
  app.get("/v1/regions", async (c) => {
    const rows = (await db.query(
      `select h.region, h.colo, h.last_at,
         (select count(*) from check_results x where x.region = h.region and x.checked_at > now() - interval '1 hour')::int checks_last_hour
       from probe_heartbeats h where h.last_at > now() - interval '10 minutes' order by h.region`)).rows;
    c.header("cache-control", "public, max-age=15");
    return c.json({ regions: rows });
  });

  app.post("/v1/orgs/:org/api-keys", async (c) => {
    const { org } = await access(c, "admin");
    const b = z.object({ name: z.string().trim().min(1).max(60), scopes: z.array(z.enum(["changes", "monitors:read", "monitors:write"])).min(1) }).parse(await c.req.json());
    const key = `bk_live_${randomToken(24)}`;
    await db.query("insert into api_keys (org_id, name, prefix, key_hash, scopes) values ($1,$2,$3,$4,$5)", [org.id, b.name, key.slice(0, 12), sha256Hex(key), b.scopes]);
    return c.json({ key, note: "Shown once. Beacon keeps only a hash of it." }, 201);
  });

  /* ---------- monitors ---------- */

  app.get("/v1/orgs/:org/monitors", async (c) => {
    const { org, role } = await access(c, "viewer", "monitors:read");
    const isAdmin = RANK[role] >= RANK.admin;
    const rows = (await db.query(
      `select m.id, m.name, m.url, m.method, m.state, m.paused, m.interval_seconds, m.component, m.kind, m.last_ping_at, m.expires_at, m.warn_days, m.grace_seconds, m.watch_note,
        exists (select 1 from maintenance w where w.org_id=m.org_id and w.cancelled_at is null and now() between w.starts_at and w.ends_at and (cardinality(w.monitor_ids)=0 or m.id = any(w.monitor_ids))) in_maintenance,
        (select round(100.0 * count(*) filter (where ok) / nullif(count(*), 0), 2) from check_results r where r.monitor_id=m.id and r.checked_at > now() - interval '30 days') uptime_30d,
        (select percentile_disc(0.95) within group (order by latency_ms) from check_results r where r.monitor_id=m.id and r.checked_at > now() - interval '1 day') p95_ms,
        (select percentile_disc(0.50) within group (order by latency_ms) from check_results r where r.monitor_id=m.id and r.checked_at > now() - interval '1 day') p50_24h_ms,
        (select percentile_disc(0.95) within group (order by latency_ms) from check_results r where r.monitor_id=m.id and r.checked_at > now() - interval '1 hour') p95_1h_ms,
        -- the last 24 hours in 48 half hours: [half hours ago, average ms, failed checks]
        (select coalesce(json_agg(json_build_array(b.ago, b.ms, b.fails) order by b.ago), '[]') from (
           select floor(extract(epoch from (now() - r.checked_at)) / 1800)::int ago, round(avg(r.latency_ms))::int ms, (count(*) filter (where not r.ok))::int fails
           from check_results r where r.monitor_id=m.id and r.checked_at > now() - interval '24 hours' group by 1) b) spark
       from monitors m where m.org_id=$1 order by m.created_at`, [org.id])).rows;
    const stats = (await db.query(
      `select count(*)::int checks_last_hour, count(distinct r.region)::int regions, max(r.checked_at) last_check_at
       from check_results r join monitors m on m.id=r.monitor_id where m.org_id=$1 and r.checked_at > now() - interval '1 hour' and r.region not in ('PING','WATCH','ALERT')`, [org.id])).rows[0];
    return c.json({
      monitors: rows.map((r) => ({
        ...shown(r, isAdmin),
        latency_spike: Boolean(r.p95_1h_ms != null && r.p50_24h_ms != null && r.p95_1h_ms >= 250 && r.p95_1h_ms >= Math.max(250, r.p50_24h_ms * 2.5)),
      })),
      stats,
    });
  });

  app.post("/v1/orgs/:org/monitors", async (c) => {
    const { org } = await access(c, "admin");
    const b = MonitorIn.parse(await c.req.json());
    await ownPolicy(org.id, b.policy_id);
    const m = (await db.query(
      `insert into monitors (org_id, name, url, method, expected_status, body_contains, max_latency_ms, interval_seconds, timeout_ms, component, regions, policy_id)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning *`,
      [org.id, b.name, b.url, b.method, b.expected_status, b.body_contains, b.max_latency_ms, b.interval_seconds, b.timeout_ms, b.component, b.regions, b.policy_id])).rows[0];
    await db.query("insert into monitor_regions (monitor_id, org_id, region) select $1, $2, unnest($3::text[])", [m.id, org.id, b.regions]);
    return c.json({ monitor: shown(m) }, 201);
  });

  app.get("/v1/orgs/:org/monitors/export", async (c) => {
    const { org, role } = await access(c, "viewer", "monitors:read");
    const includeSecrets = RANK[role] >= RANK.admin && c.req.query("secrets") === "1";
    const mons = (await db.query("select * from monitors where org_id=$1 order by created_at", [org.id])).rows;
    const depsRows = (await db.query(
      `select d.name, d.status_url, coalesce(array_agg(m.name order by m.name) filter (where m.id is not null), '{}') monitors
       from dependencies d left join monitor_dependencies md on md.dependency_id=d.id left join monitors m on m.id=md.monitor_id
       where d.org_id=$1 group by d.id order by d.name`,
      [org.id],
    )).rows;
    const slaTarget = Number((await db.query("select sla_target from orgs where id=$1", [org.id])).rows[0].sla_target);

    const exportedMonitors = mons.map((m) => {
      const dns = dnsMeta(m.url);
      if (dns) {
        const st = openSteps(m)[0];
        const expected = st?.contains && st.contains !== '"Status":0' ? st.contains : null;
        return { kind: "dns", name: m.name, host: dns.host, record_type: dns.record_type, expected, interval_seconds: m.interval_seconds, timeout_ms: m.timeout_ms, component: m.component, regions: m.regions, paused: m.paused };
      }
      const tcp = tcpMeta(m.url);
      if (tcp) {
        const st = openSteps(m)[0];
        return { kind: "tcp", name: m.name, host: tcp.host, port: tcp.port, tls: tcp.tls, send: tcp.send, expect_banner: st?.contains ?? null, interval_seconds: m.interval_seconds, timeout_ms: m.timeout_ms, max_latency_ms: m.max_latency_ms, component: m.component, regions: m.regions, paused: m.paused };
      }
      const inbound = inboundMeta(m.url);
      if (inbound) {
        return { kind: "inbound", name: m.name, provider: inbound.provider, component: m.component, paused: m.paused };
      }
      if (m.kind === "api") {
        const steps = openSteps(m).map((s) => ({
          ...s,
          headers: Object.fromEntries(
            Object.entries(s.headers ?? {}).map(([k, v]) => [
              k,
              !includeSecrets && /auth|token|key|secret|cookie/i.test(k) ? "REDACTED" : v,
            ]),
          ),
        }));
        return { kind: "api", name: m.name, steps, interval_seconds: m.interval_seconds, timeout_ms: m.timeout_ms, max_latency_ms: m.max_latency_ms, component: m.component, regions: m.regions, paused: m.paused };
      }
      if (m.kind === "heartbeat") {
        return { kind: "heartbeat", name: m.name, every_seconds: m.interval_seconds, grace_seconds: m.grace_seconds, component: m.component, paused: m.paused };
      }
      if (m.kind === "tls" || m.kind === "domain") {
        return { kind: m.kind, name: m.name, host: m.url, warn_days: m.warn_days, component: m.component, paused: m.paused };
      }
      return {
        kind: "http",
        name: m.name,
        url: m.url,
        method: m.method,
        expected_status: m.expected_status,
        body_contains: m.body_contains,
        max_latency_ms: m.max_latency_ms,
        interval_seconds: m.interval_seconds,
        timeout_ms: m.timeout_ms,
        component: m.component,
        regions: m.regions,
        paused: m.paused,
      };
    });

    return c.json({
      version: 1,
      org: org.slug,
      exported_at: new Date().toISOString(),
      sla_target: slaTarget,
      monitors: exportedMonitors,
      dependencies: depsRows,
    });
  });

  app.get("/v1/orgs/:org/monitors/:id", async (c) => {
    const { org, role } = await access(c, "viewer", "monitors:read");
    const m = (await db.query("select * from monitors where id=$1 and org_id=$2", [uuid(c.req.param("id")), org.id])).rows[0];
    if (!m) throw new AppError("NOT_FOUND");
    // the steps can hold credentials: admins see them whole, everyone else sees what each step is called
    const steps = m.kind === "api" ? (RANK[role] >= RANK.admin ? openSteps(m) : openSteps(m).map((s) => ({ name: s.name, method: s.method }))) : undefined;
    const results = (await db.query("select region, colo, checked_at, ok, status_code, latency_ms, timings, error from check_results where monitor_id=$1 order by checked_at desc limit 100", [m.id])).rows;
    const stats = (await db.query(
      `select
         (select round(100.0 * count(*) filter (where ok) / nullif(count(*), 0), 2) from check_results where monitor_id=$1 and checked_at > now() - interval '30 days') uptime_30d,
         (select percentile_disc(0.5) within group (order by latency_ms) from check_results where monitor_id=$1 and checked_at > now() - interval '1 day') p50_ms,
         (select percentile_disc(0.95) within group (order by latency_ms) from check_results where monitor_id=$1 and checked_at > now() - interval '1 day') p95_ms,
         (select count(*)::int from check_results where monitor_id=$1 and checked_at >= date_trunc('day', now())) checks_today,
         (select count(*)::int from incidents where monitor_id=$1 and opened_at > now() - interval '30 days') incidents_30d,
         (select min(next_check_at) from monitor_regions where monitor_id=$1) next_check_at,
         (select number from incidents where monitor_id=$1 and status='open') open_incident`, [m.id])).rows[0];
    const dependencies = (await db.query("select d.id, d.name, d.status, d.description, d.since from dependencies d join monitor_dependencies md on md.dependency_id=d.id where md.monitor_id=$1 order by d.name", [m.id])).rows;
    return c.json({ monitor: { ...shown(m, RANK[role] >= RANK.admin), steps }, results, stats, dependencies });
  });

  /** Response time and failures over a span, per region, in 60 equal steps (step 0 is the most recent). */
  app.get("/v1/orgs/:org/monitors/:id/series", async (c) => {
    const { org } = await access(c, "viewer", "monitors:read");
    const asked = Number(c.req.query("hours"));
    const hours = [1, 24, 168, 720].includes(asked) ? asked : 24;
    const m = (await db.query("select id from monitors where id=$1 and org_id=$2", [uuid(c.req.param("id")), org.id])).rows[0];
    if (!m) throw new AppError("NOT_FOUND");
    const step = (hours * 3600) / 60;
    const points = (await db.query(
      `select region, floor(extract(epoch from (now() - checked_at)) / $3::numeric)::int ago, round(avg(latency_ms))::int ms, count(*)::int checks, (count(*) filter (where not ok))::int fails
       from check_results where monitor_id=$1 and checked_at > now() - make_interval(hours => $2) group by 1, 2`, [m.id, hours, step])).rows;
    return c.json({ hours, steps: 60, step_seconds: step, points });
  });

  app.patch("/v1/orgs/:org/monitors/:id", async (c) => {
    const { org } = await access(c, "admin");
    const raw = (await c.req.json()) as Record<string, unknown>;
    const parsed = MonitorIn.partial().extend({ paused: z.boolean().optional() }).parse(raw);
    // only what was sent: Zod 4 fills in defaults even on a partial schema, which would quietly reset the rest
    const b = Object.fromEntries(Object.entries(parsed).filter(([k]) => raw && typeof raw === "object" && k in raw)) as typeof parsed;
    const keys = Object.keys(b) as (keyof typeof b)[];
    if (!keys.length) throw new AppError("VALIDATION", "Nothing to change");
    await ownPolicy(org.id, b.policy_id);
    const sets = keys.map((k, i) => `${k}=$${i + 3}`).join(", ");
    const m = (await db.query(`update monitors set ${sets} where id=$1 and org_id=$2 returning *`, [uuid(c.req.param("id")), org.id, ...keys.map((k) => b[k])])).rows[0];
    if (!m) throw new AppError("NOT_FOUND");
    if (b.regions) {
      await db.query("delete from monitor_regions where monitor_id=$1 and not (region = any($2::text[]))", [m.id, b.regions]);
      await db.query("insert into monitor_regions (monitor_id, org_id, region) select $1, $2, unnest($3::text[]) on conflict do nothing", [m.id, org.id, b.regions]);
    }
    return c.json({ monitor: shown(m) });
  });

  /** Tests an address before saving it: the same check, the same SSRF rules, nothing stored. */
  app.post("/v1/orgs/:org/monitors/test", async (c) => {
    await access(c, "admin");
    const b = MonitorIn.parse(await c.req.json());
    return c.json({ result: await runCheck(b, d.guard, d.request) });
  });

  app.post("/v1/orgs/:org/monitors/:id/dependencies", async (c) => {
    const { org } = await access(c, "admin");
    const b = z.object({ name: z.string().trim().min(1).max(80), status_url: z.string().url() }).parse(await c.req.json());
    const m = (await db.query("select id from monitors where id=$1 and org_id=$2", [uuid(c.req.param("id")), org.id])).rows[0];
    if (!m) throw new AppError("NOT_FOUND");
    const dep = (await db.query("insert into dependencies (org_id, name, status_url) values ($1,$2,$3) returning *", [org.id, b.name, b.status_url])).rows[0];
    await db.query("insert into monitor_dependencies (monitor_id, dependency_id) values ($1,$2)", [m.id, dep.id]);
    return c.json({ dependency: dep }, 201);
  });

  app.get("/v1/orgs/:org/dependencies", async (c) => {
    const { org } = await access(c, "viewer");
    const rows = (await db.query(
      `select d.*, coalesce((select array_agg(m.name order by m.name) from monitor_dependencies md join monitors m on m.id=md.monitor_id where md.dependency_id=d.id), '{}') monitors
       from dependencies d where d.org_id=$1 order by d.name`, [org.id])).rows;
    return c.json({ dependencies: rows });
  });

  /* ---------- incidents ---------- */

  app.get("/v1/orgs/:org/incidents", async (c) => {
    const { org } = await access(c, "viewer");
    const status = c.req.query("status");
    const rows = status === "open" || status === "resolved"
      ? (await db.query("select i.*, m.name monitor_name from incidents i join monitors m on m.id=i.monitor_id where i.org_id=$1 and i.status=$2 order by i.opened_at desc limit 100", [org.id, status])).rows
      : (await db.query("select i.*, m.name monitor_name from incidents i join monitors m on m.id=i.monitor_id where i.org_id=$1 order by i.opened_at desc limit 100", [org.id])).rows;
    return c.json({ incidents: rows });
  });

  app.get("/v1/orgs/:org/incidents/:n", async (c) => {
    const { org } = await access(c, "viewer");
    const inc = (await db.query(
      `select i.*, m.name monitor_name, m.url monitor_url, p.name policy_name, p.steps policy_steps from incidents i
       join monitors m on m.id=i.monitor_id left join escalation_policies p on p.id=m.policy_id where i.org_id=$1 and i.number=$2`, [org.id, Number(c.req.param("n")) || 0])).rows[0];
    if (!inc) throw new AppError("NOT_FOUND");
    const timeline = (await db.query(
      `select seq, at, kind, v, body, public, salt, private_hash, prev_hash, hash from seal_log
       where org_id=$1 and coalesce(incident, (body->>'incident')::int) = $2 order by seq`, [org.id, inc.number])).rows.map((r) => asEntry(r, true));
    const updates = (await db.query("select body, posted_at from status_updates where incident_id=$1 order by posted_at", [inc.id])).rows;
    const deliveries = (await db.query("select d.event, d.status, d.attempt, d.sent_at, c.kind, c.target, u.name person from deliveries d join alert_channels c on c.id=d.channel_id left join users u on u.id=c.user_id where d.incident_id=$1 order by d.id", [inc.id])).rows;
    return c.json({ incident: inc, timeline, updates, deliveries });
  });

  /** The checks around an incident, from 15 minutes before it opened to just after it resolved: the replay's raw film. */
  app.get("/v1/orgs/:org/incidents/:n/replay", async (c) => {
    const { org } = await access(c, "viewer");
    const inc = (await db.query("select monitor_id, opened_at, resolved_at from incidents where org_id=$1 and number=$2", [org.id, Number(c.req.param("n")) || 0])).rows[0];
    if (!inc) throw new AppError("NOT_FOUND");
    const checks = (await db.query(
      `select region, colo, checked_at, ok, status_code, latency_ms, error from check_results
       where monitor_id=$1 and checked_at between $2::timestamptz - interval '15 minutes' and coalesce($3::timestamptz, now()) + interval '2 minutes'
       order by checked_at limit 500`, [inc.monitor_id, inc.opened_at, inc.resolved_at])).rows;
    return c.json({ checks });
  });

  app.post("/v1/orgs/:org/incidents/:n/ack", async (c) => {
    const { org } = await access(c, "responder");
    const uid = user(c);
    await tx(db, async (q) => {
      const inc = (await q.query("update incidents set acknowledged_at=now(), acknowledged_by=$3 where org_id=$1 and number=$2 and acknowledged_at is null returning number", [org.id, Number(c.req.param("n")) || 0, uid])).rows[0];
      if (!inc) throw new AppError("ALREADY_DONE");
      const who = (await q.query("select name from users where id=$1", [uid])).rows[0].name;
      await appendSeal(q, org.id, "incident.acknowledged", { incident: inc.number, by: who });
    });
    return c.json({ ok: true });
  });

  app.post("/v1/orgs/:org/incidents/:n/updates", async (c) => {
    const { org } = await access(c, "responder");
    const uid = user(c);
    const b = z.object({ body: z.string().trim().min(1).max(4000) }).parse(await c.req.json());
    await tx(db, async (q) => {
      const inc = (await q.query("select id, number from incidents where org_id=$1 and number=$2", [org.id, Number(c.req.param("n")) || 0])).rows[0];
      if (!inc) throw new AppError("NOT_FOUND");
      await q.query("insert into status_updates (org_id, incident_id, body, posted_by) values ($1,$2,$3,$4)", [org.id, inc.id, b.body, uid]);
      await appendSeal(q, org.id, "status.published", { incident: inc.number, body: b.body });
      const page = await pageOf(q, org.id);
      if (page) {
        const m = messages.update(page.title, b.body, `${appUrl(c)}/s/${page.slug}/incidents/${inc.number}`);
        await queueForSubscribers(q, org.id, m.subject, m.body);
      }
    });
    return c.json({ ok: true }, 201);
  });

  /* ---------- channels and deliveries ---------- */

  // the organisation's channels first, then each person's own contacts
  app.get("/v1/orgs/:org/channels", async (c) => {
    const { org } = await access(c, "viewer");
    const rows = (await db.query(
      `select c.id, c.kind, c.target, c.created_at, c.user_id, u.name user_name from alert_channels c left join users u on u.id=c.user_id
       where c.org_id=$1 and c.removed_at is null order by c.user_id nulls first, u.name, c.created_at`, [org.id])).rows;
    return c.json({ channels: rows });
  });

  /** A channel for the whole organisation (admins), or one of your own contacts (`personal`, any member). */
  app.post("/v1/orgs/:org/channels", async (c) => {
    const raw = await c.req.json();
    const { org } = await access(c, raw?.personal === true ? "viewer" : "admin");
    const b = ChannelIn.parse(raw);
    const owner = b.personal ? user(c) : null;
    let target = b.target;
    let secret: string | null = null;
    let shown: string | null = null;
    if (b.kind === "webhook") secret = shown = `whsec_${randomToken(24)}`;
    if (b.kind === "slack" || b.kind === "discord") {
      secret = b.target;
      target = masked(b.target);
    }
    if (b.kind === "telegram") secret = b.token;
    const ch = (await db.query("insert into alert_channels (org_id, kind, target, secret_sealed, user_id) values ($1,$2,$3,$4,$5) returning id, kind, target, user_id",
      [org.id, b.kind, target, secret ? d.sealer.seal(secret) : null, owner])).rows[0];
    return c.json({ channel: ch, ...(shown ? { signing_secret: shown, note: "Shown once. Use it to check the beacon-signature header." } : {}) }, 201);
  });

  /** An organisation channel is the admins' to change; a person's own contact is theirs (and the admins'). */
  async function ownChannel(c: Context<Env>) {
    const { org, role } = await access(c, "viewer");
    const ch = (await db.query("select * from alert_channels where id=$1 and org_id=$2 and removed_at is null", [uuid(c.req.param("id")), org.id])).rows[0];
    if (!ch) throw new AppError("NOT_FOUND");
    if (RANK[role] < RANK.admin && ch.user_id !== c.get("caller").userId) throw new AppError("FORBIDDEN");
    return ch;
  }

  app.delete("/v1/orgs/:org/channels/:id", async (c) => {
    const ch = await ownChannel(c);
    // its deliveries stay in the log; it is never alerted again
    await db.query("update alert_channels set removed_at=now() where id=$1", [ch.id]);
    return c.json({ ok: true });
  });

  /** Sends a test message now and says whether it arrived. */
  app.post("/v1/orgs/:org/channels/:id/test", async (c) => {
    const ch = await ownChannel(c);
    try {
      await sendTest(ch, edges());
      return c.json({ ok: true });
    } catch (e) {
      return c.json({ ok: false, error: String((e as Error).message).slice(0, 300) });
    }
  });

  app.get("/v1/orgs/:org/deliveries", async (c) => {
    const { org } = await access(c, "viewer");
    const rows = (await db.query(
      `select d.id, d.event, d.status, d.attempt, d.sent_at, d.last_error, c.kind, c.target, u.name person, i.number incident
       from deliveries d join alert_channels c on c.id=d.channel_id join incidents i on i.id=d.incident_id left join users u on u.id=c.user_id
       where d.org_id=$1 order by d.id desc limit 200`, [org.id])).rows;
    return c.json({ deliveries: rows });
  });

  /* ---------- acknowledging from the alert itself ---------- */

  /** The delivery behind an Acknowledge link, if the link is genuine. */
  async function ackLink(token: string) {
    const [id, sig] = token.split(".");
    if (!id || !/^\d{1,18}$/.test(id) || !sig || !sameText(sig, d.sealer.sign(`ack:${id}`))) throw new AppError("NOT_FOUND");
    const row = (await db.query(
      `select d.id, c.kind, c.target, c.user_id, u.name user_name, i.id incident_id, i.org_id, i.number, i.title, i.status, i.acknowledged_at, o.name org_name, o.slug org_slug
       from deliveries d join alert_channels c on c.id=d.channel_id join incidents i on i.id=d.incident_id join orgs o on o.id=i.org_id
       left join users u on u.id=c.user_id where d.id=$1`, [id])).rows[0];
    if (!row) throw new AppError("NOT_FOUND");
    return row;
  }

  app.get("/v1/ack/:token", async (c) => {
    const r = await ackLink(c.req.param("token"));
    return c.json({ incident: { number: r.number, title: r.title, status: r.status, acknowledged_at: r.acknowledged_at }, org: { name: r.org_name, slug: r.org_slug }, to: r.user_name ?? r.target });
  });

  /** Acknowledges the one incident the link was sent about. A GET never does: link previews must not acknowledge. */
  app.post("/v1/ack/:token", async (c) => {
    const r = await ackLink(c.req.param("token"));
    const by = r.user_name ?? `the ${r.kind} alert to ${r.target}`;
    await tx(db, async (q) => {
      const inc = (await q.query("update incidents set acknowledged_at=now(), acknowledged_by=$2 where id=$1 and status='open' and acknowledged_at is null returning number", [r.incident_id, r.user_id])).rows[0];
      if (!inc) throw new AppError("ALREADY_DONE", r.status === "resolved" ? "It has already resolved" : "Someone has already acknowledged it");
      await appendSeal(q, r.org_id, "incident.acknowledged", { incident: inc.number, by, via: r.kind });
    });
    return c.json({ ok: true, by });
  });

  /* ---------- on-call rotas ---------- */

  /** Everyone named must belong to the organisation. */
  async function allMembers(orgId: string, ids: string[]) {
    const n = (await db.query("select count(distinct user_id)::int n from org_members where org_id=$1 and user_id = any($2::uuid[])", [orgId, ids])).rows[0].n;
    if (n !== new Set(ids).size) throw new AppError("VALIDATION", "Everyone named must be a member of this organisation");
  }

  async function ownSchedule(orgId: string, id: string | undefined) {
    const s = (await db.query("select * from schedules where id=$1 and org_id=$2", [uuid(id), orgId])).rows[0];
    if (!s) throw new AppError("NOT_FOUND");
    return s;
  }

  app.get("/v1/orgs/:org/schedules", async (c) => {
    const { org } = await access(c, "viewer");
    const now = new Date();
    const schedules = (await db.query("select * from schedules where org_id=$1 order by name", [org.id])).rows;
    const overrides = (await db.query(
      `select o.*, u.name user_name from schedule_overrides o join users u on u.id=o.user_id
       where o.org_id=$1 and o.ends_at > now() - interval '1 day' order by o.starts_at`, [org.id])).rows;
    const names = Object.fromEntries((await db.query("select u.id, u.name from org_members m join users u on u.id=m.user_id where m.org_id=$1", [org.id])).rows.map((u) => [u.id, u.name]));
    const base = appUrl(c).replace(/\/+$/, "");
    const out = schedules.map((s) => {
      const mine = overrides.filter((o) => o.schedule_id === s.id);
      const sig = d.sealer.sign(`ics:${org.id}:${s.id}`).slice(0, 32);
      return {
        ...s,
        overrides: mine,
        now: onCallAt(s, mine, now),
        upcoming: upcoming(s, mine, now, 10),
        ics_url: `${base}/status/${org.slug}/rota/${s.id}.ics?sig=${encodeURIComponent(sig)}`,
      };
    });
    return c.json({ schedules: out, names });
  });

  app.post("/v1/orgs/:org/schedules", async (c) => {
    const { org } = await access(c, "admin");
    const b = ScheduleIn.parse(await c.req.json());
    await allMembers(org.id, b.participants);
    const s = (await db.query("insert into schedules (org_id, name, starts_at, shift_hours, participants) values ($1,$2,$3,$4,$5) returning *", [org.id, b.name, b.starts_at, b.shift_hours, b.participants])).rows[0];
    return c.json({ schedule: s }, 201);
  });

  app.patch("/v1/orgs/:org/schedules/:id", async (c) => {
    const { org } = await access(c, "admin");
    const s = await ownSchedule(org.id, c.req.param("id"));
    const b = ScheduleIn.partial().parse(await c.req.json());
    if (b.participants) await allMembers(org.id, b.participants);
    const next = { ...s, ...b };
    const row = (await db.query("update schedules set name=$2, starts_at=$3, shift_hours=$4, participants=$5 where id=$1 returning *", [s.id, next.name, next.starts_at, next.shift_hours, next.participants])).rows[0];
    return c.json({ schedule: row });
  });

  app.delete("/v1/orgs/:org/schedules/:id", async (c) => {
    const { org } = await access(c, "admin");
    const s = await ownSchedule(org.id, c.req.param("id"));
    await db.query("delete from schedules where id=$1", [s.id]);
    return c.json({ ok: true });
  });

  /** Covering a shift: admins for anyone, responders for themselves. */
  app.post("/v1/orgs/:org/schedules/:id/overrides", async (c) => {
    const { org, role } = await access(c, "responder");
    const s = await ownSchedule(org.id, c.req.param("id"));
    const b = OverrideIn.parse(await c.req.json());
    if (RANK[role] < RANK.admin && b.user_id !== user(c)) throw new AppError("FORBIDDEN", "Responders can only cover a shift themselves");
    await allMembers(org.id, [b.user_id]);
    const o = (await db.query("insert into schedule_overrides (org_id, schedule_id, user_id, starts_at, ends_at, reason) values ($1,$2,$3,$4,$5,$6) returning *", [org.id, s.id, b.user_id, b.starts_at, b.ends_at, b.reason ?? null])).rows[0];
    return c.json({ override: o }, 201);
  });

  app.delete("/v1/orgs/:org/overrides/:id", async (c) => {
    const { org, role } = await access(c, "responder");
    const o = (await db.query("select * from schedule_overrides where id=$1 and org_id=$2", [uuid(c.req.param("id")), org.id])).rows[0];
    if (!o) throw new AppError("NOT_FOUND");
    if (RANK[role] < RANK.admin && o.user_id !== user(c)) throw new AppError("FORBIDDEN");
    await db.query("delete from schedule_overrides where id=$1", [o.id]);
    return c.json({ ok: true });
  });

  /* ---------- escalation policies ---------- */

  /** Every rota, person and channel a policy names must be this organisation's. */
  async function ownTargets(orgId: string, steps: z.infer<typeof PolicyIn>["steps"]) {
    const all = steps.flatMap((s) => s.targets);
    const ids = (type: string, key: string) => all.filter((t) => t.type === type).map((t) => (t as Record<string, string>)[key]!);
    const sch = ids("oncall", "schedule_id");
    const chs = ids("channel", "channel_id");
    if (sch.length && (await db.query("select count(*)::int n from schedules where org_id=$1 and id = any($2::uuid[])", [orgId, sch])).rows[0].n !== new Set(sch).size) throw new AppError("VALIDATION", "A rota in this policy isn't one of yours");
    if (chs.length && (await db.query("select count(*)::int n from alert_channels where org_id=$1 and removed_at is null and id = any($2::uuid[])", [orgId, chs])).rows[0].n !== new Set(chs).size) throw new AppError("VALIDATION", "A channel in this policy isn't one of yours");
    const users = ids("user", "user_id");
    if (users.length) await allMembers(orgId, users);
  }

  async function ownPolicy(orgId: string, id: string | null | undefined) {
    if (!id) return;
    if (!(await db.query("select 1 from escalation_policies where id=$1 and org_id=$2", [id, orgId])).rowCount) throw new AppError("VALIDATION", "That escalation policy isn't one of yours");
  }

  app.get("/v1/orgs/:org/policies", async (c) => {
    const { org } = await access(c, "viewer");
    const rows = (await db.query(
      `select p.*, coalesce((select array_agg(m.name order by m.name) from monitors m where m.policy_id=p.id), '{}') monitors
       from escalation_policies p where p.org_id=$1 order by p.name`, [org.id])).rows;
    return c.json({ policies: rows });
  });

  app.post("/v1/orgs/:org/policies", async (c) => {
    const { org } = await access(c, "admin");
    const b = PolicyIn.parse(await c.req.json());
    await ownTargets(org.id, b.steps);
    const p = (await db.query("insert into escalation_policies (org_id, name, steps) values ($1,$2,$3) returning *", [org.id, b.name, JSON.stringify(b.steps)])).rows[0];
    return c.json({ policy: p }, 201);
  });

  app.patch("/v1/orgs/:org/policies/:id", async (c) => {
    const { org } = await access(c, "admin");
    const b = PolicyIn.parse(await c.req.json());
    await ownTargets(org.id, b.steps);
    const p = (await db.query("update escalation_policies set name=$3, steps=$4 where id=$1 and org_id=$2 returning *", [uuid(c.req.param("id")), org.id, b.name, JSON.stringify(b.steps)])).rows[0];
    if (!p) throw new AppError("NOT_FOUND");
    return c.json({ policy: p });
  });

  app.delete("/v1/orgs/:org/policies/:id", async (c) => {
    const { org } = await access(c, "admin");
    const p = (await db.query("delete from escalation_policies where id=$1 and org_id=$2 returning id", [uuid(c.req.param("id")), org.id])).rows[0];
    if (!p) throw new AppError("NOT_FOUND");
    return c.json({ ok: true });
  });

  /* ---------- what changed ---------- */

  app.post("/v1/orgs/:org/changes", async (c) => {
    const { org } = await access(c, "admin", "changes");
    const b = ChangeIn.parse(await c.req.json());
    const ch = (await db.query("insert into changes (org_id, at, kind, ref, description, actor, source) values ($1, coalesce($2::timestamptz, now()), $3,$4,$5,$6,$7) returning *", [org.id, b.at ?? null, b.kind, b.ref ?? null, b.description, b.actor ?? null, b.source ?? null])).rows[0];
    return c.json({ change: ch }, 201);
  });

  app.get("/v1/orgs/:org/changes", async (c) => {
    const { org } = await access(c, "viewer");
    return c.json({ changes: (await db.query("select * from changes where org_id=$1 order by at desc limit 200", [org.id])).rows });
  });

  /* ---------- the regional checkers ---------- */

  const Probe = z.object({ region: z.enum(REGIONS), colo: z.string().regex(/^[A-Z]{3}$/).nullable().default(null) });
  const ProbeResult = z.object({
    monitor_id: z.string().uuid(),
    ok: z.boolean(),
    statusCode: z.number().int().min(0).max(999).nullable(),
    latencyMs: z.number().int().min(0).max(120_000),
    error: z.string().max(500).nullable(),
    failed: z.array(z.string().max(300)).max(10).default([]),
  });
  /** The checkers prove themselves with their own token; a person's session or an organisation's key never works here. */
  const probe = (c: Context<Env>) => {
    const token = c.req.header("authorization")?.replace(/^Bearer /, "") ?? "";
    if (!d.probeToken || !token || !sameText(sha256Hex(token), sha256Hex(d.probeToken))) throw new AppError("UNAUTHENTICATED");
  };

  app.post("/v1/probe/claim", async (c) => {
    probe(c);
    const b = Probe.extend({ limit: z.number().int().min(1).max(100).default(50) }).parse(await c.req.json());
    await heartbeat(db, b.region, b.colo);
    const due = await claimDue(db, b.region, b.limit);
    return c.json({ checks: due.map((m) => ({ monitor_id: m.id, url: m.url, method: m.method, expected_status: m.expected_status, body_contains: m.body_contains, max_latency_ms: m.max_latency_ms, timeout_ms: m.timeout_ms, ...(m.kind === "api" ? { steps: openSteps(m) } : {}) })) });
  });

  app.post("/v1/probe/results", async (c) => {
    probe(c);
    const b = Probe.extend({ results: z.array(ProbeResult).max(100) }).parse(await c.req.json());
    let opened = 0;
    for (const r of b.results) {
      const e = await recordResult(db, r.monitor_id, b.region, { ...r, timings: null }, new Date(), b.colo);
      if (e?.kind === "opened") opened++;
    }
    return c.json({ recorded: b.results.length, opened });
  });

  /* ---------- planned maintenance ---------- */

  /** Every monitor named must be this organisation's. */
  async function ownMonitors(orgId: string, ids: string[]) {
    if (!ids.length) return;
    const n = (await db.query("select count(*)::int n from monitors where org_id=$1 and id = any($2::uuid[])", [orgId, ids])).rows[0].n;
    if (n !== new Set(ids).size) throw new AppError("VALIDATION", "A monitor in this window isn't one of yours");
  }

  app.get("/v1/orgs/:org/maintenance", async (c) => {
    const { org } = await access(c, "viewer");
    const rows = (await db.query(
      `select w.id, w.title, w.notice, w.starts_at, w.ends_at, w.monitor_ids, w.cancelled_at, (now() between w.starts_at and w.ends_at) active, u.name created_by,
         coalesce((select array_agg(m.name order by m.name) from monitors m where m.id = any(w.monitor_ids)), '{}') monitor_names
       from maintenance w left join users u on u.id=w.created_by
       where w.org_id=$1 and w.cancelled_at is null and w.ends_at > now() - interval '30 days' order by w.starts_at desc`, [org.id])).rows;
    return c.json({ maintenance: rows });
  });

  app.post("/v1/orgs/:org/maintenance", async (c) => {
    const { org } = await access(c, "admin");
    const b = MaintenanceIn.parse(await c.req.json());
    await ownMonitors(org.id, b.monitor_ids);
    const w = await tx(db, async (q) => {
      const row = (await q.query("insert into maintenance (org_id, title, notice, starts_at, ends_at, monitor_ids, created_by) values ($1,$2,$3,$4,$5,$6,$7) returning *",
        [org.id, b.title, b.notice ?? null, b.starts_at, b.ends_at, b.monitor_ids, user(c)])).rows[0];
      await appendSeal(q, org.id, "maintenance.planned", { title: b.title, notice: b.notice ?? null, starts_at: new Date(b.starts_at).toISOString(), ends_at: new Date(b.ends_at).toISOString(), monitors: b.monitor_ids.length || "all" });
      const page = await pageOf(q, org.id);
      if (page) {
        const m = messages.planned(page.title, b, `${appUrl(c)}/s/${page.slug}`);
        await queueForSubscribers(q, org.id, m.subject, m.body);
      }
      return row;
    });
    return c.json({ maintenance: w }, 201);
  });

  app.delete("/v1/orgs/:org/maintenance/:id", async (c) => {
    const { org } = await access(c, "admin");
    await tx(db, async (q) => {
      const w = (await q.query("update maintenance set cancelled_at=now() where id=$1 and org_id=$2 and cancelled_at is null and ends_at > now() returning title", [uuid(c.req.param("id")), org.id])).rows[0];
      if (!w) throw new AppError("NOT_FOUND");
      await appendSeal(q, org.id, "maintenance.cancelled", { title: w.title });
      const page = await pageOf(q, org.id);
      if (page) {
        const m = messages.cancelled(page.title, w.title, `${appUrl(c)}/s/${page.slug}`);
        await queueForSubscribers(q, org.id, m.subject, m.body);
      }
    });
    return c.json({ ok: true });
  });

  /* ---------- heartbeats, and certificate and domain expiry ---------- */

  app.post("/v1/orgs/:org/heartbeats", async (c) => {
    const { org } = await access(c, "admin");
    const b = HeartbeatIn.parse(await c.req.json());
    await ownPolicy(org.id, b.policy_id);
    const token = randomToken(18);
    const ping = `${appUrl(c)}/hb/${token}`;
    const m = (await db.query(
      `insert into monitors (org_id, name, url, kind, heartbeat_token, interval_seconds, grace_seconds, component, policy_id, regions, next_due_at)
       values ($1,$2,$3,'heartbeat',$4,$5,$6,$7,$8,'{}',$9) returning *`,
      [org.id, b.name, ping, token, b.every_seconds, b.grace_seconds, b.component, b.policy_id, new Date(Date.now() + (b.every_seconds + b.grace_seconds) * 1000)])).rows[0];
    return c.json({ monitor: m, ping_url: ping }, 201);
  });

  app.post("/v1/orgs/:org/expiry", async (c) => {
    const { org } = await access(c, "admin");
    const b = ExpiryIn.parse(await c.req.json());
    await ownPolicy(org.id, b.policy_id);
    const name = b.name ?? (b.kind === "tls" ? `Certificate · ${b.host}` : `Domain · ${b.host}`);
    const m = (await db.query(
      `insert into monitors (org_id, name, url, kind, interval_seconds, warn_days, component, policy_id, regions, next_due_at)
       values ($1,$2,$3,$4,43200,$5,$6,$7,'{}', null) returning *`,
      [org.id, name, b.host, b.kind, b.warn_days ?? (b.kind === "tls" ? 14 : 30), b.component, b.policy_id])).rows[0];
    return c.json({ monitor: m }, 201);
  });

  /* ---------- multi-step API checks ---------- */

  async function saveApiCheck(orgId: string, b: z.infer<typeof ApiCheckIn>, id?: string) {
    await ownPolicy(orgId, b.policy_id);
    const sealed = d.sealer.seal(JSON.stringify(b.steps));
    // the first step's address stands for the check in lists; it never holds a {{value}}
    const fields = [b.name, b.steps[0]!.url, sealed, b.interval_seconds, b.timeout_ms, b.max_latency_ms, b.component, b.regions, b.policy_id];
    const m = id
      ? (await db.query(
        `update monitors set name=$3, url=$4, steps_sealed=$5, interval_seconds=$6, timeout_ms=$7, max_latency_ms=$8, component=$9, regions=$10, policy_id=$11
         where id=$1 and org_id=$2 and kind='api' returning *`, [id, orgId, ...fields])).rows[0]
      : (await db.query(
        `insert into monitors (org_id, kind, name, url, steps_sealed, interval_seconds, timeout_ms, max_latency_ms, component, regions, policy_id)
         values ($1,'api',$2,$3,$4,$5,$6,$7,$8,$9,$10) returning *`, [orgId, ...fields])).rows[0];
    if (!m) throw new AppError("NOT_FOUND");
    await db.query("delete from monitor_regions where monitor_id=$1 and not (region = any($2::text[]))", [m.id, b.regions]);
    await db.query("insert into monitor_regions (monitor_id, org_id, region) select $1, $2, unnest($3::text[]) on conflict do nothing", [m.id, orgId, b.regions]);
    return { ...shown(m), steps: b.steps };
  }

  app.post("/v1/orgs/:org/api-checks", async (c) => {
    const { org } = await access(c, "admin");
    return c.json({ monitor: await saveApiCheck(org.id, ApiCheckIn.parse(await c.req.json())) }, 201);
  });

  app.put("/v1/orgs/:org/api-checks/:id", async (c) => {
    const { org } = await access(c, "admin");
    return c.json({ monitor: await saveApiCheck(org.id, ApiCheckIn.parse(await c.req.json()), uuid(c.req.param("id"))) });
  });

  /** Runs the steps once, before saving: the same guard, nothing stored; each step's answer is shown, cut short. */
  app.post("/v1/orgs/:org/api-checks/test", async (c) => {
    await access(c, "admin");
    const b = ApiCheckIn.pick({ steps: true, timeout_ms: true, max_latency_ms: true }).parse(await c.req.json());
    return c.json({ result: await runApiCheck(b.steps, b.timeout_ms, d.guard, d.request, b.max_latency_ms) });
  });

  /* ---------- multi-region DNS record checks (DoH over sealed step) ---------- */

    const toDnsApiSpec = (b: z.infer<typeof DnsCheckIn>): z.infer<typeof ApiCheckIn> => {
    const url = dnsDohUrl(b.host, b.record_type);
    const label = b.name ?? `DNS ${b.record_type} · ${b.host}`;
    return {
      name: label,
      steps: [{
        name: `DNS ${b.record_type} · ${b.host}`,
        method: "GET",
        url,
        headers: { Accept: "application/dns-json" },
        body: null,
        expect_status: 200,
        contains: b.expected || '"Status":0',
        assertions: [],
        extract: { dns_answer: "$.Answer[0].data" },
      }],
      interval_seconds: b.interval_seconds,
      timeout_ms: b.timeout_ms,
      max_latency_ms: null,
      component: b.component,
      regions: b.regions,
      policy_id: b.policy_id,
    };
  };

  app.post("/v1/orgs/:org/dns", async (c) => {
    const { org } = await access(c, "admin");
    const b = DnsCheckIn.parse(await c.req.json());
    return c.json({ monitor: await saveApiCheck(org.id, toDnsApiSpec(b)) }, 201);
  });

  app.put("/v1/orgs/:org/dns/:id", async (c) => {
    const { org } = await access(c, "admin");
    const b = DnsCheckIn.parse(await c.req.json());
    return c.json({ monitor: await saveApiCheck(org.id, toDnsApiSpec(b), uuid(c.req.param("id"))) });
  });

  app.post("/v1/orgs/:org/dns/test", async (c) => {
    await access(c, "admin");
    const b = DnsCheckIn.pick({ host: true, record_type: true, expected: true, timeout_ms: true }).parse(await c.req.json());
    const started = Date.now();
    try {
      const r = await (d.request ?? guardedRequest)(dnsDohUrl(b.host, b.record_type), {
        method: "GET",
        headers: { accept: "application/dns-json" },
        timeoutMs: b.timeout_ms,
        guard: d.guard,
      });
      const latencyMs = r.ms ?? Date.now() - started;
      const parsed = JSON.parse(r.body) as { Status?: number; Answer?: { name: string; type: number; TTL: number; data: string }[] };
      const answers = (parsed.Answer ?? []).map((a) => ({ data: String(a.data).replace(/^"|"$/g, ""), ttl: a.TTL }));
      const problems: string[] = [];
      if (r.status !== 200) problems.push(`DNS resolver answered HTTP ${r.status}`);
      else if (parsed.Status !== 0) problems.push(`DNS RCODE was ${parsed.Status} (expected NOERROR / 0)`);
      else if (!answers.length) problems.push(`No ${b.record_type} records returned for ${b.host}`);
      else if (b.expected && !answers.some((a) => a.data.toLowerCase().includes(b.expected!.toLowerCase()))) {
        problems.push(`Resolved [${answers.map((a) => a.data).join(", ")}], which does not contain “${b.expected}”`);
      }
      return c.json({ result: { ok: problems.length === 0, latencyMs, answers, error: problems.join("; ") || null } });
    } catch (e) {
      const refused = e instanceof UnsafeTarget || (e as { cause?: unknown }).cause instanceof UnsafeTarget;
      const msg = refused ? "refused: private or internal address" : String((e as Error).message);
      return c.json({ result: { ok: false, latencyMs: Date.now() - started, answers: [], error: msg } });
    }
  });

  /* ---------- multi-region Layer-4 TCP & TLS socket checks + Inbound Alert Webhooks ---------- */

  const toTcpApiSpec = (b: z.infer<typeof TcpCheckIn>): z.infer<typeof ApiCheckIn> => {
    const proto = b.tls ? "TLS" : "TCP";
    const label = b.name ?? `${proto} ${b.port} · ${b.host}`;
    const url = tcpProbeUrl({ host: b.host, port: b.port, tls: b.tls, send: b.send, banner: !!b.expect_banner });
    return {
      name: label,
      steps: [{
        name: `${proto} ${b.host}:${b.port}`,
        method: "GET",
        url,
        headers: {},
        body: null,
        expect_status: 200,
        contains: b.expect_banner || null,
        assertions: [],
        extract: {},
      }],
      interval_seconds: b.interval_seconds,
      timeout_ms: b.timeout_ms,
      max_latency_ms: b.max_latency_ms,
      component: b.component,
      regions: b.regions,
      policy_id: b.policy_id,
    };
  };

  app.post("/v1/orgs/:org/tcp", async (c) => {
    const { org } = await access(c, "admin");
    const b = TcpCheckIn.parse(await c.req.json());
    return c.json({ monitor: await saveApiCheck(org.id, toTcpApiSpec(b)) }, 201);
  });

  app.put("/v1/orgs/:org/tcp/:id", async (c) => {
    const { org } = await access(c, "admin");
    const b = TcpCheckIn.parse(await c.req.json());
    return c.json({ monitor: await saveApiCheck(org.id, toTcpApiSpec(b), uuid(c.req.param("id"))) });
  });

  app.post("/v1/orgs/:org/tcp/test", async (c) => {
    await access(c, "admin");
    const b = TcpCheckIn.pick({ host: true, port: true, tls: true, send: true, expect_banner: true, timeout_ms: true }).parse(await c.req.json());
    const started = Date.now();
    try {
      const r = await (d.request ?? guardedRequest)(
        tcpProbeUrl({ host: b.host, port: b.port, tls: b.tls, send: b.send, banner: !!b.expect_banner }),
        { method: "GET", timeoutMs: b.timeout_ms, guard: d.guard },
      );
      const latencyMs = r.ms ?? Date.now() - started;
      const banner = r.body === "connected" ? "" : r.body;
      const problems: string[] = [];
      if (b.expect_banner && !r.body.includes(b.expect_banner)) {
        problems.push(`Socket connected, but banner did not contain “${b.expect_banner}”`);
      }
      return c.json({ result: { ok: problems.length === 0, latencyMs, banner, tls: b.tls, error: problems.join("; ") || null } });
    } catch (e) {
      const refused = e instanceof UnsafeTarget || (e as { cause?: unknown }).cause instanceof UnsafeTarget;
      const msg = refused ? "refused: private or internal address" : String((e as Error).message);
      return c.json({ result: { ok: false, latencyMs: Date.now() - started, banner: "", tls: b.tls, error: msg } });
    }
  });

  app.post("/v1/orgs/:org/inbound", async (c) => {
    const { org } = await access(c, "admin");
    const b = InboundIn.parse(await c.req.json());
    await ownPolicy(org.id, b.policy_id);
    const token = randomToken(20);
    const webhookUrl = `${appUrl(c)}/hb/in/${token}?src=${b.provider}`;
    const m = (await db.query(
      `insert into monitors (org_id, name, url, kind, heartbeat_token, interval_seconds, grace_seconds, component, policy_id, regions, next_due_at)
       values ($1,$2,$3,'heartbeat',$4,3600,300,$5,$6,'{}',null) returning *`,
      [org.id, b.name, webhookUrl, token, b.component, b.policy_id],
    )).rows[0];
    return c.json({ monitor: shown(m, true), webhook_url: webhookUrl }, 201);
  });

  /* ---------- cURL parser, Monitors-as-Code export/sync & OpenAPI 3.x discovery ---------- */

  app.post("/v1/orgs/:org/curl/parse", async (c) => {
    await access(c, "viewer");
    const b = z.object({ command: z.string().trim().min(1).max(20_000) }).parse(await c.req.json());
    try {
      return c.json({ parsed: parseCurl(b.command) });
    } catch (e) {
      throw new AppError("VALIDATION", (e as Error).message);
    }
  });

  const PackMonitorIn = z.discriminatedUnion("kind", [
    MonitorIn.extend({ kind: z.literal("http") }),
    ApiCheckIn.extend({ kind: z.literal("api") }),
    DnsCheckIn.extend({ kind: z.literal("dns"), name: z.string().trim().min(1).max(120).optional() }),
    TcpCheckIn.extend({ kind: z.literal("tcp"), name: z.string().trim().min(1).max(120).optional() }),
    InboundIn.extend({ kind: z.literal("inbound") }),
    HeartbeatIn.extend({ kind: z.literal("heartbeat") }),
    ExpiryIn.extend({ kind: z.literal("tls") }),
    ExpiryIn.extend({ kind: z.literal("domain") }),
  ]);

  app.post("/v1/orgs/:org/monitors/sync", async (c) => {
    const { org } = await access(c, "admin", "monitors:write");
    const raw = await c.req.json();
    const dryRun = Boolean(raw?.dry_run);

    let specs: z.infer<typeof PackMonitorIn>[];
    if (raw?.openapi != null) {
      let specObj: Record<string, any>;
      try {
        specObj = typeof raw.openapi === "string" ? JSON.parse(raw.openapi) : raw.openapi;
      } catch {
        throw new AppError("VALIDATION", "OpenAPI input must be valid JSON");
      }
      const defaultRegions = z.array(z.enum(REGIONS)).min(1).max(10).default(["AFR", "WEUR"]).parse(raw.regions);
      const intervalSecs = z.number().int().min(30).max(86_400).default(60).parse(raw.interval_seconds);
      let discovered;
      try {
        discovered = discoverOpenApiMonitors(specObj, typeof raw.base_url === "string" ? raw.base_url : undefined);
      } catch (e) {
        throw new AppError("VALIDATION", (e as Error).message);
      }
      if (!discovered.length) throw new AppError("VALIDATION", "No non-parameterized GET or HEAD endpoints found in this OpenAPI spec");
      specs = discovered.map((ep) => ({
        kind: "http" as const,
        name: ep.name,
        url: ep.url,
        method: ep.method,
        expected_status: ep.expected_status,
        body_contains: null,
        max_latency_ms: null,
        interval_seconds: intervalSecs,
        timeout_ms: 10_000,
        component: ep.component,
        regions: defaultRegions,
        policy_id: null,
      }));
    } else {
      const parsed = z.object({ monitors: z.array(PackMonitorIn).min(1, "Provide at least 1 monitor").max(50, "At most 50 monitors per sync") }).parse(raw);
      specs = parsed.monitors;
    }

    if (dryRun) {
      return c.json({ dry_run: true, count: specs.length, monitors: specs });
    }

    let created = 0;
    let updated = 0;
    const synced: Record<string, unknown>[] = [];

    for (const item of specs) {
      const targetName =
        item.kind === "dns"
          ? (item.name ?? `DNS ${item.record_type} · ${item.host}`)
          : item.kind === "tcp"
          ? (item.name ?? `${item.tls ? "TLS" : "TCP"} ${item.port} · ${item.host}`)
          : item.kind === "tls" || item.kind === "domain"
          ? (item.name ?? item.host)
          : item.name;
      const existing = (await db.query("select id, kind from monitors where org_id=$1 and lower(name)=lower($2) limit 1", [org.id, targetName])).rows[0];

      if (item.kind === "http") {
        if (existing && existing.kind === "http") {
          const m = (await db.query(
            `update monitors set name=$2, url=$3, method=$4, expected_status=$5, body_contains=$6, max_latency_ms=$7, interval_seconds=$8, timeout_ms=$9, component=$10, regions=$11
             where id=$1 returning *`,
            [existing.id, item.name, item.url, item.method, item.expected_status, item.body_contains, item.max_latency_ms, item.interval_seconds, item.timeout_ms, item.component, item.regions],
          )).rows[0];
          await db.query("delete from monitor_regions where monitor_id=$1 and not (region = any($2::text[]))", [m.id, item.regions]);
          await db.query("insert into monitor_regions (monitor_id, org_id, region) select $1, $2, unnest($3::text[]) on conflict do nothing", [m.id, org.id, item.regions]);
          updated++;
          synced.push(shown(m));
        } else {
          const m = (await db.query(
            `insert into monitors (org_id, name, url, method, expected_status, body_contains, max_latency_ms, interval_seconds, timeout_ms, component, regions)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning *`,
            [org.id, item.name, item.url, item.method, item.expected_status, item.body_contains, item.max_latency_ms, item.interval_seconds, item.timeout_ms, item.component, item.regions],
          )).rows[0];
          await db.query("insert into monitor_regions (monitor_id, org_id, region) select $1, $2, unnest($3::text[]) on conflict do nothing", [m.id, org.id, item.regions]);
          created++;
          synced.push(shown(m));
        }
      } else if (item.kind === "api") {
        const out = await saveApiCheck(org.id, item, existing?.kind === "api" ? existing.id : undefined);
        if (existing?.kind === "api") updated++; else created++;
        synced.push(out);
      } else if (item.kind === "dns") {
        const spec = toDnsApiSpec(item);
        const out = await saveApiCheck(org.id, spec, existing?.kind === "api" ? existing.id : undefined);
        if (existing?.kind === "api") updated++; else created++;
        synced.push(out);
      } else if (item.kind === "tcp") {
        const spec = toTcpApiSpec(item);
        const out = await saveApiCheck(org.id, spec, existing?.kind === "api" ? existing.id : undefined);
        if (existing?.kind === "api") updated++; else created++;
        synced.push(out);
      } else if (item.kind === "inbound") {
        if (existing && existing.kind === "heartbeat") {
          const m = (await db.query("update monitors set component=$2 where id=$1 returning *", [existing.id, item.component])).rows[0];
          updated++;
          synced.push(shown(m, true));
        } else {
          const tok = randomToken(20);
          const wUrl = `${appUrl(c)}/hb/in/${tok}?src=${item.provider}`;
          const m = (await db.query(
            `insert into monitors (org_id, kind, name, url, heartbeat_token, interval_seconds, grace_seconds, next_due_at, component, regions)
             values ($1,'heartbeat',$2,$3,$4,3600,300,null,$5,'{}') returning *`,
            [org.id, item.name, wUrl, tok, item.component],
          )).rows[0];
          created++;
          synced.push(shown(m, true));
        }
      } else if (item.kind === "heartbeat") {
        if (existing && existing.kind === "heartbeat") {
          const m = (await db.query("update monitors set interval_seconds=$2, grace_seconds=$3, component=$4 where id=$1 returning *", [existing.id, item.every_seconds, item.grace_seconds, item.component])).rows[0];
          updated++;
          synced.push(shown(m));
        } else {
          const tok = randomToken(18);
          const due = new Date(Date.now() + (item.every_seconds + item.grace_seconds) * 1000);
          const m = (await db.query(
            `insert into monitors (org_id, kind, name, url, interval_seconds, grace_seconds, heartbeat_token, next_due_at, component, regions)
             values ($1,'heartbeat',$2,'heartbeat',$3,$4,$5,$6,$7,'{}') returning *`,
            [org.id, item.name, item.every_seconds, item.grace_seconds, tok, due, item.component],
          )).rows[0];
          created++;
          synced.push(shown(m));
        }
      } else if (item.kind === "tls" || item.kind === "domain") {
        const warn = item.warn_days ?? (item.kind === "tls" ? 14 : 30);
        if (existing && existing.kind === item.kind) {
          const m = (await db.query("update monitors set url=$2, warn_days=$3, component=$4 where id=$1 returning *", [existing.id, item.host, warn, item.component])).rows[0];
          updated++;
          synced.push(shown(m));
        } else {
          const m = (await db.query(
            `insert into monitors (org_id, kind, name, url, warn_days, next_due_at, component, regions)
             values ($1,$2,$3,$4,$5,now(),$6,'{}') returning *`,
            [org.id, item.kind, targetName, item.host, warn, item.component],
          )).rows[0];
          created++;
          synced.push(shown(m));
        }
      }
    }

    return c.json({ created, updated, total: synced.length, monitors: synced });
  });

  /** Inbound alert webhook receiver (Sentry, Grafana/Alertmanager, GitHub Actions, or generic JSON). */
  app.post("/hb/in/:token", async (c) => {
    const rawText = (await c.req.text()).slice(0, 65_536);
    let payloadObj: unknown = rawText;
    if (rawText.trim().startsWith("{") || rawText.trim().startsWith("[")) {
      try {
        payloadObj = JSON.parse(rawText);
      } catch {
        payloadObj = rawText;
      }
    }
    const norm = normalizeInboundAlert(payloadObj, c.req.query("src") ?? "generic");
    const out = await recordInboundAlert(db, c.req.param("token"), norm.ok, norm.summary);
    if (!out) return c.json({ ok: false, error: "Unknown inbound alert address" }, 404);
    return c.json({ ok: true, state: norm.ok ? "resolved" : "firing", provider: norm.provider, summary: norm.summary, event: out.event });
  });

  /** A scheduled job checking in. No sign-in: the address itself is the secret. /fail reports the job's own failure. */
  app.on(["GET", "POST", "HEAD"], "/hb/:token", async (c) => {
    const ok = await checkIn(db, c.req.param("token"), true, null);
    return ok ? c.text("ok\n") : c.text("No heartbeat at this address\n", 404);
  });
  app.on(["GET", "POST"], "/hb/:token/fail", async (c) => {
    const note = c.req.method === "POST" ? (await c.req.text()).slice(0, 500) : null;
    const ok = await checkIn(db, c.req.param("token"), false, note);
    return ok ? c.text("recorded\n") : c.text("No heartbeat at this address\n", 404);
  });

  /* ---------- postmortems ---------- */

  async function incidentNo(orgId: string, n: string | undefined) {
    const inc = (await db.query("select i.*, m.name monitor_name from incidents i join monitors m on m.id=i.monitor_id where i.org_id=$1 and i.number=$2", [orgId, Number(n) || 0])).rows[0];
    if (!inc) throw new AppError("NOT_FOUND");
    return inc;
  }

  app.get("/v1/orgs/:org/postmortems", async (c) => {
    const { org } = await access(c, "viewer");
    const rows = (await db.query(
      `select i.number, i.title, i.status, i.opened_at, i.resolved_at, p.published_at, p.updated_at, (p.id is not null) written, u.name author
       from incidents i left join postmortems p on p.incident_id=i.id left join users u on u.id=p.author
       where i.org_id=$1 order by i.opened_at desc limit 100`, [org.id])).rows;
    return c.json({ incidents: rows });
  });

  app.get("/v1/orgs/:org/incidents/:n/postmortem", async (c) => {
    const { org } = await access(c, "viewer");
    const inc = await incidentNo(org.id, c.req.param("n"));
    const p = (await db.query("select p.*, u.name author_name from postmortems p left join users u on u.id=p.author where p.incident_id=$1", [inc.id])).rows[0] ?? null;
    return c.json({ postmortem: p });
  });

  app.put("/v1/orgs/:org/incidents/:n/postmortem", async (c) => {
    const { org } = await access(c, "responder");
    const inc = await incidentNo(org.id, c.req.param("n"));
    const b = PostmortemIn.parse(await c.req.json());
    const p = (await db.query(
      `insert into postmortems (org_id, incident_id, summary, cause, went_well, actions, author) values ($1,$2,$3,$4,$5,$6,$7)
       on conflict (incident_id) do update set summary=excluded.summary, cause=excluded.cause, went_well=excluded.went_well, actions=excluded.actions, author=excluded.author, updated_at=now()
       returning *`, [org.id, inc.id, b.summary, b.cause, b.went_well, JSON.stringify(b.actions), user(c)])).rows[0];
    return c.json({ postmortem: p });
  });

  /** Published: sealed into the history, and shown on the public status page with the incident. */
  app.post("/v1/orgs/:org/incidents/:n/postmortem/publish", async (c) => {
    const { org } = await access(c, "responder");
    const inc = await incidentNo(org.id, c.req.param("n"));
    await tx(db, async (q) => {
      const p = (await q.query("update postmortems set published_at=now() where incident_id=$1 and summary <> '' returning *", [inc.id])).rows[0];
      if (!p) throw new AppError("VALIDATION", "Write what happened before publishing");
      await appendSeal(q, org.id, "postmortem.published", { incident: inc.number, summary: p.summary, cause: p.cause, actions: p.actions.length });
    });
    return c.json({ ok: true });
  });

  /* ---------- reports, and the uptime promised ---------- */

  app.get("/v1/orgs/:org/reports", async (c) => {
    const { org } = await access(c, "viewer");
    const today = new Date().toISOString().slice(0, 10);
    const from = day.safeParse(c.req.query("from")).data ?? `${today.slice(0, 8)}01`;
    const to = day.safeParse(c.req.query("to")).data ?? today;
    if (from > to || Date.parse(to) - Date.parse(from) > 92 * 86_400_000) throw new AppError("VALIDATION", "Choose up to 92 days");
    const uptime = (await db.query(
      `with daily as (
         select coalesce(m.component, m.name) comp, count(*) checks, count(*) filter (where r.ok) ok
         from check_results r join monitors m on m.id=r.monitor_id
         where m.org_id=$1 and r.checked_at >= $2::date and r.checked_at < $3::date + 1 group by 1
         union all
         select coalesce(m.component, m.name), sum(u.checks), sum(u.ok) from uptime_days u join monitors m on m.id=u.monitor_id
         where m.org_id=$1 and u.day between $2::date and $3::date group by 1
       )
       select comp, sum(checks)::int checks, round(100.0 * sum(ok) / nullif(sum(checks), 0), 3)::float uptime from daily group by comp order by comp`, [org.id, from, to])).rows;
    const down = (await db.query(
      `select coalesce(m.component, m.name) comp, count(*)::int incidents,
         round(sum(extract(epoch from (least(coalesce(i.resolved_at, now()), $3::date + 1) - greatest(i.opened_at, $2::date)))) / 60)::int down_minutes
       from incidents i join monitors m on m.id=i.monitor_id
       where i.org_id=$1 and i.opened_at < $3::date + 1 and coalesce(i.resolved_at, now()) > $2::date group by 1`, [org.id, from, to])).rows;
    const answering = (await db.query(
      `select count(*)::int incidents,
         round(percentile_cont(0.5) within group (order by extract(epoch from acknowledged_at - opened_at)))::int ack_seconds,
         round(percentile_cont(0.5) within group (order by extract(epoch from resolved_at - opened_at)))::int resolve_seconds
       from incidents where org_id=$1 and opened_at >= $2::date and opened_at < $3::date + 1`, [org.id, from, to])).rows[0];
    const target = Number((await db.query("select sla_target from orgs where id=$1", [org.id])).rows[0].sla_target);
    const by = new Map(down.map((d) => [d.comp, d]));
    const components = uptime.map((u) => ({ name: u.comp, uptime: u.uptime, checks: u.checks, incidents: by.get(u.comp)?.incidents ?? 0, down_minutes: by.get(u.comp)?.down_minutes ?? 0, met: u.uptime == null ? null : u.uptime >= target }));
    const windows = (await db.query(
      `select
         (count(*) filter (where checked_at > now() - interval '1 hour'))::int t1h,
         (count(*) filter (where not ok and checked_at > now() - interval '1 hour'))::int f1h,
         (count(*) filter (where checked_at > now() - interval '6 hours'))::int t6h,
         (count(*) filter (where not ok and checked_at > now() - interval '6 hours'))::int f6h,
         (count(*) filter (where checked_at > now() - interval '24 hours'))::int t24h,
         (count(*) filter (where not ok and checked_at > now() - interval '24 hours'))::int f24h,
         count(*)::int t30d,
         (count(*) filter (where not ok))::int f30d
       from check_results where org_id=$1 and checked_at > now() - interval '30 days'`,
      [org.id],
    )).rows[0];
    const sre_burn = computeSreBurn({
      slaTarget: target,
      total1h: windows.t1h,
      fail1h: windows.f1h,
      total6h: windows.t6h,
      fail6h: windows.f6h,
      total24h: windows.t24h,
      fail24h: windows.f24h,
      total30d: windows.t30d,
      fail30d: windows.f30d,
    });
    const seal_head = (await db.query("select seq, hash, at from seal_log where org_id=$1 order by seq desc limit 1", [org.id])).rows[0] ?? null;
    return c.json({ from, to, sla_target: target, components, answering, sre_burn, seal_head });
  });

  app.get("/v1/orgs/:org/settings", async (c) => {
    const { org } = await access(c, "viewer");
    return c.json({ sla_target: Number((await db.query("select sla_target from orgs where id=$1", [org.id])).rows[0].sla_target) });
  });

  app.patch("/v1/orgs/:org/settings", async (c) => {
    const { org } = await access(c, "admin");
    const b = z.object({ sla_target: z.number().min(90).max(100) }).parse(await c.req.json());
    await db.query("update orgs set sla_target=$2 where id=$1", [org.id, b.sla_target]);
    return c.json({ sla_target: b.sla_target });
  });

  /** Live workspace telemetry, plan limits, and resource consumption. */
  app.get("/v1/orgs/:org/usage", async (c) => {
    const { org } = await access(c, "viewer");
    const mons = (await db.query("select kind, url, paused from monitors where org_id=$1", [org.id])).rows;
    const byKind = { http: 0, api: 0, dns: 0, tcp: 0, inbound: 0, heartbeat: 0, tls: 0, domain: 0 };
    for (const m of mons) {
      if (dnsMeta(m.url)) byKind.dns++;
      else if (tcpMeta(m.url)) byKind.tcp++;
      else if (inboundMeta(m.url)) byKind.inbound++;
      else if (m.kind in byKind) byKind[m.kind as keyof typeof byKind]++;
    }
    const counts = (await db.query(
      `select
         (select count(*)::int from check_results where org_id=$1 and checked_at > now() - interval '24 hours') checks_24h,
         (select count(*)::int from check_results where org_id=$1 and checked_at > now() - interval '30 days') checks_30d,
         (select count(distinct region)::int from check_results where org_id=$1 and checked_at > now() - interval '24 hours' and region not in ('PING','WATCH','ALERT')) regions_active,
         (select count(*)::int from incidents where org_id=$1 and opened_at > now() - interval '30 days') incidents_30d,
         (select count(*)::int from incidents where org_id=$1 and status='open') incidents_open,
         (select count(*)::int from org_members where org_id=$1) members,
         (select count(*)::int from invitations where org_id=$1 and accepted_at is null and revoked_at is null and expires_at > now()) invites,
         (select count(*)::int from alert_channels where org_id=$1 and removed_at is null) channels,
         (select count(*)::int from deliveries where org_id=$1 and sent_at > now() - interval '30 days') deliveries_30d,
         (select count(*)::int from subscribers where org_id=$1 and confirmed_at is not null) subscribers_confirmed,
         (select count(*)::int from subscribers where org_id=$1 and confirmed_at is null) subscribers_pending,
         (select count(*)::int from subscriber_mail where org_id=$1 and status='sent' and sent_at > now() - interval '24 hours') subscriber_sent_24h,
         (select count(*)::int from seal_log where org_id=$1) seal_entries`,
      [org.id],
    )).rows[0];
    return c.json({
      monitors: { total: mons.length, active: mons.filter((m) => !m.paused).length, paused: mons.filter((m) => m.paused).length, by_kind: byKind },
      checks: { last_24h: counts.checks_24h, last_30d: counts.checks_30d, regions_active: counts.regions_active },
      incidents: { total_30d: counts.incidents_30d, open_now: counts.incidents_open },
      team: { members: counts.members, pending_invites: counts.invites },
      channels: { total: counts.channels, deliveries_30d: counts.deliveries_30d },
      subscribers: { confirmed: counts.subscribers_confirmed, pending: counts.subscribers_pending, sent_24h: counts.subscriber_sent_24h, daily_cap: DAILY_CAP, email_ready: !!d.sendEmail },
      seal: { entries: counts.seal_entries },
      plan: {
        tier: "workspace",
        name: "Workspace Edition",
        limits: { monitors: 50, interval_min_seconds: 30, members: 15, subscribers: 500, retention_days: 30, history_days: 365 },
      },
    });
  });

  /** Renders real alert and subscriber message payloads from this organisation's own monitors and status page. */
  app.post("/v1/orgs/:org/alert-preview", async (c) => {
    const { org } = await access(c, "viewer");
    const b = z.object({
      event: z.enum(["incident.opened", "escalation.2", "incident.resolved", "status.update", "maintenance.planned"]).default("incident.opened"),
      monitor_id: z.string().uuid().optional(),
    }).parse(await c.req.json());
    const mon = b.monitor_id
      ? (await db.query("select id, name, url, regions from monitors where id=$1 and org_id=$2", [b.monitor_id, org.id])).rows[0]
      : (await db.query("select id, name, url, regions from monitors where org_id=$1 order by created_at limit 1", [org.id])).rows[0];
    const page = await pageOf(db, org.id);
    const now = new Date();
    const openedAt = new Date(now.getTime() - 12 * 60_000).toISOString();
    const resolvedAt = b.event === "incident.resolved" ? now.toISOString() : null;
    const regions = mon?.regions?.length ? mon.regions : ["AFR", "WEUR"];
    const inc = {
      number: 42,
      title: `${mon?.name ?? "Checkout API"} answering 502`,
      status: b.event === "incident.resolved" ? "resolved" : "open",
      opened_at: openedAt,
      resolved_at: resolvedAt,
      acknowledged_at: null,
      regions,
      cause: { name: "Paystack", status: "degraded", description: "Elevated card settlement latency" },
      changed: [{ kind: "deploy", ref: "a8f31c2", description: "Adjust checkout timeout budget" }],
      monitor_name: mon?.name ?? "Checkout API",
      monitor_url: mon?.url ?? "https://api.example.com/health",
      org_slug: org.slug,
    };
    const baseUrl = appUrl(c);
    const links = {
      ack: b.event === "incident.resolved" ? null : `${baseUrl}/a/4201.${d.sealer.sign("ack:4201").slice(0, 24)}`,
      incident: `${baseUrl}/o/${org.slug}/incidents/42`,
    };
    const alertEvent = b.event === "status.update" || b.event === "maintenance.planned" ? "incident.opened" : b.event;
    const email = emailFor(alertEvent, inc, "oncall@yourcompany.com", links);
    const chat = chatText(alertEvent, inc, links);
    const webhookBodyObj = payload({ id: 4201, event: alertEvent }, inc, links);
    const webhookBody = JSON.stringify(webhookBodyObj, null, 2);
    const t = Math.floor(now.getTime() / 1000);
    const sig = signWebhook("whsec_preview_signing_secret", JSON.stringify(webhookBodyObj), t);
    const pageTitle = page?.title ?? org.name;
    const pageLink = `${baseUrl}/s/${page?.slug ?? org.slug}`;
    const subMsg = b.event === "maintenance.planned"
      ? messages.planned(pageTitle, { title: "Database primary upgrade", notice: "Reads continue normally; writes pause for ~90 seconds.", starts_at: new Date(now.getTime() + 3600_000), ends_at: new Date(now.getTime() + 5400_000) }, pageLink)
      : b.event === "incident.resolved"
      ? messages.resolved(pageTitle, `We're investigating elevated errors on ${inc.monitor_name}.`, `${pageLink}/incidents/42`)
      : messages.update(pageTitle, `We're investigating elevated errors on ${inc.monitor_name}. Engineers have been paged and are mitigating.`, `${pageLink}/incidents/42`);
    return c.json({
      email,
      slack: { text: chat },
      discord: { content: chat },
      telegram: { text: chat },
      webhook: {
        headers: { "content-type": "application/json", "beacon-delivery": "dlv_4201", "beacon-signature": sig },
        body: webhookBody,
      },
      subscriber_email: subMsg,
    });
  });

  /* ---------- the public status page ---------- */

  app.get("/status/:slug/summary.json", async (c) => {
    const page = (await db.query("select p.*, o.name org_name from status_pages p join orgs o on o.id=p.org_id where p.slug=$1 and p.public", [c.req.param("slug")])).rows[0];
    if (!page) throw new AppError("NOT_FOUND");
    const components = (await db.query(
      `with comps as (
         select coalesce(component, name) comp, bool_or(state = 'down') down from monitors where org_id = $1 and not paused group by 1
       ), daily as (
         select coalesce(m.component, m.name) comp, r.checked_at::date as day, count(*) as checks, count(*) filter (where r.ok) as ok
         from check_results r join monitors m on m.id = r.monitor_id
         where m.org_id = $1 and r.checked_at > now() - interval '90 days' group by 1, 2
         union all
         select coalesce(m.component, m.name), u.day, u.checks, u.ok from uptime_days u join monitors m on m.id = u.monitor_id
         where m.org_id = $1 and u.day > (now() - interval '90 days')::date
       )
       select c.comp as component, c.down,
         coalesce((select json_agg(json_build_object('day', x.day, 'uptime', x.up) order by x.day)
           from (select d.day, round(100.0 * sum(d.ok) / sum(d.checks), 3) as up from daily d where d.comp = c.comp group by d.day) x), '[]') as days
       from comps c order by 1`, [page.org_id])).rows;
    const open = (await db.query(
      `select i.number, i.opened_at, (select body from status_updates u where u.incident_id=i.id order by posted_at desc limit 1) latest_update
       from incidents i where i.org_id=$1 and i.status='open' order by i.opened_at`, [page.org_id])).rows;
    const head = (await db.query("select seq, hash from seal_log where org_id=$1 order by seq desc limit 1", [page.org_id])).rows[0] ?? null;
    const maintenance = (await db.query(
      `select title, notice, starts_at, ends_at, (now() between starts_at and ends_at) active from maintenance
       where org_id=$1 and cancelled_at is null and ends_at > now() and starts_at < now() + interval '7 days' order by starts_at`, [page.org_id])).rows;
    c.header("cache-control", "public, max-age=30");
    return c.json({ title: page.title, status: components.some((x) => x.down) ? "major_outage" : "operational", components: components.map((x) => ({ name: x.component, status: x.down ? "down" : "up", days: x.days })), open_incidents: open, maintenance, sealed: head, subscribe: !!d.sendEmail });
  });

  /** The whole sealed history, for anyone to verify. */
  app.get("/status/:slug/seal.json", async (c) => {
    const page = (await db.query("select org_id from status_pages where slug=$1 and public", [c.req.param("slug")])).rows[0];
    if (!page) throw new AppError("NOT_FOUND");
    c.header("cache-control", "public, max-age=30");
    // the public parts only: monitor names, errors and people's names stay private, and the chain still verifies
    return c.json({ entries: await readSeal(db, page.org_id, false) });
  });

  /* ---------- following a status page by email ---------- */

  const publicPage = async (slug: string) => {
    const page = (await db.query("select p.org_id, p.slug, p.title from status_pages p where p.slug=$1 and p.public", [slug])).rows[0];
    if (!page) throw new AppError("NOT_FOUND");
    return page as { org_id: string; slug: string; title: string };
  };
  const SAME = { ok: true, note: "If that address can receive email, a message to confirm is on its way. Nothing is sent until it's confirmed." };

  /** Always the same answer, so the form can't tell anyone who is subscribed. Asking again within 10 minutes sends nothing. */
  app.post("/status/:slug/subscribe", async (c) => {
    const page = await publicPage(c.req.param("slug"));
    const b = z.object({ email: z.string().trim().toLowerCase().email().max(200) }).parse(await c.req.json());
    if (!d.sendEmail) throw new AppError("VALIDATION", "This page can't send email updates yet");
    const token = randomToken(24);
    const row = (await db.query(
      `insert into subscribers (org_id, email, token_hash) values ($1,$2,$3)
       on conflict (org_id, email) do update set token_hash=excluded.token_hash, asked_at=now()
         where subscribers.confirmed_at is null and subscribers.asked_at < now() - interval '10 minutes'
       returning id`, [page.org_id, b.email, sha256Hex(token)])).rows[0];
    if (!row) return c.json(SAME, 202); // already confirmed, or asked a moment ago
    const asks = (await db.query("select count(*)::int n from subscribers where org_id=$1 and confirmed_at is null and asked_at > now() - interval '1 hour'", [page.org_id])).rows[0].n;
    if (asks > ASKS_PER_HOUR || (await usedToday(db)) > DAILY_CAP) {
      console.error("subscribe: limit reached, confirmation not sent", page.slug);
      return c.json(SAME, 202);
    }
    await later(c, mail({ to: b.email, subject: `Confirm email updates from ${page.title}`,
      text: `Someone, hopefully you, asked for email updates from ${page.title}'s status page.\n\nConfirm (one click):\n${appUrl(c)}/s/${page.slug}/confirm/${token}\n\nIf it wasn't you, ignore this. Nothing more will be sent.` }));
    return c.json(SAME, 202);
  });

  app.post("/status/:slug/confirm", async (c) => {
    const page = await publicPage(c.req.param("slug"));
    const b = z.object({ token: z.string().min(10).max(200) }).parse(await c.req.json());
    const s = (await db.query(
      "update subscribers set confirmed_at=coalesce(confirmed_at, now()) where org_id=$1 and token_hash=$2 and asked_at > now() - interval '7 days' returning email",
      [page.org_id, sha256Hex(b.token)])).rows[0];
    if (!s) throw new AppError("NOT_FOUND", "This link has expired or was replaced by a newer one. Ask for updates again from the status page.");
    return c.json({ ok: true, email: s.email, title: page.title });
  });

  /** One click, no sign-in: the link itself is signed. Unsubscribing removes the address entirely. */
  app.post("/status/:slug/unsubscribe", async (c) => {
    const page = await publicPage(c.req.param("slug"));
    const b = z.object({ token: z.string().min(10).max(200) }).parse(await c.req.json());
    const id = readUnsubscribe(d.sealer, b.token);
    if (!id) throw new AppError("NOT_FOUND", "This unsubscribe link isn't valid");
    await db.query("delete from subscribers where id=$1 and org_id=$2", [id, page.org_id]);
    return c.json({ ok: true, title: page.title });
  });

  app.get("/v1/orgs/:org/subscribers", async (c) => {
    const { org } = await access(c, "admin");
    const rows = (await db.query("select id, email, confirmed_at, created_at from subscribers where org_id=$1 order by confirmed_at is null, created_at desc limit 500", [org.id])).rows;
    const mailed = (await db.query(
      `select (count(*) filter (where status='sent' and sent_at > now() - interval '1 day'))::int sent_24h, (count(*) filter (where status='pending'))::int waiting,
         (count(*) filter (where status='failed'))::int failed from subscriber_mail where org_id=$1`, [org.id])).rows[0];
    return c.json({ subscribers: rows, confirmed: rows.filter((r) => r.confirmed_at).length, ...mailed, daily_cap: DAILY_CAP, can_send: !!d.sendEmail });
  });

  app.delete("/v1/orgs/:org/subscribers/:id", async (c) => {
    const { org } = await access(c, "admin");
    const r = await db.query("delete from subscribers where id=$1 and org_id=$2", [uuid(c.req.param("id")), org.id]);
    if (!r.rowCount) throw new AppError("NOT_FOUND");
    return c.json({ ok: true });
  });

  /** A small image for a README or a help centre: the page's status now. */
  app.get("/status/:slug/badge.svg", async (c) => {
    const page = (await db.query("select org_id from status_pages where slug=$1 and public", [c.req.param("slug")])).rows[0];
    if (!page) throw new AppError("NOT_FOUND");
    const down = (await db.query("select count(*)::int n from monitors where org_id=$1 and not paused and state='down'", [page.org_id])).rows[0].n;
    const [word, colour] = down ? ["down", "#c22a1c"] : ["operational", "#0b7a4b"];
    const w = 46 + word.length * 7;
    c.header("content-type", "image/svg+xml; charset=utf-8");
    c.header("cache-control", "public, max-age=60");
    return c.body(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="20" role="img" aria-label="status: ${word}"><title>status: ${word}</title><rect width="46" height="20" fill="#43484f"/><rect x="46" width="${w - 46}" height="20" fill="${colour}"/><g fill="#fff" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11"><text x="7" y="14">status</text><text x="52" y="14">${word}</text></g></svg>`);
  });

  /** Tamper-evident public RSS 2.0 & Atom 1.0 status feeds (for Slack /feed subscribe, Teams, and RSS readers). */
  app.get("/status/:slug/rss.xml", async (c) => {
    const page = await publicPage(c.req.param("slug"));
    const entries = await readSeal(db, page.org_id, false);
    c.header("content-type", "application/rss+xml; charset=utf-8");
    c.header("cache-control", "public, max-age=60");
    return c.body(renderStatusRss({ title: page.title, slug: page.slug, appUrl: appUrl(c), entries }));
  });

  app.get("/status/:slug/atom.xml", async (c) => {
    const page = await publicPage(c.req.param("slug"));
    const entries = await readSeal(db, page.org_id, false);
    c.header("content-type", "application/atom+xml; charset=utf-8");
    c.header("cache-control", "public, max-age=60");
    return c.body(renderStatusAtom({ title: page.title, slug: page.slug, appUrl: appUrl(c), entries }));
  });

  /** HMAC-signed zero-login RFC 5545 (.ics) On-Call Rota calendar subscription for Google/Apple/Outlook Calendar. */
  app.get("/status/:slug/rota/:id", async (c) => {
    const rawId = c.req.param("id").replace(/\.ics$/i, "");
    const scheduleId = uuid(rawId);
    const sig = c.req.query("sig") ?? "";
    const org = (await db.query("select id, name, slug from orgs where slug=$1", [c.req.param("slug")])).rows[0];
    if (!org) throw new AppError("NOT_FOUND");
    const expected = d.sealer.sign(`ics:${org.id}:${scheduleId}`).slice(0, 32);
    if (!sig || !sameText(sig, expected)) throw new AppError("NOT_FOUND");
    const s = (await db.query("select * from schedules where id=$1 and org_id=$2", [scheduleId, org.id])).rows[0];
    if (!s) throw new AppError("NOT_FOUND");
    const now = new Date();
    const overrides = (await db.query("select * from schedule_overrides where schedule_id=$1 and ends_at > now() - interval '1 day' order by starts_at", [s.id])).rows;
    const names = Object.fromEntries((await db.query("select u.id, u.name from org_members m join users u on u.id=m.user_id where m.org_id=$1", [org.id])).rows.map((u) => [u.id, u.name]));
    const shifts = upcoming(s, overrides, now, 30);
    c.header("content-type", "text/calendar; charset=utf-8");
    c.header("cache-control", "private, max-age=300");
    return c.body(renderIcsSchedule({ orgName: org.name, orgSlug: org.slug, scheduleId: s.id, scheduleName: s.name, shifts, names, now }));
  });

  return app;
}

const uuid = (s: string | undefined) => {
  if (!s || !/^[0-9a-f-]{36}$/i.test(s)) throw new AppError("NOT_FOUND");
  return s;
};
