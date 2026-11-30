// What one regional checker does, with no Cloudflare in it, so it can be tested anywhere:
// ask the core for the checks due in its region, run each one safely, report the results and the city it ran in.
import { readLimited, runSteps, type Step } from "../../api/src/steps";

export type Check = { monitor_id: string; url: string; method: string; expected_status: number; body_contains: string | null; max_latency_ms: number | null; timeout_ms: number; /** a multi-step API check */ steps?: Step[] };
export type Result = { monitor_id: string; ok: boolean; statusCode: number | null; latencyMs: number; error: string | null; failed: string[] };
export type Edges = {
  fetch: typeof fetch;
  /** Every address a name resolves to (Cloudflare's DNS over HTTPS in production). */
  resolve: (host: string) => Promise<string[]>;
  now: () => number;
  /** Optional Layer-4 TCP/TLS socket probe (cloudflare:sockets in production). */
  tcp?: (opts: { host: string; port: number; tls: boolean; send: string | null; banner: boolean; timeoutMs: number }) => Promise<{ banner: string }>;
};

/* ---------- SSRF: the same rules as the core ---------- */

const V4_BLOCKED: [string, number][] = [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
];
const v4num = (ip: string) => ip.split(".").reduce((n, p) => n * 256 + Number(p), 0);
const isV4 = (s: string) => /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(s) && s.split(".").every((p) => Number(p) <= 255);

export function isPrivateAddress(ip: string): boolean {
  if (isV4(ip)) {
    const n = v4num(ip);
    return V4_BLOCKED.some(([base, bits]) => n >= v4num(base) && n < v4num(base) + 2 ** (32 - bits));
  }
  const a = ip.toLowerCase();
  if (a.includes(":")) {
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(a);
    if (mapped) return isPrivateAddress(mapped[1]!);
    return a === "::" || a === "::1" || /^f[cd]/.test(a) || /^fe[89ab]/.test(a) || a.startsWith("ff") || a.startsWith("2001:db8") || a.startsWith("64:ff9b");
  }
  return true;
}

export class Refused extends Error {}

/** One request, following up to 5 redirects; every hop's name is resolved and every address checked first. */
export async function guardedFetch(url: string, init: { method: string; timeoutMs: number; headers?: Record<string, string>; body?: string }, e: Edges) {
  let target = new URL(url);
  const started = e.now();
  if (target.hostname === "tcp.beacon.internal") {
    const q = target.searchParams;
    const host = (q.get("host") ?? "").trim().toLowerCase().replace(/^\[|\]$/g, "");
    const port = Number(q.get("port"));
    const tls = q.get("tls") === "1";
    const send = q.get("send") || null;
    const banner = q.get("banner") === "1";
    if (!host || !Number.isInteger(port) || port < 1 || port > 65535 || port === 25) throw new Refused("invalid or restricted TCP port");
    const addresses = isV4(host) || host.includes(":") ? [host] : await e.resolve(host);
    if (!addresses.length) throw new Error(`${host} doesn't resolve`);
    const bad = addresses.find(isPrivateAddress);
    if (bad) throw new Refused(`refused: ${bad} is a private or internal address`);
    if (!e.tcp) throw new Error("TCP socket probing unavailable in this probe environment");
    const out = await e.tcp({ host, port, tls, send, banner, timeoutMs: init.timeoutMs });
    return { status: 200, body: out.banner || "connected", ms: Math.round(e.now() - started), headers: { "x-tcp": tls ? "tls" : "tcp" } };
  }
  for (let hop = 0; hop <= 5; hop++) {
    if (target.protocol !== "http:" && target.protocol !== "https:") throw new Refused("only http and https");
    if (target.username || target.password) throw new Refused("credentials in the address");
    const host = target.hostname.replace(/^\[|\]$/g, "");
    const addresses = isV4(host) || host.includes(":") ? [host] : await e.resolve(host);
    if (!addresses.length) throw new Error(`${host} doesn't resolve`);
    const bad = addresses.find(isPrivateAddress);
    if (bad) throw new Refused(`refused: ${bad} is a private or internal address`);
    const left = Math.max(1000, init.timeoutMs - (e.now() - started));
    const res = await e.fetch(target.toString(), { method: init.method, redirect: "manual", signal: AbortSignal.timeout(left), headers: { "user-agent": "Beacon/0.1 (+https://beacon.dev/bot)", ...init.headers }, body: init.body });
    const location = res.headers.get("location");
    // a request that sends something isn't repeated somewhere else; its redirect is the answer
    if (res.status >= 300 && res.status < 400 && location && (init.method === "GET" || init.method === "HEAD")) {
      target = new URL(location, target);
      continue;
    }
    const body = await readLimited(res, 65_536);
    const headers: Record<string, string> = {};
    res.headers.forEach((v, k) => (headers[k.toLowerCase()] = v));
    return { status: res.status, body, ms: Math.round(e.now() - started), headers };
  }
  throw new Refused("too many redirects");
}

export async function runCheck(c: Check, e: Edges): Promise<Result> {
  const started = e.now();
  if (c.steps?.length) {
    const r = await runSteps(c.steps, (url, init) => guardedFetch(url, init, e), c.timeout_ms, e.now);
    if (r.ok && c.max_latency_ms && r.latencyMs > c.max_latency_ms) {
      const why = `all steps took ${r.latencyMs} ms, the limit is ${c.max_latency_ms} ms`;
      return { monitor_id: c.monitor_id, ok: false, statusCode: r.statusCode, latencyMs: r.latencyMs, error: why, failed: [why] };
    }
    return { monitor_id: c.monitor_id, ok: r.ok, statusCode: r.statusCode, latencyMs: r.latencyMs, error: r.error?.slice(0, 500) ?? null, failed: r.failed.map((f) => f.slice(0, 300)) };
  }
  try {
    const r = await guardedFetch(c.url, { method: c.method, timeoutMs: c.timeout_ms }, e);
    const failed: string[] = [];
    if (r.status !== c.expected_status) failed.push(`status was ${r.status}, expected ${c.expected_status}`);
    if (c.body_contains && !r.body.includes(c.body_contains)) failed.push(`the response doesn't contain “${c.body_contains}”`);
    if (c.max_latency_ms && r.ms > c.max_latency_ms) failed.push(`took ${r.ms} ms, the limit is ${c.max_latency_ms} ms`);
    return { monitor_id: c.monitor_id, ok: !failed.length, statusCode: r.status, latencyMs: r.ms, error: failed.join("; ") || null, failed };
  } catch (err) {
    const message = err instanceof Refused ? err.message : err instanceof Error && err.name === "TimeoutError" ? `no answer within ${c.timeout_ms} ms` : `${String((err as Error).message ?? err).slice(0, 60)} @ ${String((err as Error).stack ?? "").split(/\n/).slice(1, 4).join(" < ").replace(/\s+/g, " ")}`;
    return { monitor_id: c.monitor_id, ok: false, statusCode: null, latencyMs: Math.round(e.now() - started), error: message.slice(0, 500), failed: [message.slice(0, 300)] };
  }
}

/** One round: claim, check, report. `coreFetch` reaches the core (a service binding on Cloudflare). */
export async function tick(cfg: { core: string; token: string; region: string; colo: string | null }, e: Edges, coreFetch: typeof fetch = e.fetch) {
  const headers = { authorization: `Bearer ${cfg.token}`, "content-type": "application/json" };
  const claim = await coreFetch(`${cfg.core}/v1/probe/claim`, { method: "POST", headers, body: JSON.stringify({ region: cfg.region, colo: cfg.colo }) });
  if (!claim.ok) throw new Error(`claim answered ${claim.status}`);
  const { checks } = (await claim.json()) as { checks: Check[] };
  if (!checks.length) return 0;
  const results = await Promise.all(checks.map((c) => runCheck(c, e)));
  const sent = await coreFetch(`${cfg.core}/v1/probe/results`, { method: "POST", headers, body: JSON.stringify({ region: cfg.region, colo: cfg.colo, results }) });
  if (!sent.ok) throw new Error(`results answered ${sent.status}`);
  return checks.length;
}

/** Cloudflare's DNS over HTTPS: every A and AAAA answer for a name. */
export async function dohResolve(host: string, f: typeof fetch): Promise<string[]> {
  const ask = async (type: "A" | "AAAA") => {
    const r = await f(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`, { headers: { accept: "application/dns-json" } });
    const j = (await r.json()) as { Answer?: { type: number; data: string }[] };
    return (j.Answer ?? []).filter((a) => a.type === 1 || a.type === 28).map((a) => a.data);
  };
  return [...(await ask("A")), ...(await ask("AAAA"))];
}

/** The three-letter city code of the Cloudflare data centre this code is running in. */
export async function whereAmI(f: typeof fetch): Promise<string | null> {
  try {
    const t = await (await f("https://www.cloudflare.com/cdn-cgi/trace")).text();
    return /^colo=([A-Z]{3})$/m.exec(t)?.[1] ?? null;
  } catch {
    return null;
  }
}
