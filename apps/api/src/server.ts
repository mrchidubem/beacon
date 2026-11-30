// The Node door: the API, plus the loops that run checks, send alerts and read dependencies.
// Any number of these can run at once: checks and deliveries are claimed with locks, so nothing runs twice.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { fanOut, sendDue } from "./alerts.js";
import { emailSender } from "./email.js";
import { createApp } from "./app.js";
import { runApiCheck, runCheck } from "./check.js";
import { pollDependencies } from "./dependencies.js";
import { claimDue, heartbeat, recordResult, rollUpAndExpire } from "./engine.js";
import { escalate } from "./escalation.js";
import { sendSubscriberMail } from "./subscribers.js";
import { expirySweep, heartbeatSweep } from "./watchers.js";
import { createPool, migrate, Sealer } from "./kernel.js";

const env = process.env;
const need = (k: string) => {
  const v = env[k];
  if (!v) throw new Error(`${k} is required`);
  return v;
};

const db = createPool(need("DATABASE_URL"));
const sealer = new Sealer(need("SECRET"));
// the regions this server checks itself; Cloudflare checkers do the others
const coreRegions = (env.CORE_REGIONS ?? "LOCAL").split(",").map((r) => r.trim()).filter(Boolean);
await migrate(db, fileURLToPath(new URL("../migrations", import.meta.url)));

const sendEmail = emailSender(env.RESEND_API_KEY, env.MAIL_FROM);

const appUrl = env.APP_URL ?? `http://localhost:${env.PORT ?? 8787}`;
// the World Book, when this machine built it (apps/api/scripts/book.mjs)
const bookDir = fileURLToPath(new URL("../../web/public/book-data/", import.meta.url));
const bookFile = async (name: string) => (existsSync(join(bookDir, name)) ? readFileSync(join(bookDir, name), "utf8") : null);
const app = createApp({ db, sealer, secureCookies: env.NODE_ENV === "production", probeToken: env.PROBE_TOKEN, sendEmail: env.RESEND_API_KEY ? sendEmail : undefined, appUrl, bookFile });
// BEACON_READONLY=on: a laptop copy reading the real database without Beacon's real encryption key. Signing in and
// out, and reading, work; every other change is refused, so nothing can be saved with the wrong key.
const readOnly = env.BEACON_READONLY === "on";
const ALLOWED_WRITES = new Set(["/v1/signin", "/v1/signout", "/v1/demo", "/v1/public/ping"]);
const fetchFor = readOnly
  ? (req: Request) => {
      const path = new URL(req.url).pathname;
      if (["GET", "HEAD", "OPTIONS"].includes(req.method) || ALLOWED_WRITES.has(path)) return app.fetch(req);
      return Response.json({ code: "READ_ONLY", status: 403, title: "Read only", detail: "This copy on your laptop only reads. Make changes on the live Beacon." }, { status: 403 });
    }
  : app.fetch;
if (readOnly) console.log("read only: sign in, sign out and reading work; every other change is refused");
const server = serve({ fetch: fetchFor, port: Number(env.PORT ?? 8787) }, (i) => console.log(`beacon api on :${i.port}, checking ${coreRegions.join(", ") || "no regions itself"}`));

/** Runs fn every ms, never overlapping itself, and never letting one failure stop the loop. */
// BEACON_BACKGROUND=off: serve pages and the API only. Used when a laptop copy reads the real database, so it can
// never send real alerts, run checks or touch queues alongside the real Beacon.
const background = env.BEACON_BACKGROUND !== "off";
if (!background) console.log("background work is off: no checks, alerts, emails or sweeps from this copy");
function every(ms: number, name: string, fn: () => Promise<unknown>) {
  if (!background) return;
  let busy = false;
  setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await fn();
    } catch (e) {
      console.error(name, e);
    } finally {
      busy = false;
    }
  }, ms).unref();
}

every(2000, "checks", async () => {
  for (const region of coreRegions) {
    await heartbeat(db, region, null);
    const due = await claimDue(db, region);
    await Promise.all(due.map(async (m) => recordResult(db, m.id, region,
      m.kind === "api" ? await runApiCheck(JSON.parse(sealer.unseal(m.steps_sealed)), m.timeout_ms, undefined, undefined, m.max_latency_ms) : await runCheck(m))));
  }
});
every(2000, "alerts", async () => {
  await escalate(db);
  await fanOut(db);
  await sendDue(db, { sendEmail, sealer, appUrl });
  if (env.RESEND_API_KEY) await sendSubscriberMail(db, { sendEmail, sealer, appUrl });
});
every(30_000, "dependencies", () => pollDependencies(db));
every(30_000, "watch", async () => {
  await heartbeatSweep(db);
  await expirySweep(db);
});
every(3_600_000, "retention", () => rollUpAndExpire(db));

// a clean stop (World 20, 20.9): stop taking requests, let in-flight ones finish, close the database, leave.
// A deadline makes sure a stuck connection can't keep it from stopping.
let stopping = false;
function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  console.log(`${signal}: stopping`);
  setTimeout(() => process.exit(1), 10_000).unref();
  server.close(() => {
    db.end().then(() => process.exit(0), () => process.exit(1));
  });
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
