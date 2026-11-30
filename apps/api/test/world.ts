// A test world: the real app on the real test database, a local site that can be told to fail, and sign-up helpers.
import http from "node:http";
import type { AddressInfo } from "node:net";
import { createApp } from "../src/app.js";
import { createPool, Sealer } from "../src/kernel.js";
import type { Guard } from "../src/net.js";

export const db = createPool(process.env.TEST_DATABASE_URL!, 5);
export const sealer = new Sealer("test-secret-that-is-long-enough");
/** Tests reach a local site on 127.0.0.1; everything else private stays refused. */
export const localOnly: Guard = { allowed: (ip) => ip === "127.0.0.1" };
export const PROBE_TOKEN = "probe-token-for-tests-only-0123456789";
export const app = createApp({ db, sealer, guard: localOnly, secureCookies: false, probeToken: PROBE_TOKEN });

let n = 0;
export const unique = (s: string) => `${s}${Date.now().toString(36)}${n++}`;

/** A client that keeps its own session cookie, like one browser. `target` is another app on the same database. */
export function client(target: { request: typeof app.request } = app) {
  let cookie = "";
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await target.request(path, {
      method,
      headers: { "content-type": "application/json", "x-beacon": "1", ...(cookie ? { cookie } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0]!;
    const text = await res.text();
    return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null };
  };
  return { call, get: (p: string, h?: Record<string, string>) => call("GET", p, undefined, h), post: (p: string, b?: unknown, h?: Record<string, string>) => call("POST", p, b ?? {}, h), patch: (p: string, b: unknown) => call("PATCH", p, b) };
}

export async function signup(name = "Ada Obi", org = "Kola Foods") {
  const c = client();
  const email = `${unique("u")}@example.com`;
  const r = await c.post("/v1/signup", { name, email, password: "correct horse battery", org });
  if (r.status !== 201) throw new Error(JSON.stringify(r.body));
  return { c, email, org: r.body.org as string };
}

/** A site on 127.0.0.1 whose answer the test controls. Records what it was sent. */
export async function site() {
  const state = { status: 200, body: '{"ok":true}', received: [] as { headers: http.IncomingHttpHeaders; body: string }[] };
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      state.received.push({ headers: req.headers, body });
      res.writeHead(state.status, { "content-type": "application/json" }).end(state.body);
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { url, state, close: () => new Promise<void>((r) => server.close(() => r())) };
}
