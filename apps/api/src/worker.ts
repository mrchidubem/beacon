// The Cloudflare door. The same app and rules as server.ts; only the edges differ:
// Postgres through Hyperdrive (a pool per request), fetch with Cloudflare's DNS for outside requests, and a
// cron every minute instead of the Node loops. Checks themselves come from the regional checkers (apps/probe).
import { AsyncLocalStorage } from "node:async_hooks";
import { fanOut, sendDue } from "./alerts.js";
import { sendSubscriberMail } from "./subscribers.js";
import { type Hashers, useHashers } from "./argon2-do.js";
import { createApp } from "./app.js";
import { pollDependencies } from "./dependencies.js";
import { emailSender } from "./email.js";
import { rollUpAndExpire } from "./engine.js";
import { escalate } from "./escalation.js";
import { expirySweep, heartbeatSweep } from "./watchers.js";
import { createPool, type Db, Sealer } from "./kernel.js";
import { fetchRequest } from "./net-fetch.js";

export { Hasher } from "./hasher.js";

type Env = { CF_VERSION_METADATA?: { id: string }; ASSETS: { fetch: (r: Request) => Promise<Response> }; HYPERDRIVE: { connectionString: string }; HASHER: Hashers; SECRET: string; PROBE_TOKEN: string; RESEND_API_KEY?: string; MAIL_FROM?: string; APP_URL?: string };
type Ctx = { waitUntil(p: Promise<unknown>): void };

// Workers can't share a connection between requests: each event gets its own pool, reached through this proxy
const pools = new AsyncLocalStorage<Db>();
const db = {
  query: (...a: unknown[]) => (pools.getStore() as unknown as { query: (...x: unknown[]) => unknown }).query(...a),
  connect: () => pools.getStore()!.connect(),
} as unknown as Db;

let booted: { app: ReturnType<typeof createApp>; alerts: () => Promise<void>; env: Env } | undefined;
function boot(env: Env) {
  if (booted) return booted;
  useHashers(env.HASHER);
  const sealer = new Sealer(env.SECRET);
  const sendEmail = emailSender(env.RESEND_API_KEY, env.MAIL_FROM);
  const appUrl = env.APP_URL;
  // escalation steps that are due, then every event's deliveries, then sending
  const alerts = async () => {
    await escalate(db);
    await fanOut(db);
    await sendDue(db, { sendEmail, sealer, request: fetchRequest, appUrl });
    if (env.RESEND_API_KEY) await sendSubscriberMail(db, { sendEmail, sealer, appUrl });
  };
  // the World Book's files sit with the web app's, behind the worker: run_worker_first keeps them from being served directly
  const bookFile = async (name: string) => {
    const r = await env.ASSETS.fetch(new Request(`https://assets.local/book-data/${name}`));
    const text = r.ok && (r.headers.get("content-type") ?? "").includes("json") ? await r.text() : null;
    return text?.startsWith("{") ? text : null;
  };
  const app = createApp({ db, sealer, secureCookies: true, probeToken: env.PROBE_TOKEN, request: fetchRequest, sendEmail: env.RESEND_API_KEY ? sendEmail : undefined, appUrl, bookFile, version: env.CF_VERSION_METADATA?.id });
  booted = { app, alerts, env };
  return booted;
}

function withPool<T>(env: Env, ctx: Ctx, fn: (later: (p: Promise<unknown>) => void) => Promise<T>) {
  const pool = createPool(env.HYPERDRIVE.connectionString, 5);
  const after: Promise<unknown>[] = [];
  return pools.run(pool, async () => {
    try {
      return await fn((p) => after.push(p));
    } finally {
      ctx.waitUntil(Promise.allSettled(after).finally(() => pool.end()));
    }
  });
}

// The public status data is what an outage sends crowds to. Each copy of the worker keeps the answer for 10 seconds
// and shares one database read among everyone asking at the same moment. (Cloudflare's own cache doesn't work on a
// workers.dev address, so this lives in memory.)
const PUBLIC = /^\/status\/[^/]+\/(summary\.json|seal\.json|badge\.svg)$/;
const KEEP_MS = 10_000;
type Kept = { status: number; headers: [string, string][]; body: ArrayBuffer };
const kept = new Map<string, { until: number; got: Promise<Kept> }>();

export default {
  async fetch(request: Request, env: Env, ctx: Ctx) {
    const url = new URL(request.url);
    // only anonymous readers share the copy: someone signed in (the team that just posted an update or planned
    // maintenance) always sees the page fresh, never their own change 10 seconds late
    const signedIn = (request.headers.get("cookie") ?? "").includes("beacon_session=");
    if (request.method === "GET" && PUBLIC.test(url.pathname) && !signedIn) {
      const key = url.pathname;
      let k = kept.get(key);
      if (!k || k.until < Date.now()) {
        if (kept.size > 500) kept.clear();
        const { app } = boot(env);
        const got = withPool(env, ctx, async () => {
          const r = await app.fetch(new Request(url.toString(), { method: "GET" }), env, ctx as never);
          return { status: r.status, headers: [...r.headers], body: await r.arrayBuffer() };
        });
        k = { until: Date.now() + KEEP_MS, got };
        kept.set(key, k);
        got.then((x) => x.status !== 200 && kept.get(key) === k && kept.delete(key), () => kept.get(key) === k && kept.delete(key));
      }
      const x = await k.got;
      return new Response(x.body.slice(0), { status: x.status, headers: x.headers });
    }
    const { app, alerts } = boot(env);
    return withPool(env, ctx, async (later) => {
      // the execution context lets a route finish work (an email) after the answer has gone
      const response = await app.fetch(request, env, ctx as never);
      const reqPath = new URL(request.url).pathname;
      // an incident opened by regional results or an inbound alert webhook is dispatched now, not at the next minute
      if (request.method === "POST" && (reqPath === "/v1/probe/results" || reqPath.startsWith("/hb/"))) {
        later(alerts().catch((e) => console.error("alerts", e)));
      }
      return response;
    });
  },

  scheduled(event: { scheduledTime: number }, env: Env, ctx: Ctx) {
    const { alerts } = boot(env);
    const at = new Date(event.scheduledTime);
    ctx.waitUntil(
      withPool(env, ctx, async () => {
        for (const [name, job] of [
          ["heartbeats", () => heartbeatSweep(db)],
          ["expiry", () => expirySweep(db, fetchRequest)],
          ["alerts", alerts],
          ["dependencies", () => pollDependencies(db, undefined, 120, fetchRequest)],
          ...(at.getUTCMinutes() === 7 ? [["retention", () => rollUpAndExpire(db)] as const] : []),
        ] as const) {
          try {
            await job();
          } catch (e) {
            console.error(name, e);
          }
        }
      }),
    );
  },
};
