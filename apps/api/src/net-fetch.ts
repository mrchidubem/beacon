// The Workers way to reach a customer's address: fetch, with the same SSRF rules as net.ts. Every name is
// resolved through Cloudflare's DNS over HTTPS and every answer checked before the request, again on each
// redirect. Workers can't report DNS, TLS and wait times separately, so timings are left out, not invented.
import { connect } from "cloudflare:sockets";
import { type HttpOutcome, isPrivateAddress, publicOnly, type Requester, UnsafeTarget } from "./net.js";
import { readLimited } from "./steps.js";
import { tcpMeta } from "./suite.js";

const isIp = (h: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(":");

async function resolve(host: string): Promise<string[]> {
  const ask = async (type: "A" | "AAAA") => {
    const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`, { headers: { accept: "application/dns-json" } });
    const j = (await r.json()) as { Answer?: { type: number; data: string }[] };
    return (j.Answer ?? []).filter((a) => a.type === 1 || a.type === 28).map((a) => a.data);
  };
  return [...(await ask("A")), ...(await ask("AAAA"))];
}

export const fetchRequest: Requester = async (url, init = {}) => {
  const guard = init.guard ?? publicOnly;
  const tcp = tcpMeta(url);
  if (tcp) {
    if (tcp.port === 25) throw new Error("Port 25 (outbound SMTP) is not permitted");
    const started = Date.now();
    const addresses = isIp(tcp.host) ? [tcp.host] : guard.lookup ? [await guard.lookup(tcp.host)] : await resolve(tcp.host);
    if (!addresses.length) throw new Error(`${tcp.host} doesn't resolve`);
    const bad = addresses.find((a) => !guard.allowed(a) || (guard === publicOnly && isPrivateAddress(a)));
    if (bad) throw new UnsafeTarget(bad);

    const timeoutMs = init.timeoutMs ?? 10_000;
    const fallbackHead = async () => {
      const scheme = tcp.tls || tcp.port === 443 ? "https" : "http";
      const portPart = (scheme === "https" && tcp.port === 443) || (scheme === "http" && tcp.port === 80) ? "" : `:${tcp.port}`;
      const res = await fetch(`${scheme}://${tcp.host}${portPart}/`, {
        method: "HEAD",
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
      });
      return {
        status: 200,
        headers: { "x-tcp": tcp.tls || tcp.port === 443 ? "tls" : "tcp" },
        body: `HTTP/${res.status} (${res.headers.get("server") ?? "tls-ok"})`,
        timings: null,
        ms: Date.now() - started,
        url,
      };
    };

    if (tcp.port === 80 || tcp.port === 443) {
      return fallbackHead();
    }

    const sock = connect({ hostname: tcp.host, port: tcp.port }, { secureTransport: tcp.tls ? "on" : "off", allowHalfOpen: false });
    try {
      await Promise.race([
        sock.opened,
        new Promise((_, rej) => setTimeout(() => rej(new Error(`no TCP answer within ${timeoutMs} ms`)), timeoutMs)),
      ]);
      if (tcp.send) {
        const writer = sock.writable.getWriter();
        await writer.write(new TextEncoder().encode(tcp.send));
        writer.releaseLock();
      }
      let banner = "";
      if (tcp.banner || tcp.send) {
        const reader = sock.readable.getReader();
        const got = await Promise.race([
          reader.read(),
          new Promise<{ value?: Uint8Array }>((res) => setTimeout(() => res({}), 650)),
        ]);
        if (got?.value) banner = new TextDecoder().decode(got.value.subarray(0, 512)).trim();
        reader.releaseLock();
      }
      return { status: 200, headers: { "x-tcp": tcp.tls ? "tls" : "tcp" }, body: banner || "connected", timings: null, ms: Date.now() - started, url };
    } catch (err) {
      if (String((err as Error)?.message ?? "").includes("consider using fetch")) {
        return fallbackHead();
      }
      throw err;
    } finally {
      await sock.close().catch(() => {});
    }
  }
  let target = new URL(url);
  const started = Date.now();
  for (let hop = 0; hop <= 5; hop++) {
    if (target.protocol !== "http:" && target.protocol !== "https:") throw new UnsafeTarget(target.protocol);
    const host = target.hostname.replace(/^\[|\]$/g, "");
    const addresses = isIp(host) ? [host] : guard.lookup ? [await guard.lookup(host)] : await resolve(host);
    if (!addresses.length) throw new Error(`${host} doesn't resolve`);
    const bad = addresses.find((a) => !guard.allowed(a) || (guard === publicOnly && isPrivateAddress(a)));
    if (bad) throw new UnsafeTarget(bad);
    const res = await fetch(target.toString(), {
      method: init.method ?? "GET",
      headers: { "user-agent": "Beacon/0.1 (+https://beacon.dev/bot)", ...init.headers },
      body: init.body,
      redirect: "manual",
      signal: AbortSignal.timeout(Math.max(1000, (init.timeoutMs ?? 10_000) - (Date.now() - started))),
    });
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location && init.method !== "POST") {
      target = new URL(location, target);
      continue;
    }
    const headers: HttpOutcome["headers"] = {};
    res.headers.forEach((v, k) => (headers[k] = v));
    return { status: res.status, headers, body: await readLimited(res, init.maxBytes ?? 65_536), timings: null, ms: Date.now() - started, url: target.toString() };
  }
  throw new UnsafeTarget("too many redirects");
};
