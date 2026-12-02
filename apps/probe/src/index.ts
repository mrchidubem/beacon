// The Cloudflare door for the regional checkers. One Durable Object per region, created with a location hint so
// Cloudflare places it in that region; each one wakes itself every 30 seconds to claim and run its checks.
// A cron every minute makes sure every region's object exists and is awake.
import { connect } from "cloudflare:sockets";
import { DurableObject } from "cloudflare:workers";
import { dohResolve, tick, whereAmI } from "./logic";

async function workerTcp(opts: { host: string; port: number; tls: boolean; send: string | null; banner: boolean; timeoutMs: number }) {
  const fallbackHead = async () => {
    const scheme = opts.tls || opts.port === 443 ? "https" : "http";
    const portPart = (scheme === "https" && opts.port === 443) || (scheme === "http" && opts.port === 80) ? "" : `:${opts.port}`;
    const res = await fetch(`${scheme}://${opts.host}${portPart}/`, {
      method: "HEAD",
      redirect: "manual",
      signal: AbortSignal.timeout(opts.timeoutMs),
    });
    return { banner: `HTTP/${res.status} (${res.headers.get("server") ?? "tls-ok"})` };
  };

  if (opts.port === 80 || opts.port === 443) {
    return fallbackHead();
  }

  const sock = connect({ hostname: opts.host, port: opts.port }, { secureTransport: opts.tls ? "on" : "off", allowHalfOpen: false });
  try {
    await Promise.race([
      sock.opened,
      new Promise((_, rej) => setTimeout(() => rej(new Error(`no TCP answer within ${opts.timeoutMs} ms`)), opts.timeoutMs)),
    ]);
    if (opts.send) {
      const writer = sock.writable.getWriter();
      await writer.write(new TextEncoder().encode(opts.send));
      writer.releaseLock();
    }
    let banner = "";
    if (opts.banner || opts.send) {
      const reader = sock.readable.getReader();
      const got = await Promise.race([
        reader.read(),
        new Promise<{ value?: Uint8Array }>((res) => setTimeout(() => res({}), 650)),
      ]);
      if (got?.value) banner = new TextDecoder().decode(got.value.subarray(0, 512)).trim();
      reader.releaseLock();
    }
    return { banner: banner || "connected" };
  } catch (err) {
    if (String((err as Error)?.message ?? "").includes("consider using fetch")) {
      return fallbackHead();
    }
    throw err;
  } finally {
    await sock.close().catch(() => {});
  }
}

// CORE is a service binding: Cloudflare doesn't let one worker call another on the same account by its public address
type Env = { CORE_URL: string; PROBE_TOKEN: string; REGIONS: string; PAUSED?: string; PROBE: DurableObjectNamespace<Probe>; CORE: Fetcher };

// Beacon's region codes → Cloudflare location hints
const HINT: Record<string, DurableObjectLocationHint> = { AFR: "afr", WEUR: "weur", EEUR: "eeur", ENAM: "enam", WNAM: "wnam", SAM: "sam", APAC: "apac", OC: "oc", ME: "me" };
// every 30 s: a failure still asks the other regions to check at once, and a day stays well inside the free plan
const EVERY_MS = 30_000;

export class Probe extends DurableObject<Env> {
  async start(region: string) {
    await this.ctx.storage.put("region", region);
    if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + 1000);
  }

  async alarm() {
    // PAUSED="1": the checker stops and does not wake again, so Beacon's database gets no claims
    if (this.env.PAUSED === "1") return;
    const region = await this.ctx.storage.get<string>("region");
    const run = { at: new Date().toISOString(), ok: false, checks: 0, colo: null as string | null, error: null as string | null };
    try {
      if (region) {
        const colo = (await this.ctx.storage.get<string>("colo")) ?? (await whereAmI(fetch));
        if (colo) await this.ctx.storage.put("colo", colo);
        run.colo = colo;
        run.checks = await tick(
          { core: this.env.CORE_URL, token: this.env.PROBE_TOKEN, region, colo },
          { fetch: (input, init) => fetch(input, init), resolve: (h) => dohResolve(h, fetch), now: () => Date.now(), tcp: workerTcp },
          ((url: string, init?: RequestInit) => this.env.CORE.fetch(url, init)) as typeof fetch,
        );
        run.ok = true;
      }
    } catch (e) {
      run.error = String((e as Error).message).slice(0, 200);
      console.error(region, run.error);
    } finally {
      await this.ctx.storage.put("last", run);
      await this.ctx.storage.setAlarm(Date.now() + EVERY_MS);
    }
  }

  /** Requests into this object: /start?region= wakes it, /health reports its last run. */
  async fetch(request: Request) {
    const url = new URL(request.url);
    if (url.pathname === "/start") {
      await this.start(url.searchParams.get("region") ?? "");
      return Response.json({ started: true });
    }
    return Response.json(await this.health());
  }

  /** The last run of this region's checker: when, where, how many checks, and the error if it failed. */
  async health() {
    return { region: await this.ctx.storage.get<string>("region"), alarm: await this.ctx.storage.getAlarm(), last: await this.ctx.storage.get("last") };
  }
}

async function startAll(env: Env) {
  const started: string[] = [];
  for (const region of env.REGIONS.split(",").map((r) => r.trim()).filter((r) => HINT[r])) {
    const stub = env.PROBE.get(env.PROBE.idFromName(region), { locationHint: HINT[region] });
    await stub.fetch(`https://probe/start?region=${region}`);
    started.push(region);
  }
  return started;
}

export default {
  async scheduled(_event: ScheduledController, env: Env) {
    if (env.PAUSED === "1") return;
    await startAll(env);
  },
  /** POST /start with the checkers' token wakes every region now, without waiting for the minute's trigger. */
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname === "/start" && request.headers.get("authorization") === `Bearer ${env.PROBE_TOKEN}`) {
      return Response.json({ started: await startAll(env) });
    }
    // GET /health: each region's last run, for Beacon's own status page. No secrets in it.
    if (url.pathname === "/health") {
      const regions = env.REGIONS.split(",").map((r) => r.trim()).filter((r) => HINT[r]);
      return Response.json(await Promise.all(regions.map(async (r) => {
        try {
          return await (await env.PROBE.get(env.PROBE.idFromName(r), { locationHint: HINT[r] }).fetch("https://probe/health")).json();
        } catch (e) {
          return { region: r, error: String((e as Error).message).slice(0, 300) };
        }
      })));
    }
    return new Response("Beacon's regional checker. Nothing to see here.", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
