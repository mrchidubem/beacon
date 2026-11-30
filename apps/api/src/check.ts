// Running one check: the request, the rules it must pass, and the evidence kept either way.
import { type Guard, guardedRequest, type Requester, type Timings, UnsafeTarget } from "./net.js";
import { runSteps, type Step, type StepsResult } from "./steps.js";

export type MonitorSpec = {
  url: string;
  method: string;
  expected_status: number;
  body_contains: string | null;
  max_latency_ms: number | null;
  timeout_ms: number;
};

export type CheckResult = {
  ok: boolean;
  statusCode: number | null;
  latencyMs: number;
  timings: Timings | null;
  error: string | null;
  failed: string[]; // the rules that failed, in words
};

export async function runCheck(m: MonitorSpec, guard?: Guard, request: Requester = guardedRequest): Promise<CheckResult> {
  const started = performance.now();
  try {
    const r = await request(m.url, { method: m.method, timeoutMs: m.timeout_ms, guard });
    const failed: string[] = [];
    if (r.status !== m.expected_status) failed.push(`status was ${r.status}, expected ${m.expected_status}`);
    if (m.body_contains && !r.body.includes(m.body_contains)) failed.push(`the response doesn't contain “${m.body_contains}”`);
    if (m.max_latency_ms && r.ms > m.max_latency_ms) failed.push(`took ${r.ms} ms, the limit is ${m.max_latency_ms} ms`);
    return { ok: failed.length === 0, statusCode: r.status, latencyMs: r.ms, timings: r.timings, error: failed.join("; ") || null, failed };
  } catch (e) {
    const unsafe = e instanceof UnsafeTarget || (e as { cause?: unknown }).cause instanceof UnsafeTarget;
    const message = unsafe ? "refused: the address is private or internal" : (e as Error).message;
    return { ok: false, statusCode: null, latencyMs: Math.round(performance.now() - started), timings: null, error: message, failed: [message] };
  }
}

const refused = (e: unknown) => e instanceof UnsafeTarget || (e as { cause?: unknown }).cause instanceof UnsafeTarget;

/** A multi-step API check: every request through the same guard as a single check. */
export async function runApiCheck(steps: Step[], timeoutMs: number, guard?: Guard, request: Requester = guardedRequest, maxLatencyMs: number | null = null): Promise<CheckResult & { steps: StepsResult["steps"] }> {
  const r = await runSteps(steps, async (url, init) => {
    try {
      const out = await request(url, { method: init.method, headers: init.headers, body: init.body, timeoutMs: init.timeoutMs, guard });
      const headers: Record<string, string> = {};
      for (const [k, v] of Object.entries(out.headers ?? {})) {
        if (typeof v === "string") headers[k.toLowerCase()] = v;
        else if (Array.isArray(v)) headers[k.toLowerCase()] = v.join(", ");
      }
      return { status: out.status, body: out.body, ms: out.ms, headers };
    } catch (e) {
      throw refused(e) ? new Error("refused: the address is private or internal") : e;
    }
  }, timeoutMs, () => performance.now());
  if (r.ok && maxLatencyMs && r.latencyMs > maxLatencyMs) {
    const why = `all steps took ${r.latencyMs} ms, the limit is ${maxLatencyMs} ms`;
    return { ok: false, statusCode: r.statusCode, latencyMs: r.latencyMs, timings: null, error: why, failed: [why], steps: r.steps };
  }
  return { ok: r.ok, statusCode: r.statusCode, latencyMs: r.latencyMs, timings: null, error: r.error, failed: r.failed, steps: r.steps };
}
