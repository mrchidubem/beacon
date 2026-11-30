// Every request Beacon makes to an address a customer gave it goes through here.
// SSRF: private, loopback, link-local and other internal addresses are refused. The check happens in the
// connection's own DNS lookup, so the address that is checked is the address that is connected to, and it
// runs again on every redirect. Timings are measured as the evidence each alert carries.
import { lookup as dnsLookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import type { LookupFunction } from "node:net";
import tls from "node:tls";
import { AppError } from "./kernel.js";
import { tcpMeta } from "./suite.js";

const V4_BLOCKED: [string, number][] = [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
];
const v4num = (ip: string) => ip.split(".").reduce((n, p) => n * 256 + Number(p), 0);

/** True for any address a monitoring service must never reach on a customer's behalf. */
export function isPrivateAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const n = v4num(ip);
    return V4_BLOCKED.some(([base, bits]) => {
      const size = 2 ** (32 - bits);
      const b = v4num(base);
      return n >= b && n < b + size;
    });
  }
  if (net.isIPv6(ip)) {
    const a = ip.toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(a);
    if (mapped) return isPrivateAddress(mapped[1]!);
    return a === "::" || a === "::1" || /^f[cd]/.test(a) || /^fe[89ab]/.test(a) || a.startsWith("ff") || a.startsWith("2001:db8") || a.startsWith("64:ff9b");
  }
  return true; // not an address at all: refuse
}

export type Guard = { allowed: (ip: string) => boolean; lookup?: (host: string) => Promise<string> };
export const publicOnly: Guard = { allowed: (ip) => !isPrivateAddress(ip) };

function guardedLookup(guard: Guard): LookupFunction {
  return ((host: string, options: unknown, cb: (e: Error | null, address: string | { address: string; family: number }[], family?: number) => void) => {
    const done = (address: string) => {
      if (!guard.allowed(address)) return cb(new UnsafeTarget(address), "", 4);
      const family = net.isIPv6(address) ? 6 : 4;
      const all = typeof options === "object" && options !== null && (options as { all?: boolean }).all;
      if (all) cb(null, [{ address, family }]);
      else cb(null, address, family);
    };
    if (guard.lookup) guard.lookup(host).then(done, (e) => cb(e, "", 4));
    else dnsLookup(host, { verbatim: true }, (e, address) => (e ? cb(e, "", 4) : done(address)));
  }) as LookupFunction;
}

export class UnsafeTarget extends Error {
  constructor(readonly address: string) {
    super(`refused: ${address} is a private or internal address`);
  }
}

export type Timings = { dns: number; connect: number; tls: number; wait: number; download: number };
export type HttpOutcome = { status: number; headers: Record<string, string | string[] | undefined>; body: string; timings: Timings | null; ms: number; url: string };
export type RequestInit2 = { method?: string; headers?: Record<string, string>; body?: string; timeoutMs?: number; guard?: Guard; /** default 64 KB */ maxBytes?: number };
/** How Beacon reaches the outside world: Node's guarded http here, a guarded fetch on Workers (net-fetch.ts). */
export type Requester = (url: string, init?: RequestInit2) => Promise<HttpOutcome>;

async function tcpOnce(
  meta: { host: string; port: number; tls: boolean; send: string | null; banner: boolean },
  guard: Guard,
  timeoutMs: number,
  rawUrl: string,
): Promise<HttpOutcome> {
  if (meta.port === 25) throw new AppError("VALIDATION", "Port 25 (outbound SMTP) is not permitted");
  const started = performance.now();
  const ip = await new Promise<string>((resolve, reject) => {
    if (net.isIP(meta.host)) {
      if (!guard.allowed(meta.host)) return reject(new UnsafeTarget(meta.host));
      return resolve(meta.host);
    }
    if (guard.lookup) {
      guard.lookup(meta.host).then(
        (addr) => (guard.allowed(addr) ? resolve(addr) : reject(new UnsafeTarget(addr))),
        reject,
      );
    } else {
      dnsLookup(meta.host, { verbatim: true }, (err, addr) => {
        if (err) return reject(err);
        if (!guard.allowed(addr)) return reject(new UnsafeTarget(addr));
        resolve(addr);
      });
    }
  });
  const dnsMs = Math.round(performance.now() - started);
  const left = Math.max(800, timeoutMs - dnsMs);

  return new Promise<HttpOutcome>((resolve, reject) => {
    let settled = false;
    let bannerBuf = "";
    const finish = (okBody: string) => {
      if (settled) return;
      settled = true;
      sock.destroy();
      const total = Math.round(performance.now() - started);
      resolve({
        status: 200,
        headers: { "x-tcp": meta.tls ? "tls" : "tcp" },
        body: okBody || "connected",
        timings: { dns: dnsMs, connect: Math.max(0, total - dnsMs), tls: 0, wait: 0, download: 0 },
        ms: total,
        url: rawUrl,
      });
    };
    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      sock.destroy();
      reject(err);
    };

    const onReady = () => {
      if (meta.send) sock.write(meta.send);
      if (!meta.banner && !meta.send) return finish("connected");
      setTimeout(() => finish(bannerBuf.trim() || "connected"), Math.min(450, Math.max(150, left - 100))).unref?.();
    };

    const sock = meta.tls
      ? tls.connect({ host: ip, port: meta.port, servername: net.isIP(meta.host) ? undefined : meta.host, timeout: left }, onReady)
      : net.createConnection({ host: ip, port: meta.port, timeout: left }, onReady);

    sock.on("data", (chunk: Buffer) => {
      if (bannerBuf.length < 512) bannerBuf += chunk.toString("utf8").slice(0, 512 - bannerBuf.length);
      if (meta.banner || meta.send) finish(bannerBuf.trim() || "connected");
    });
    sock.on("timeout", () => fail(new Error(`no TCP answer within ${timeoutMs} ms`)));
    sock.on("error", fail);
  });
}

/** One request, following up to 5 redirects, each one checked again. Reads at most 64 KB of the body. */
export const guardedRequest: Requester = async (url, init = {}) => {
  const guard = init.guard ?? publicOnly;
  const tcp = tcpMeta(url);
  if (tcp) return tcpOnce(tcp, guard, init.timeoutMs ?? 10_000, url);
  let target = new URL(url);
  const started = performance.now();
  for (let hop = 0; hop <= 5; hop++) {
    if (target.protocol !== "http:" && target.protocol !== "https:") throw new AppError("VALIDATION", "Only http and https addresses can be checked");
    if (target.username || target.password) throw new AppError("VALIDATION", "Put credentials in headers, not in the address");
    const host = target.hostname.replace(/^\[|\]$/g, "");
    // an address written as an IP never goes through DNS, so it is checked here
    if (net.isIP(host) && !guard.allowed(host)) throw new UnsafeTarget(host);
    const out = await once(target, init, guard, Math.max(1000, (init.timeoutMs ?? 10_000) - (performance.now() - started)));
    if (out.status >= 300 && out.status < 400 && out.headers.location && init.method !== "POST") {
      target = new URL(String(out.headers.location), target);
      continue;
    }
    return { ...out, ms: Math.round(performance.now() - started), url: target.toString() };
  }
  throw new AppError("VALIDATION", "Too many redirects");
};

function once(target: URL, init: { method?: string; headers?: Record<string, string>; body?: string; maxBytes?: number }, guard: Guard, timeoutMs: number) {
  return new Promise<Omit<HttpOutcome, "ms" | "url">>((resolve, reject) => {
    const t0 = performance.now();
    const marks = { dns: 0, connect: 0, tls: 0, first: 0 };
    const lib = target.protocol === "https:" ? https : http;
    const req = lib.request(
      target,
      {
        method: init.method ?? "GET",
        headers: { "user-agent": "Beacon/0.1 (+https://beacon.dev/bot)", accept: "*/*", ...init.headers },
        lookup: guardedLookup(guard),
        agent: false,
        timeout: timeoutMs,
      },
      (res) => {
        marks.first = performance.now();
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (c: Buffer) => {
          if (size < (init.maxBytes ?? 65_536)) chunks.push(c);
          size += c.length;
        });
        res.on("end", () => {
          const end = performance.now();
          const at = (v: number, prev: number) => Math.max(0, Math.round(v ? v - prev : 0));
          const dnsEnd = marks.dns || t0;
          const conEnd = marks.connect || dnsEnd;
          const tlsEnd = marks.tls || conEnd;
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString("utf8").slice(0, init.maxBytes ?? 65_536),
            timings: { dns: at(marks.dns, t0), connect: at(marks.connect, dnsEnd), tls: at(marks.tls, conEnd), wait: at(marks.first, tlsEnd), download: at(end, marks.first) },
          });
        });
        res.on("error", reject);
      },
    );
    req.on("socket", (s) => {
      s.on("lookup", () => (marks.dns = performance.now()));
      s.on("connect", () => (marks.connect = performance.now()));
      s.on("secureConnect", () => (marks.tls = performance.now()));
    });
    req.on("timeout", () => req.destroy(new Error(`no answer within ${timeoutMs} ms`)));
    req.on("error", reject);
    if (init.body) req.write(init.body);
    req.end();
  });
}
