// A multi-step API check: requests in order, where a value read from one answer (a token, an id) is used by the next.
// Supports Checkly-grade structured assertions (JSONPath, HTTP headers, status, latency, regex, numeric bounds) and
// built-in dynamic variables ({{$uuid}}, {{$timestamp}}, {{$timestampMs}}, {{$isoDate}}, {{$randomInt}}).
// Shared by the core (Node and Workers) and the regional checkers, so it imports nothing.

export type StepAssertion = {
  source: "json" | "header" | "body" | "status" | "latency";
  /** JSONPath like $.data.ok for json, or lowercase/case-insensitive header name like content-type for header. */
  target?: string;
  op: "equals" | "not_equals" | "contains" | "not_contains" | "gt" | "lt" | "exists" | "matches";
  value?: string;
};

export type Step = {
  name: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD";
  url: string;
  headers?: Record<string, string>;
  body?: string | null;
  expect_status: number;
  contains?: string | null;
  /** Structured assertions evaluated after status/contains checks. */
  assertions?: StepAssertion[];
  /** values to keep for later steps: { token: "$.data.token" } */
  extract?: Record<string, string>;
};
export type Sent = { status: number; body: string; ms: number; headers?: Record<string, string> };
export type Send = (url: string, init: { method: string; headers: Record<string, string>; body?: string; timeoutMs: number }) => Promise<Sent>;
export type StepsResult = { ok: boolean; statusCode: number | null; latencyMs: number; error: string | null; failed: string[]; steps: StepRun[] };
/** One step as it ran: `sample` is the start of its answer and `kept` the names of the values read from it. */
export type StepRun = { name: string; status: number | null; ms: number; ok: boolean; sample?: string; kept?: string[]; assertions_passed?: number };

/** "$.data.items[0].id" read from parsed JSON; undefined when any part is missing. */
export function readPath(value: unknown, path: string): unknown {
  const parts = path.replace(/^\$\.?/, "").match(/[^.[\]]+|\[\d+\]/g) ?? [];
  let at: unknown = value;
  for (const p of parts) {
    if (at == null) return undefined;
    at = p.startsWith("[") ? (at as unknown[])[Number(p.slice(1, -1))] : (at as Record<string, unknown>)[p];
  }
  return at;
}

export const BUILTIN_VARS = new Set(["$uuid", "$timestamp", "$timestampMs", "$isoDate", "$randomInt"]);
export const isBuiltinVar = (name: string) => BUILTIN_VARS.has(name);

function makeBuiltins(): Record<string, string> {
  const now = new Date();
  return {
    $uuid: crypto.randomUUID(),
    $timestamp: String(Math.floor(now.getTime() / 1000)),
    $timestampMs: String(now.getTime()),
    $isoDate: now.toISOString(),
    $randomInt: String(1000 + Math.floor(Math.random() * 999_000)),
  };
}

const VAR = /\{\{\s*(\$?[A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g;
/** The names a piece of text uses, in order: "{{token}}" → ["token"]. */
export const usedVars = (text: string) => [...text.matchAll(VAR)].map((m) => m[1]!);

/** {{name}} replaced by its value. In an address the value is encoded, unless the whole address is the value. */
const fill = (text: string, vars: Record<string, string>, inUrl = false) => {
  const builtins = makeBuiltins();
  const whole = inUrl && /^\{\{[^}]*\}\}$/.test(text.trim());
  return text.replace(VAR, (all, k) => {
    const val = k in vars ? vars[k]! : k in builtins ? builtins[k]! : null;
    if (val === null) return all;
    return inUrl && !whole ? encodeURIComponent(val) : val;
  });
};

/** ReDoS-safe regex check: caps pattern length and rejects nested quantifiers. */
export function isSafeRegex(pattern: string): boolean {
  if (!pattern || pattern.length > 120) return false;
  if (/(\+|\*|\{[0-9,]+\})\s*\)\s*(\+|\*|\?|\{[0-9,]+\})/.test(pattern)) return false;
  try {
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
}

function evaluateAssertion(a: StepAssertion, r: Sent, parsedJson: { parsed: boolean; value: unknown; ok: boolean }): string | null {
  let actual: unknown;
  let label = a.source as string;

  if (a.source === "status") {
    actual = r.status;
    label = "status";
  } else if (a.source === "latency") {
    actual = r.ms;
    label = "latency (ms)";
  } else if (a.source === "body") {
    actual = r.body;
    label = "body";
  } else if (a.source === "header") {
    const key = (a.target ?? "").trim().toLowerCase();
    const map = Object.fromEntries(Object.entries(r.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
    actual = map[key];
    label = `header "${a.target ?? ""}"`;
  } else if (a.source === "json") {
    if (!parsedJson.parsed) {
      parsedJson.parsed = true;
      try {
        parsedJson.value = JSON.parse(r.body);
        parsedJson.ok = true;
      } catch {
        parsedJson.ok = false;
      }
    }
    if (!parsedJson.ok) return `${a.target ?? "$"} couldn't be read because the answer isn't JSON`;
    actual = readPath(parsedJson.value, a.target ?? "$");
    label = a.target || "$";
  }

  if (a.op === "exists") {
    return actual !== undefined && actual !== null && actual !== "" ? null : `${label} is missing`;
  }
  if (actual === undefined || actual === null) {
    return `${label} is missing`;
  }

  const strActual = typeof actual === "string" ? actual : JSON.stringify(actual);
  const plainActual = typeof actual === "string" || typeof actual === "number" || typeof actual === "boolean" ? String(actual) : strActual;
  const expected = a.value ?? "";

  switch (a.op) {
    case "equals":
      return plainActual === expected || strActual === expected ? null : `${label} was ${plainActual.slice(0, 80)}, expected ${expected}`;
    case "not_equals":
      return plainActual !== expected && strActual !== expected ? null : `${label} was ${plainActual.slice(0, 80)} (must not equal ${expected})`;
    case "contains":
      return plainActual.includes(expected) ? null : `${label} doesn't contain “${expected}”`;
    case "not_contains":
      return !plainActual.includes(expected) ? null : `${label} contains forbidden “${expected}”`;
    case "gt": {
      const n = Number(plainActual);
      const t = Number(expected);
      return Number.isFinite(n) && Number.isFinite(t) && n > t ? null : `${label} was ${plainActual}, expected > ${expected}`;
    }
    case "lt": {
      const n = Number(plainActual);
      const t = Number(expected);
      return Number.isFinite(n) && Number.isFinite(t) && n < t ? null : `${label} was ${plainActual}, expected < ${expected}`;
    }
    case "matches": {
      if (!isSafeRegex(expected)) return `unsafe or invalid regex pattern "${expected}"`;
      return new RegExp(expected).test(plainActual) ? null : `${label} didn't match /${expected}/`;
    }
  }
}

/** Runs the steps in order and stops at the first that fails, saying which one and why. */
export async function runSteps(steps: Step[], send: Send, timeoutMs = 10_000, now = () => Date.now()): Promise<StepsResult> {
  const started = now();
  // no prototype: a value someone names "constructor" or "__proto__" is just a name here (World 1, check 1.16)
  const vars: Record<string, string> = Object.create(null);
  const done: StepsResult["steps"] = [];
  let last: number | null = null;
  for (const [i, s] of steps.entries()) {
    const label = `Step ${i + 1} (${s.name})`;
    const t0 = now();
    const left = Math.max(1000, timeoutMs - (t0 - started));
    let r: Sent;
    try {
      const headers = Object.fromEntries(Object.entries(s.headers ?? {}).map(([k, v]) => [k, fill(v, vars)]));
      const body = s.body ? fill(s.body, vars) : undefined;
      // a JSON body without a content type is almost always a mistake; say what it is
      if (body && /^\s*[[{]/.test(body) && !Object.keys(headers).some((k) => k.toLowerCase() === "content-type")) headers["content-type"] = "application/json";
      r = await send(fill(s.url, vars, true), { method: s.method, headers, body, timeoutMs: left });
    } catch (e) {
      const err = e as Error;
      const said = err?.name === "TimeoutError" || err?.name === "AbortError" ? `no answer within ${Math.round(left)} ms` : String(err?.message ?? e);
      const why = `${label}: ${said.slice(0, 160)}`;
      done.push({ name: s.name, status: null, ms: Math.round(now() - t0), ok: false });
      return { ok: false, statusCode: null, latencyMs: Math.round(now() - started), error: why, failed: [why], steps: done };
    }
    last = r.status;
    const problems: string[] = [];
    if (r.status !== s.expect_status) problems.push(`status was ${r.status}, expected ${s.expect_status}`);
    if (s.contains && !r.body.includes(s.contains)) problems.push(`the answer doesn't contain “${s.contains}”`);

    const parsedJson = { parsed: false, value: undefined as unknown, ok: false };
    let passedCount = 0;
    for (const a of s.assertions ?? []) {
      const failure = evaluateAssertion(a, r, parsedJson);
      if (failure) problems.push(failure);
      else passedCount++;
    }

    if (!problems.length && s.extract && Object.keys(s.extract).length > 0) {
      if (!parsedJson.parsed) {
        parsedJson.parsed = true;
        try {
          parsedJson.value = JSON.parse(r.body);
          parsedJson.ok = true;
        } catch {
          parsedJson.ok = false;
        }
      }
      if (!parsedJson.ok) problems.push("the answer isn't JSON, so nothing could be read from it");
      for (const [name, path] of Object.entries(s.extract)) {
        if (problems.length) break;
        const v = readPath(parsedJson.value, path);
        if (v === undefined || v === null) problems.push(`${path} isn't in the answer`);
        else vars[name] = typeof v === "string" ? v : JSON.stringify(v);
      }
    }
    done.push({
      name: s.name,
      status: r.status,
      ms: r.ms,
      ok: !problems.length,
      sample: r.body.slice(0, 300),
      kept: problems.length ? [] : Object.keys(s.extract ?? {}),
      assertions_passed: passedCount,
    });
    if (problems.length) {
      const why = `${label}: ${problems.join("; ")}`;
      return { ok: false, statusCode: r.status, latencyMs: Math.round(now() - started), error: why, failed: [why], steps: done };
    }
  }
  return { ok: true, statusCode: last, latencyMs: Math.round(now() - started), error: null, failed: [], steps: done };
}

/** Reads at most `max` bytes of a body, then stops and hangs up: a huge or endless answer costs no more than `max`
 *  (World 19, check 19.8). Shared by the core on Workers and the regional checkers. */
export async function readLimited(res: Response, max = 65_536): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < max) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
  }
  if (size >= max) await reader.cancel().catch(() => {});
  const all = new Uint8Array(Math.min(size, max));
  let at = 0;
  for (const c of chunks) {
    const part = c.subarray(0, all.length - at);
    all.set(part, at);
    at += part.length;
    if (at >= all.length) break;
  }
  return new TextDecoder().decode(all);
}
