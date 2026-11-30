// World-First Reliability Suite helpers:
// 1. cURL command parser (instant form fill & API import)
// 2. OpenAPI 3.x / Swagger 2.0 endpoint discovery for Monitors-as-Code
// 3. Google SRE Multi-Window Error-Budget Burn Rate & Latency Baseline Spike math
// 4. RFC 5545 (.ics) On-Call Rota calendar generator
// 5. RSS 2.0 & Atom 1.0 tamper-evident public status feed syndication

import type { SealEntry } from "./seal.js";

/* ---------- 1. cURL Command Parser ---------- */

export type ParsedCurl = {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD";
  url: string;
  headers: Record<string, string>;
  body: string | null;
};

/** Tokenizes shell-quoted strings (single quotes, double quotes, ANSI $'...', and backslash continuations). */
function shellTokens(raw: string): string[] {
  const cleaned = raw.replace(/\\\r?\n/g, " ").trim();
  const out: string[] = [];
  let cur = "";
  let quote: "'" | '"' | null = null;
  let hasToken = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i]!;
    if (quote === "'") {
      if (ch === "'") quote = null;
      else cur += ch;
      continue;
    }
    if (quote === '"') {
      if (ch === '"') quote = null;
      else if (ch === "\\" && i + 1 < cleaned.length) {
        const next = cleaned[++i]!;
        cur += next === "n" ? "\n" : next === "t" ? "\t" : next;
      } else cur += ch;
      continue;
    }
    if (ch === "$" && cleaned[i + 1] === "'") {
      quote = "'";
      hasToken = true;
      i++;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      hasToken = true;
      continue;
    }
    if (/\s/.test(ch)) {
      if (hasToken || cur.length > 0) {
        out.push(cur);
        cur = "";
        hasToken = false;
      }
      continue;
    }
    if (ch === "\\" && i + 1 < cleaned.length) {
      cur += cleaned[++i]!;
      hasToken = true;
      continue;
    }
    cur += ch;
    hasToken = true;
  }
  if (hasToken || cur.length > 0) out.push(cur);
  return out;
}

const ALLOWED_METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"]);
const SKIP_HEADERS = new Set(["host", "content-length", "connection", "transfer-encoding"]);

export function parseCurl(input: string): ParsedCurl {
  const tokens = shellTokens(input);
  if (!tokens.length) throw new Error("Paste a curl command or HTTP URL");
  let idx = tokens[0] === "curl" || tokens[0]?.endsWith("/curl") ? 1 : 0;
  let explicitMethod: string | null = null;
  let url = "";
  const headers: Record<string, string> = {};
  const bodies: string[] = [];
  let headOnly = false;

  for (; idx < tokens.length; idx++) {
    const t = tokens[idx]!;
    if ((t === "-X" || t === "--request") && tokens[idx + 1]) {
      explicitMethod = tokens[++idx]!.toUpperCase();
    } else if (t.startsWith("-X") && t.length > 2) {
      explicitMethod = t.slice(2).toUpperCase();
    } else if ((t === "-H" || t === "--header") && tokens[idx + 1]) {
      const rawH = tokens[++idx]!;
      const sep = rawH.indexOf(":");
      if (sep > 0) {
        const k = rawH.slice(0, sep).trim();
        const v = rawH.slice(sep + 1).trim();
        if (k && !SKIP_HEADERS.has(k.toLowerCase())) headers[k] = v;
      }
    } else if (
      (t === "-d" || t === "--data" || t === "--data-raw" || t === "--data-binary" || t === "--json") &&
      tokens[idx + 1] !== undefined
    ) {
      bodies.push(tokens[++idx]!);
      if (t === "--json") {
        if (!Object.keys(headers).some((k) => k.toLowerCase() === "content-type")) headers["content-type"] = "application/json";
        if (!Object.keys(headers).some((k) => k.toLowerCase() === "accept")) headers["accept"] = "application/json";
      }
    } else if ((t === "-u" || t === "--user") && tokens[idx + 1]) {
      const creds = tokens[++idx]!;
      headers["authorization"] = `Basic ${Buffer.from(creds, "utf8").toString("base64")}`;
    } else if (t === "-I" || t === "--head") {
      headOnly = true;
    } else if ((t === "--url") && tokens[idx + 1]) {
      url = tokens[++idx]!;
    } else if (t.startsWith("-")) {
      // Skip value-bearing flags like -A, -e, --connect-timeout, --max-time, -o
      if (["-A", "--user-agent", "-e", "--referer", "--connect-timeout", "-m", "--max-time", "-o", "--output"].includes(t)) idx++;
    } else if (!url && /^https?:\/\//i.test(t)) {
      url = t;
    } else if (!url && /^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(t)) {
      url = `https://${t}`;
    }
  }

  if (!url) throw new Error("No http(s) URL found in command");
  const body = bodies.length ? bodies.join("&") : null;
  const inferred = explicitMethod ?? (headOnly ? "HEAD" : body != null ? "POST" : "GET");
  const method = (ALLOWED_METHODS.has(inferred) ? inferred : "GET") as ParsedCurl["method"];
  return { method, url, headers, body: method === "GET" || method === "HEAD" ? null : body };
}

/* ---------- 2. OpenAPI 3.x / Swagger 2.0 Monitor Discovery ---------- */

export type DiscoveredEndpoint = {
  name: string;
  url: string;
  method: "GET" | "HEAD";
  expected_status: number;
  component: string | null;
};

export function discoverOpenApiMonitors(spec: Record<string, any>, fallbackBaseUrl?: string): DiscoveredEndpoint[] {
  let base = (fallbackBaseUrl ?? "").trim().replace(/\/+$/, "");
  if (!base && Array.isArray(spec.servers) && typeof spec.servers[0]?.url === "string") {
    const candidate = spec.servers[0].url.trim();
    if (/^https?:\/\//i.test(candidate)) base = candidate.replace(/\/+$/, "");
  }
  if (!base && typeof spec.host === "string") {
    const scheme = Array.isArray(spec.schemes) && spec.schemes.includes("http") && !spec.schemes.includes("https") ? "http" : "https";
    const bp = typeof spec.basePath === "string" ? spec.basePath.replace(/\/+$/, "") : "";
    base = `${scheme}://${spec.host}${bp}`;
  }
  if (!base || !/^https?:\/\//i.test(base)) {
    throw new Error("Provide base_url (https://api.example.com) because this OpenAPI spec has no absolute server URL");
  }

  const paths = spec.paths && typeof spec.paths === "object" ? (spec.paths as Record<string, any>) : {};
  const found: (DiscoveredEndpoint & { priority: number })[] = [];

  for (const [rawPath, item] of Object.entries(paths)) {
    if (!item || typeof item !== "object") continue;
    // Skip parameterized template paths like /users/{id} that cannot run without fixture IDs
    if (/\{[^}]+\}/.test(rawPath)) continue;
    const op = item.get ?? item.head;
    const method: "GET" | "HEAD" = item.get ? "GET" : "HEAD";
    if (!op || typeof op !== "object") continue;

    const responses = op.responses && typeof op.responses === "object" ? Object.keys(op.responses) : [];
    const twoXx = responses.find((code) => /^2\d\d$/.test(code));
    const expected_status = twoXx ? Number(twoXx) : 200;
    const tag = Array.isArray(op.tags) && typeof op.tags[0] === "string" ? op.tags[0].trim().slice(0, 80) : null;
    const summary = typeof op.summary === "string" && op.summary.trim()
      ? op.summary.trim().slice(0, 100)
      : `${method} ${rawPath}`;
    const priority = /health|ready|live|status|ping/i.test(rawPath) ? 0 : 1;
    const cleanPath = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;

    found.push({
      name: summary,
      url: `${base}${cleanPath}`,
      method,
      expected_status,
      component: tag,
      priority,
    });
  }

  found.sort((a, b) => a.priority - b.priority || a.url.localeCompare(b.url));
  return found.slice(0, 25).map(({ priority: _p, ...rest }) => rest);
}

/* ---------- 3. Google SRE Multi-Window Error-Budget Burn Rate ---------- */

export type BurnInput = {
  slaTarget: number;
  total1h: number;
  fail1h: number;
  total6h: number;
  fail6h: number;
  total24h: number;
  fail24h: number;
  total30d: number;
  fail30d: number;
};

export type SreBurnSummary = {
  sla_target: number;
  budget_minutes_30d: number;
  consumed_minutes_30d: number;
  remaining_percent: number;
  burn_1h: number;
  burn_6h: number;
  burn_24h: number;
  state: "healthy" | "warning" | "critical";
  headline: string;
};

export function computeSreBurn(b: BurnInput): SreBurnSummary {
  // Floor 100% target at 99.99% (4.32 min / 30d) so division is always well-defined
  const budgetFraction = Math.max(0.0001, (100 - Math.min(99.99, b.slaTarget)) / 100);
  const rate = (fails: number, total: number) => (total > 0 ? Number(((fails / total) / budgetFraction).toFixed(2)) : 0);

  const burn_1h = rate(b.fail1h, b.total1h);
  const burn_6h = rate(b.fail6h, b.total6h);
  const burn_24h = rate(b.fail24h, b.total24h);

  const budget_minutes_30d = Number((30 * 1440 * budgetFraction).toFixed(1));
  const consumedRatio = b.total30d > 0 ? (b.fail30d / b.total30d) / budgetFraction : 0;
  const consumed_minutes_30d = Number(Math.min(30 * 1440, budget_minutes_30d * consumedRatio).toFixed(1));
  const remaining_percent = Number(Math.max(0, Math.min(100, (1 - consumedRatio) * 100)).toFixed(1));

  // Google SRE Workbook multi-window alerting thresholds:
  // Fast burn: 14.4x over 1h AND 6x over 6h (consumes 2% of 30d budget in 1h)
  // Slow burn: 3x over 6h OR 1.5x over 24h OR < 25% error budget left
  let state: SreBurnSummary["state"] = "healthy";
  let headline = `${remaining_percent}% of 30-day error budget remaining (${burn_24h}× 24h burn rate).`;

  if (burn_1h >= 14.4 && burn_6h >= 6) {
    state = "critical";
    headline = `Fast error-budget burn (${burn_1h}× 1h / ${burn_6h}× 6h) — projected to exhaust SLA budget within hours.`;
  } else if (burn_1h >= 6 || burn_6h >= 3 || burn_24h >= 1.5 || remaining_percent < 25) {
    state = "warning";
    headline = `Elevated burn rate (${burn_6h}× 6h · ${remaining_percent}% budget remaining) — investigate recent latency or errors.`;
  }

  return {
    sla_target: b.slaTarget,
    budget_minutes_30d,
    consumed_minutes_30d,
    remaining_percent,
    burn_1h,
    burn_6h,
    burn_24h,
    state,
    headline,
  };
}

/* ---------- 4. RFC 5545 (.ics) On-Call Rota Calendar Generator ---------- */

const icsDate = (d: Date | string) => new Date(d).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
const icsEscape = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

export function renderIcsSchedule(opts: {
  orgName: string;
  orgSlug: string;
  scheduleId: string;
  scheduleName: string;
  shifts: { user_id: string; from: Date; until: Date; override: boolean }[];
  names: Record<string, string>;
  now?: Date;
}): string {
  const stamp = icsDate(opts.now ?? new Date());
  const calName = `${opts.orgName} · ${opts.scheduleName} (On-Call)`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Beacon Reliability//On-Call Rota//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsEscape(calName)}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
  ];

  for (const s of opts.shifts) {
    const who = opts.names[s.user_id] ?? "On-Call Responder";
    const start = icsDate(s.from);
    const end = icsDate(s.until);
    const uid = `${opts.scheduleId}-${start}@${opts.orgSlug}.beacon`;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${start}`,
      `DTEND:${end}`,
      `SUMMARY:${icsEscape(`On-Call: ${who} (${opts.scheduleName})${s.override ? " [Override]" : ""}`)}`,
      `DESCRIPTION:${icsEscape(`${who} is on call for ${opts.scheduleName} at ${opts.orgName}.${s.override ? " Shift override active." : ""}`)}`,
      "END:VEVENT",
    );
  }

  lines.push("END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}

/* ---------- 5. Tamper-Evident Public Status RSS 2.0 & Atom 1.0 Feeds ---------- */

const xmlEsc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

function feedItemFor(e: SealEntry, pageTitle: string, pageUrl: string) {
  const b = e.body ?? {};
  const incNum = typeof b.incident === "number" ? b.incident : null;
  const link = incNum ? `${pageUrl}/incidents/${incNum}` : `${pageUrl}/history`;

  if (e.kind === "incident.opened") {
    return {
      title: `[Investigating] Incident #${incNum} opened on ${pageTitle}`,
      summary: `Beacon confirmed a multi-region service disruption (Incident #${incNum}). Sealed SHA-256 entry #${e.seq}: ${e.hash.slice(0, 16)}…`,
      link,
    };
  }
  if (e.kind === "status.published") {
    return {
      title: `[Update] Incident #${incNum} · ${pageTitle}`,
      summary: `${String(b.body ?? "Status update posted.")} (Sealed SHA-256 #${e.seq}: ${e.hash.slice(0, 16)}…)`,
      link,
    };
  }
  if (e.kind === "incident.resolved") {
    return {
      title: `[Resolved] Incident #${incNum} resolved after ${b.minutes ?? 1} min`,
      summary: `Service restored and verified across regions after ${b.minutes ?? 1} minutes. Sealed SHA-256 #${e.seq}: ${e.hash.slice(0, 16)}…`,
      link,
    };
  }
  if (e.kind === "maintenance.planned") {
    return {
      title: `[Scheduled Maintenance] ${String(b.title ?? "Planned work")}`,
      summary: `${String(b.notice ?? "Planned maintenance window.")} (${b.starts_at ?? ""} → ${b.ends_at ?? ""})`,
      link: pageUrl,
    };
  }
  if (e.kind === "postmortem.published") {
    return {
      title: `[Postmortem] Incident #${incNum} root-cause analysis published`,
      summary: String(b.summary ?? "Postmortem published."),
      link,
    };
  }
  return null;
}

export function renderStatusRss(opts: { title: string; slug: string; appUrl: string; entries: SealEntry[] }): string {
  const pageUrl = `${opts.appUrl.replace(/\/+$/, "")}/s/${opts.slug}`;
  const feedUrl = `${opts.appUrl.replace(/\/+$/, "")}/status/${opts.slug}/rss.xml`;
  const items = [...opts.entries]
    .reverse()
    .map((e) => ({ e, meta: feedItemFor(e, opts.title, pageUrl) }))
    .filter((x): x is { e: SealEntry; meta: NonNullable<ReturnType<typeof feedItemFor>> } => x.meta !== null)
    .slice(0, 40);

  const updated = items[0]?.e.at ? new Date(items[0].e.at).toUTCString() : new Date().toUTCString();
  const xmlItems = items
    .map(
      ({ e, meta }) => `    <item>
      <title>${xmlEsc(meta.title)}</title>
      <link>${xmlEsc(meta.link)}</link>
      <guid isPermaLink="false">beacon:${xmlEsc(opts.slug)}:seq:${e.seq}:${e.hash.slice(0, 16)}</guid>
      <pubDate>${new Date(e.at).toUTCString()}</pubDate>
      <description>${xmlEsc(meta.summary)}</description>
    </item>`,
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${xmlEsc(`${opts.title} Status`)}</title>
    <link>${xmlEsc(pageUrl)}</link>
    <description>${xmlEsc(`Tamper-evident SHA-256 sealed status updates for ${opts.title}`)}</description>
    <lastBuildDate>${updated}</lastBuildDate>
    <atom:link href="${xmlEsc(feedUrl)}" rel="self" type="application/rss+xml" />
${xmlItems}
  </channel>
</rss>`;
}

export function renderStatusAtom(opts: { title: string; slug: string; appUrl: string; entries: SealEntry[] }): string {
  const pageUrl = `${opts.appUrl.replace(/\/+$/, "")}/s/${opts.slug}`;
  const feedUrl = `${opts.appUrl.replace(/\/+$/, "")}/status/${opts.slug}/atom.xml`;
  const items = [...opts.entries]
    .reverse()
    .map((e) => ({ e, meta: feedItemFor(e, opts.title, pageUrl) }))
    .filter((x): x is { e: SealEntry; meta: NonNullable<ReturnType<typeof feedItemFor>> } => x.meta !== null)
    .slice(0, 40);

  const updated = items[0]?.e.at ?? new Date().toISOString();
  const xmlEntries = items
    .map(
      ({ e, meta }) => `  <entry>
    <title>${xmlEsc(meta.title)}</title>
    <link href="${xmlEsc(meta.link)}" />
    <id>urn:beacon:${xmlEsc(opts.slug)}:seq:${e.seq}:${e.hash.slice(0, 16)}</id>
    <updated>${xmlEsc(new Date(e.at).toISOString())}</updated>
    <summary>${xmlEsc(meta.summary)}</summary>
  </entry>`,
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>${xmlEsc(`${opts.title} Status`)}</title>
  <link href="${xmlEsc(pageUrl)}" />
  <link href="${xmlEsc(feedUrl)}" rel="self" type="application/atom+xml" />
  <id>${xmlEsc(pageUrl)}</id>
  <updated>${xmlEsc(updated)}</updated>
${xmlEntries}
</feed>`;
}

/* ---------- 6. Inbound Alert Webhook Normalizer (Sentry, Grafana, GitHub, Generic) ---------- */

export type NormalizedInbound = {
  ok: boolean;
  summary: string;
  provider: "sentry" | "grafana" | "github" | "generic";
};

export function normalizeInboundAlert(payload: unknown, providerHint = "generic"): NormalizedInbound {
  if (typeof payload === "string") {
    const trimmed = payload.trim();
    const resolved = /^(ok|up|resolved|healthy|recovery)$/i.test(trimmed);
    return { ok: resolved, summary: trimmed || (resolved ? "Resolved" : "Alert triggered"), provider: "generic" };
  }
  const b = (payload && typeof payload === "object" ? payload : {}) as Record<string, any>;

  // 1. Grafana / Prometheus Alertmanager format ({ status: "firing" | "resolved", alerts: [...], title, commonLabels })
  if (providerHint === "grafana" || Array.isArray(b.alerts) || typeof b.commonLabels === "object") {
    const statusStr = String(b.status ?? b.state ?? "").toLowerCase();
    const allResolved =
      statusStr === "resolved" ||
      statusStr === "ok" ||
      (Array.isArray(b.alerts) && b.alerts.length > 0 && b.alerts.every((a: any) => String(a?.status).toLowerCase() === "resolved"));
    const firstAlert = Array.isArray(b.alerts) ? b.alerts[0] : null;
    const summary =
      String(
        b.title ??
          firstAlert?.annotations?.summary ??
          firstAlert?.annotations?.description ??
          b.commonLabels?.alertname ??
          firstAlert?.labels?.alertname ??
          b.message ??
          (allResolved ? "Alert resolved" : "Grafana alert firing"),
      ).trim();
    return { ok: allResolved, summary, provider: "grafana" };
  }

  // 2. Sentry Issue / Metric Alert webhook ({ action, data: { issue, event, metric_alert } })
  if (providerHint === "sentry" || b.data?.issue || b.data?.metric_alert || b.project_slug) {
    const action = String(b.action ?? "").toLowerCase();
    const issueStatus = String(b.data?.issue?.status ?? b.data?.metric_alert?.alert_rule?.status ?? "").toLowerCase();
    const ok = action === "resolved" || action === "archived" || action === "ignored" || issueStatus === "resolved";
    const summary = String(
      b.data?.issue?.title ??
        b.data?.event?.title ??
        b.data?.metric_alert?.title ??
        b.data?.description_title ??
        b.message ??
        (ok ? "Sentry issue resolved" : "Sentry error spike triggered"),
    ).trim();
    return { ok, summary, provider: "sentry" };
  }

  // 3. GitHub Actions / Check Suite webhook ({ workflow_run, check_run })
  if (providerHint === "github" || b.workflow_run || b.check_run) {
    const run = b.workflow_run ?? b.check_run ?? {};
    const conclusion = String(run.conclusion ?? b.action ?? "").toLowerCase();
    const ok = conclusion === "success" || conclusion === "neutral" || conclusion === "skipped";
    const name = String(run.name ?? b.workflow?.name ?? "Workflow");
    const branch = run.head_branch ? ` (${run.head_branch})` : "";
    return {
      ok,
      summary: ok ? `${name}${branch} succeeded` : `${name}${branch} ${conclusion || "failed"}`,
      provider: "github",
    };
  }

  // 4. Generic / PagerDuty-style / Custom JSON ({ ok, status, event_action, title, summary, message, error })
  const rawStatus = String(b.status ?? b.state ?? b.event_action ?? "").toLowerCase();
  const ok =
    b.ok === true ||
    rawStatus === "resolved" ||
    rawStatus === "resolve" ||
    rawStatus === "ok" ||
    rawStatus === "up" ||
    rawStatus === "healthy";
  const summary = String(
    b.title ?? b.summary ?? b.message ?? b.error ?? b.payload?.summary ?? (ok ? "Service recovered" : "Inbound alert triggered"),
  ).trim();
  return { ok, summary, provider: "generic" };
}

/* ---------- 7. Layer-4 TCP & TLS Socket Probe URI Codec ---------- */

export const TCP_URI_PREFIX = "https://tcp.beacon.internal/?";

export function tcpProbeUrl(opts: { host: string; port: number; tls?: boolean; send?: string | null; banner?: boolean }) {
  const p = new URLSearchParams();
  p.set("host", opts.host.trim().toLowerCase());
  p.set("port", String(opts.port));
  if (opts.tls) p.set("tls", "1");
  if (opts.send) p.set("send", opts.send);
  if (opts.banner || opts.send) p.set("banner", "1");
  return `${TCP_URI_PREFIX}${p.toString()}`;
}

export function tcpMeta(url: unknown): { host: string; port: number; tls: boolean; send: string | null; banner: boolean } | null {
  if (typeof url !== "string" || !url.startsWith(TCP_URI_PREFIX)) return null;
  try {
    const q = new URL(url).searchParams;
    const host = q.get("host");
    const port = Number(q.get("port"));
    if (!host || !Number.isInteger(port) || port < 1 || port > 65535) return null;
    return {
      host,
      port,
      tls: q.get("tls") === "1",
      send: q.get("send") || null,
      banner: q.get("banner") === "1",
    };
  } catch {
    return null;
  }
}

