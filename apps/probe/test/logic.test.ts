// The checker's logic, run against a fake network: SSRF on names and redirects, the rules, the claim and report round.
import { describe, expect, it } from "vitest";
import { type Check, type Edges, isPrivateAddress, runCheck, tick, whereAmI } from "../src/logic";

const check = (url: string, extra: Partial<Check> = {}): Check => ({ monitor_id: "00000000-0000-4000-8000-000000000001", url, method: "GET", expected_status: 200, body_contains: null, max_latency_ms: null, timeout_ms: 5000, ...extra });

/** A fake internet: names to addresses, URLs to answers. Records what was fetched. */
function net(dns: Record<string, string[]>, answers: Record<string, () => Response>) {
  const fetched: string[] = [];
  const e: Edges = {
    resolve: async (h) => dns[h] ?? [],
    now: () => Date.now(),
    fetch: (async (input: RequestInfo | URL) => {
      const url = String(input);
      fetched.push(url);
      const a = answers[url];
      if (!a) throw new Error(`no route to ${url}`);
      return a();
    }) as typeof fetch,
  };
  return { e, fetched };
}

describe("SSRF on a checker", () => {
  it("knows private addresses", () => {
    for (const ip of ["127.0.0.1", "10.0.0.1", "172.31.255.255", "192.168.0.1", "169.254.169.254", "100.100.1.1", "::1", "fd12::1", "::ffff:10.0.0.1"]) expect(isPrivateAddress(ip), ip).toBe(true);
    for (const ip of ["8.8.8.8", "102.89.34.117", "172.32.0.1", "2606:4700::1111"]) expect(isPrivateAddress(ip), ip).toBe(false);
  });

  it("refuses a name that resolves to a private address, without fetching it", async () => {
    const { e, fetched } = net({ "inside.example": ["10.0.0.7"] }, {});
    const r = await runCheck(check("http://inside.example/"), e);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/refused: 10\.0\.0\.7/);
    expect(fetched).toEqual([]);
  });

  it("refuses a public site that redirects inside", async () => {
    const { e, fetched } = net({ "shop.example": ["93.184.216.34"], "metadata.example": ["169.254.169.254"] }, {
      "http://shop.example/": () => new Response(null, { status: 302, headers: { location: "http://metadata.example/latest" } }),
    });
    const r = await runCheck(check("http://shop.example/"), e);
    expect(r.error).toMatch(/refused: 169\.254\.169\.254/);
    expect(fetched).toEqual(["http://shop.example/"]);
  });

  it("refuses IP addresses written straight into the URL", async () => {
    const { e } = net({}, {});
    expect((await runCheck(check("http://127.0.0.1:8080/"), e)).error).toMatch(/refused/);
    expect((await runCheck(check("http://[::1]/"), e)).error).toMatch(/refused/);
  });
});

describe("the rules", () => {
  it("passes when the status and the text match, fails with the reasons otherwise", async () => {
    const { e } = net({ "shop.example": ["93.184.216.34"] }, { "https://shop.example/health": () => new Response('{"ok":true}', { status: 200 }) });
    expect((await runCheck(check("https://shop.example/health", { body_contains: '"ok":true' }), e)).ok).toBe(true);
    const bad = await runCheck(check("https://shop.example/health", { expected_status: 204, body_contains: "fine" }), e);
    expect(bad.failed).toEqual(["status was 200, expected 204", "the response doesn't contain “fine”"]);
  });
});

describe("one round", () => {
  it("claims its region's checks, runs them, and reports them with its city", async () => {
    const posted: unknown[] = [];
    const e: Edges = {
      resolve: async () => ["93.184.216.34"],
      now: () => Date.now(),
      fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/v1/probe/claim")) {
          expect((init?.headers as Record<string, string>).authorization).toBe("Bearer t0ken");
          return Response.json({ checks: [check("https://shop.example/health")] });
        }
        if (url.endsWith("/v1/probe/results")) {
          posted.push(JSON.parse(String(init?.body)));
          return Response.json({ recorded: 1 });
        }
        return new Response("down", { status: 503 });
      }) as typeof fetch,
    };
    expect(await tick({ core: "https://core.example", token: "t0ken", region: "AFR", colo: "LOS" }, e)).toBe(1);
    expect(posted[0]).toMatchObject({ region: "AFR", colo: "LOS", results: [{ ok: false, statusCode: 503 }] });
  });

  it("reads the city code from Cloudflare's trace", async () => {
    const f = (async () => new Response("fl=123\nh=www.cloudflare.com\ncolo=LOS\nloc=NG\n")) as unknown as typeof fetch;
    expect(await whereAmI(f)).toBe("LOS");
  });
});

describe("multi-step API checks on a checker", () => {
  it("carries a value from one answer into the next request, sends headers and bodies, and never follows a POST's redirect", async () => {
    const seen: { url: string; method?: string; headers: Record<string, string>; body?: string }[] = [];
    const e: Edges = {
      resolve: async () => ["93.184.216.34"],
      now: () => Date.now(),
      fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        seen.push({ url, method: init?.method, headers: init?.headers as Record<string, string>, body: init?.body as string | undefined });
        if (url === "https://shop.example/login") return Response.json({ data: { token: "abc" } });
        if (url === "https://shop.example/me") return Response.json({ name: "Monitor" });
        if (url === "https://shop.example/pay") return new Response(null, { status: 303, headers: { location: "https://shop.example/receipt" } });
        return new Response("nothing", { status: 404 });
      }) as typeof fetch,
    };
    const steps = [
      { name: "Sign in", method: "POST" as const, url: "https://shop.example/login", body: '{"u":"m"}', expect_status: 200, extract: { token: "$.data.token" } },
      { name: "Me", method: "GET" as const, url: "https://shop.example/me", headers: { authorization: "Bearer {{token}}" }, expect_status: 200, contains: "Monitor" },
      { name: "Pay", method: "POST" as const, url: "https://shop.example/pay", expect_status: 303 },
    ];
    const r = await runCheck(check("https://shop.example/login", { steps }), e);
    expect(r).toMatchObject({ ok: true, statusCode: 303, error: null });
    expect(seen[0]).toMatchObject({ method: "POST", body: '{"u":"m"}', headers: { "content-type": "application/json" } });
    expect(seen[1]!.headers.authorization).toBe("Bearer abc");
    expect(seen.map((s) => s.url)).not.toContain("https://shop.example/receipt");

    const broken = await runCheck(check("https://shop.example/login", { steps: [steps[0]!, { ...steps[1]!, contains: "Someone else" }] }), e);
    expect(broken).toMatchObject({ ok: false, error: "Step 2 (Me): the answer doesn't contain “Someone else”" });
  });

  it("executes synthetic TCP socket checks via tcp.beacon.internal and refuses private target hosts", async () => {
    let tcpCalled: { host: string; port: number; tls: boolean; send?: string | null } | null = null;
    const e: Edges = {
      resolve: async (h) => (h === "db.public.example" ? ["93.184.216.34"] : ["10.0.0.9"]),
      now: () => Date.now(),
      fetch: (async () => new Response("unused")) as unknown as typeof fetch,
      tcp: async (opts) => {
        tcpCalled = { host: opts.host, port: opts.port, tls: opts.tls, send: opts.send };
        return { banner: "SSH-2.0-OpenSSH_9.6\r\n", connectMs: 11, tlsMs: opts.tls ? 19 : 0 };
      },
    };

    const okSteps = [
      {
        name: "TCP db.public.example:5432",
        method: "GET" as const,
        url: "https://tcp.beacon.internal/?host=db.public.example&port=5432&tls=1",
        expect_status: 200,
        contains: "SSH-2.0",
      },
    ];
    const res = await runCheck(check(okSteps[0]!.url, { steps: okSteps }), e);
    expect(res.ok).toBe(true);
    expect(tcpCalled).toEqual({ host: "db.public.example", port: 5432, tls: true, send: null });

    const privSteps = [
      {
        name: "TCP internal:5432",
        method: "GET" as const,
        url: "https://tcp.beacon.internal/?host=db.internal.example&port=5432&tls=0",
        expect_status: 200,
      },
    ];
    const blocked = await runCheck(check(privSteps[0]!.url, { steps: privSteps }), e);
    expect(blocked.ok).toBe(false);
    expect(blocked.error).toMatch(/refused: 10\.0\.0\.9/);
  });
});
