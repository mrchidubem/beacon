// Public website, one-click live demo launcher (/demo), pricing, authentication, onboarding wizard, and live checker telemetry.
import { useEffect, useRef, useState } from "react";
import { ago, city, ms, num, regionName } from "./format";
import { api, ApiError, navigate, useAction, useLoad, useLocation } from "./lib";
import { plans } from "./sample";
import {
  Field, forgetMe, I, Icon, Label, LiveWorld, Loading, Mark, Mono,
  Problem, SampleRegionMap, SampleTrace, ShellSkeleton, ThemeToggle, useOrg, Wordmark,
} from "./ui";

/* ---------- Public Header & Mature 3-Column Footer ---------- */

function SiteBar() {
  return (
    <header className="shell-bar sticky top-0 z-40 border-b border-line">
      <div className="wrap flex h-16 items-center justify-between gap-3">
        <a href="/" aria-label="Beacon home"><Wordmark /></a>
        <nav aria-label="Site" className="hidden lg:flex items-center gap-7 text-[14px] font-[540] text-ink-2">
          <a href="/#how" className="transition-colors hover:text-ink">How it works</a>
          <a href="/#features" className="transition-colors hover:text-ink">Capabilities</a>
          <a href="/pricing" className="transition-colors hover:text-ink">Pricing</a>
          <a href="/watcher" className="transition-colors hover:text-ink">Live checkers</a>
          <a href="/demo" className="font-[620] text-brand transition-colors hover:underline">Live demo</a>
        </nav>
        <div className="flex items-center gap-2">
          <a href="/demo" className="btn btn-line btn-sm lg:hidden">Demo</a>
          <ThemeToggle className="size-9!" />
          <a href="/signin" className="btn btn-ghost btn-sm hidden sm:inline-flex">Sign in</a>
          <a href="/signup" className="btn btn-sm">Start free</a>
        </div>
      </div>
    </header>
  );
}

function SiteFoot() {
  return (
    <footer className="border-t border-line bg-sheet/60">
      <div className="wrap py-12">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <a href="/" aria-label="Beacon home"><Wordmark /></a>
            <p className="mt-3 max-w-[34ch] text-[13.5px] leading-[1.6] text-muted">
              Multi-region uptime checks, API journeys, incident escalation, and cryptographically sealed status pages. Built for calm engineering teams.
            </p>
          </div>
          <div>
            <p className="label">Platform</p>
            <ul className="mt-3 grid gap-2 text-[13.5px] text-ink-2">
              <li><a href="/#how" className="hover:text-ink">First-minute triage</a></li>
              <li><a href="/#features" className="hover:text-ink">API &amp; DNS checks</a></li>
              <li><a href="/pricing" className="hover:text-ink">Pricing &amp; plans</a></li>
            </ul>
          </div>
          <div>
            <p className="label">Live Proof</p>
            <ul className="mt-3 grid gap-2 text-[13.5px] text-ink-2">
              <li><a href="/demo" className="hover:text-ink">Interactive Kola Foods demo</a></li>
              <li><a href="/s/kola-foods" className="hover:text-ink">Public status page</a></li>
              <li><a href="/watcher" className="hover:text-ink">Live regional probes</a></li>
            </ul>
          </div>
          <div>
            <p className="label">Workspace</p>
            <ul className="mt-3 grid gap-2 text-[13.5px] text-ink-2">
              <li><a href="/signin" className="hover:text-ink">Sign in</a></li>
              <li><a href="/signup" className="hover:text-ink">Create workspace</a></li>
              <li><a href="/s/kola-foods/history" className="hover:text-ink">Verify SHA-256 chain</a></li>
            </ul>
          </div>
        </div>
        <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-6 text-[12.5px] text-muted">
          <span>Beacon Reliability Systems · Lagos &amp; global edge</span>
          <span className="mono">Every check names the city it ran in.</span>
        </div>
      </div>
    </footer>
  );
}

/* ---------- One-Click Live Demo Entry (/demo) ---------- */

export function DemoLaunch() {
  const [error, setError] = useState(null);
  useEffect(() => {
    document.title = "Opening live demo · Beacon";
    forgetMe();
    api.post("/v1/demo").then(
      (out) => navigate(`/o/${out.org}`, { replace: true }),
      (e) => setError(e),
    );
  }, []);
  if (error) {
    return (
      <div className="min-h-svh bg-paper">
        <SiteBar />
        <main className="wrap py-20">
          <Problem error={error} />
          <a href="/" className="btn btn-line mt-4">Back to home</a>
        </main>
      </div>
    );
  }
  return <ShellSkeleton />;
}

function InstantPingBar() {
  const [url, setUrl] = useState("https://cloudflare.com");
  const [res, setRes] = useState(null);
  const run = useAction(async (target) => {
    const u = (typeof target === "string" ? target : url).trim();
    if (!u) return;
    if (typeof target === "string") setUrl(u);
    const out = await api.post("/v1/public/ping", { url: u, method: "GET" });
    setRes(out.result);
  });

  return (
    <div className="sheet mt-6 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
        <div>
          <Label className="text-brand!">Instant Edge Benchmark</Label>
          <p className="mt-0.5 text-[14px] font-[590] text-ink">Test any public URL or API endpoint right now — SSRF-guarded, zero signup required.</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
          <span className="text-muted">Try:</span>
          {["cloudflare.com", "api.github.com", "example.com"].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => run.run(`https://${preset}`)}
              className="mono rounded-[6px] border border-line bg-grid px-2 py-0.5 text-ink-2 hover:border-brand/50 hover:text-ink"
            >
              {preset}
            </button>
          ))}
        </div>
      </div>

      <form
        className="flex flex-wrap gap-2.5 sm:flex-nowrap"
        onSubmit={(e) => {
          e.preventDefault();
          run.run(url);
        }}
      >
        <input
          className="field field-mono min-w-0 flex-1"
          aria-label="URL or domain to test"
          placeholder="https://api.yourcompany.com/health"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          spellCheck={false}
          autoComplete="off"
        />
        <button className="btn w-full sm:w-auto shrink-0" disabled={run.busy || !url.trim()}>
          <Icon d={I.play} />
          {run.busy ? "Testing live…" : "Check live"}
        </button>
      </form>

      <Problem error={run.error} className="mt-3" />

      {res && (
        <div className="mt-4 rounded-[10px] border border-line bg-grid p-3.5 sm:p-4 rise" role="status">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <Mark s={res.ok ? "up" : "down"} word={res.ok ? `HTTP ${res.status} · Healthy` : res.status ? `HTTP ${res.status}` : "Unreachable"} />
              <Mono className="text-[13px] font-[640] text-ink">{ms(res.latency_ms)}</Mono>
              {res.tls && <span className="pill-badge text-up">TLS Verified</span>}
              {res.headers?.server && <Mono className="text-[12px] text-muted">server: {res.headers.server}</Mono>}
            </div>
            <a href="/signup" className="text-[13px] font-[620] text-brand hover:underline">
              Watch every 30s across regions →
            </a>
          </div>
          {res.error && <p className="mt-2 text-[13px] text-down">{res.error}</p>}
          {res.timings && (
            <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 mono text-[12px] text-muted">
              <span>DNS {res.timings.dns}ms</span>
              <span>Connect {res.timings.connect}ms</span>
              <span>TLS {res.timings.tls}ms</span>
              <span>TTFB {res.timings.wait}ms</span>
              <span>Transfer {res.timings.download}ms</span>
            </div>
          )}
          {Object.keys(res.headers ?? {}).length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {Object.entries(res.headers).map(([k, v]) => (
                <span key={k} className="mono rounded bg-sheet px-2 py-0.5 text-[11px] text-ink-2 ring-1 ring-inset ring-line">
                  {k}: {String(v).slice(0, 48)}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------- Hero Live Outage Film ---------- */

const REPLAY = [
  ["10:03:41", "Paris · CDG", "Checkout API answered 503 in 1,204 ms.", "fail"],
  ["10:03:52", "Atlanta · ATL", "Second region confirms 503. Quorum met.", "fail"],
  ["10:04:03", "Frankfurt · FRA", "Third region confirms. False alarm ruled out.", "fail"],
  ["10:04:12", "Attribution", "Flutterwave status degraded since 10:02 — likely upstream.", "cause"],
  ["10:04:13", "Escalation", "Primary on-call paged once; deploy a1b2c3f correlated (6m prior).", "alert"],
  ["10:04:14", "Status Seal", "Customer update drafted & ready for SHA-256 publication.", "told"],
];

function ReplayConsole() {
  const ref = useRef(null);
  const [step, setStep] = useState(0);
  const [runId, setRunId] = useState(0);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setStep(REPLAY.length);
      return;
    }
    let timer;
    let i = 0;
    setStep(0);
    const next = () => {
      i += 1;
      setStep(i);
      if (i < REPLAY.length) timer = setTimeout(next, 680);
    };
    timer = setTimeout(next, 280);
    return () => clearTimeout(timer);
  }, [runId]);

  return (
    <div ref={ref} className="sheet overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-grid px-4 py-3 sm:px-5">
        <span className="flex items-center gap-2.5 text-[13.5px] font-[640] text-ink">
          <span className={`size-2 rounded-full ${step >= 1 && step < REPLAY.length ? "bg-down pulse" : "bg-up"}`} aria-hidden />
          Checkout API · First-minute triage
        </span>
        <div className="flex items-center gap-2">
          <span className="label">33s capture</span>
          {step >= REPLAY.length && (
            <button type="button" onClick={() => setRunId((n) => n + 1)} className="mono rounded-[6px] border border-line-2 bg-sheet px-2 py-0.5 text-[11px] font-[600] text-ink-2 hover:text-ink">
              Replay
            </button>
          )}
        </div>
      </div>

      <div className="px-4 pt-3.5 sm:px-5">
        <SampleTrace seed={11} out={step >= 1 ? [[0.84, 1, "down"]] : []} height={76} />
      </div>

      <ol className="mt-3 border-t border-line divide-y divide-line" aria-live="polite">
        {REPLAY.map(([at, who, what, kind], i) => {
          const shown = i < step;
          return (
            <li
              key={at}
              className="grid grid-cols-[62px_minmax(0,1fr)] sm:grid-cols-[66px_104px_minmax(0,1fr)] gap-x-3 gap-y-0.5 px-4 py-2.5 text-[12.5px] sm:px-5"
            >
              <Mono className="text-muted">{shown ? at : "—:—:—"}</Mono>
              <span className={`font-[630] truncate ${!shown ? "text-muted" : kind === "fail" ? "text-down" : kind === "cause" ? "text-warn" : "text-brand"}`}>{who}</span>
              <span className={`col-span-2 sm:col-span-1 ${shown ? "text-ink-2" : "text-muted"}`}>{shown ? what : "Awaiting probe telemetry…"}</span>
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-grid/60 px-4 py-2.5 text-[12px] sm:px-5">
        <span className="text-muted">
          {step >= REPLAY.length ? "All 5 outage questions answered before anyone opens a laptop." : "Correlating probes, dependencies, and deploys…"}
        </span>
        <Mark s={step >= REPLAY.length ? "up" : "slow"} word={step >= REPLAY.length ? "5 / 5 answered" : `${step} / ${REPLAY.length}`} />
      </div>
    </div>
  );
}

/* ---------- Landing Page ---------- */

const QUESTIONS = [
  ["Is it real?", "Every failure is verified from a second independent region before anyone is paged. Transient local packet loss never wakes an engineer at 3 a.m."],
  ["Is it us, or them?", "Beacon polls the status feeds of your upstream providers (Paystack, Flutterwave, Cloudflare, Stripe) and flags upstream degradation automatically."],
  ["What changed?", "CI/CD deploys, feature flags, DNS edits, and config changes are correlated against the exact minute latency spiked or checks failed."],
  ["Who is affected?", "Pinpoints which regions, cities, and API journey steps are failing — never a vague “site is down” alert."],
  ["Have customers been told?", "Drafts a plain-language customer notice from verified facts and seals every published update into a SHA-256 hash chain."],
];

function Tile({ eyebrow, title, text, children, className = "" }) {
  return (
    <div className={`sheet card-link flex flex-col justify-between overflow-hidden p-5 sm:p-6 ${className}`}>
      <div>
        {eyebrow && <p className="label text-brand!">{eyebrow}</p>}
        <h3 className="h-sub mt-1.5 text-[17.5px] text-ink">{title}</h3>
        <p className="mt-2 max-w-[44ch] text-[13.8px] leading-[1.6] text-ink-2">{text}</p>
      </div>
      {children && <div className="mt-5">{children}</div>}
    </div>
  );
}

const chip = "inline-flex items-center gap-1.5 rounded-[7px] bg-raise px-2.5 py-1 text-[12px] font-[550] text-ink-2 ring-1 ring-inset ring-line";

export function Home() {
  const live = useLoad("/v1/regions", { every: 60_000 });
  const regions = live.data?.regions ?? [];
  const totalChecksHour = regions.reduce((s, r) => s + r.checks_last_hour, 0);

  useEffect(() => {
    document.title = "Beacon — Uptime, incidents & verifiable status pages";
    const id = location.hash.slice(1);
    if (id) requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
  }, []);

  return (
    <div className="min-h-svh overflow-x-clip">
      <SiteBar />
      <main>
        {/* Executive Split Hero (Ajo-caliber hierarchy & immediate live demo access) */}
        <section className="border-b border-line bg-sheet/50">
          <div className="wrap grid items-center gap-10 py-10 md:py-16 lg:grid-cols-[1fr_1.08fr] lg:gap-12">
            <div>
              <a href="/watcher" className="inline-flex min-h-8 items-center gap-2 rounded-full border border-line-2 bg-sheet px-3.5 py-1 text-[12.5px] font-[560] text-ink-2 transition-colors hover:border-brand/40 hover:text-ink">
                <span className="size-2 rounded-full bg-up" aria-hidden />
                <span>{regions.length ? `Checking live from ${regions.length} global regions` : "Multi-region quorum · SHA-256 sealed status"}</span>
                <Icon d={I.arrow} className="size-3.5 text-muted" />
              </a>

              <h1 className="h-display mt-5 text-[36px] sm:text-[48px] lg:text-[56px]">
                Know the moment it breaks. <span className="text-brand">Answer the first minute.</span>
              </h1>

              <p className="mt-5 max-w-[46ch] text-[16px] leading-[1.62] text-ink-2 md:text-[17.5px]">
                Beacon watches your web apps, multi-step API journeys, TCP &amp; TLS sockets, DNS records, and inbound Sentry / Grafana alerts — confirming outages across 6 global regions, paging on-call once, and sealing your status history with SHA-256.
              </p>

              <div className="mt-7 flex flex-wrap gap-3">
                <a href="/signup" className="btn btn-lg w-full sm:w-auto">
                  Start free workspace <Icon d={I.arrow} />
                </a>
                <a href="/demo" className="btn btn-line btn-lg w-full sm:w-auto">
                  Try the live demo
                </a>
              </div>
              <p className="mt-3 text-[13px] text-muted">
                No account needed for the Kola Foods live demo. Free in early access — first checks run under 60 seconds.
              </p>

              <dl className="mt-7 grid grid-cols-1 divide-y divide-line rounded-[10px] border border-line bg-sheet sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                <div className="px-4 py-3">
                  <dt className="text-[13.5px] font-[640] text-ink">2+ region quorum</dt>
                  <dd className="mt-0.5 text-[12.5px] text-muted">Zero single-node false alarms</dd>
                </div>
                <div className="px-4 py-3">
                  <dt className="text-[13.5px] font-[640] text-ink">5 instant answers</dt>
                  <dd className="mt-0.5 text-[12.5px] text-muted">Deploys &amp; providers correlated</dd>
                </div>
                <div className="px-4 py-3">
                  <dt className="text-[13.5px] font-[640] text-ink">SHA-256 sealed</dt>
                  <dd className="mt-0.5 text-[12.5px] text-muted">Verified in any browser</dd>
                </div>
              </dl>
            </div>

            <div>
              <ReplayConsole />
            </div>
          </div>
        </section>

        {/* Live Global Checker Telemetry */}
        <section className="border-b border-line py-16 lg:py-22">
          <div className="wrap">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <Label className="text-brand!">Global Probe Telemetry</Label>
                <h2 className="h-title mt-2 text-[28px] md:text-[34px]">Every check names the exact city it ran in.</h2>
              </div>
              <a href="/watcher" className="btn btn-line btn-sm">Inspect live checkers <Icon d={I.arrow} /></a>
            </div>

            <div className="sheet mt-7 overflow-hidden p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
                <span className="flex items-center gap-2 text-[13.5px] font-[620] text-ink">
                  <span className="size-2 rounded-full bg-signal" aria-hidden />
                  Live regional probes
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {regions.length > 0 ? (
                    regions.map((r) => (
                      <span key={r.region} className="mono rounded-[6px] bg-raise px-2.5 py-1 text-[11.5px] text-ink-2 ring-1 ring-inset ring-line">
                        {regionName(r.region)}{r.colo ? ` · ${city(r.colo)}` : ""}
                      </span>
                    ))
                  ) : (
                    <span className="mono text-[12px] text-muted">Connecting to probe telemetry…</span>
                  )}
                </div>
              </div>
              <div className="rounded-[10px] border border-line bg-grid p-2 sm:p-4">
                <LiveWorld regions={regions} />
              </div>
              {totalChecksHour > 0 && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[13px] text-muted">
                  <span>Real-time distributed verification across Cloudflare regional Durable Objects.</span>
                  <span className="mono font-[620] text-ink">{num(totalChecksHour)} checks executed in the last hour</span>
                </div>
              )}
            </div>

            <InstantPingBar />
          </div>
        </section>

        {/* Five Questions of the First Minute */}
        <section id="how" className="border-b border-line bg-sheet/40 py-18 lg:py-24">
          <div className="wrap grid gap-12 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:items-start">
            <div className="lg:sticky lg:top-24">
              <Label className="text-brand!">The First Minute</Label>
              <h2 className="h-title mt-2.5 text-[28px] md:text-[36px]">
                Every uptime tool says “502 Bad Gateway”. Beacon answers the next five questions.
              </h2>
              <p className="mt-4 max-w-[44ch] text-[15px] leading-[1.65] text-ink-2">
                When an alert fires, responders waste the first ten minutes opening five tabs: region checks, cloud status pages, GitHub deploys, Slack threads, and customer support. Beacon assembles all five into the incident the second it opens.
              </p>
              <div className="mt-6 flex flex-wrap gap-2.5">
                <a href="/demo" className="btn">Inspect a real incident in Demo <Icon d={I.arrow} /></a>
                <a href="/s/kola-foods" className="btn btn-line">View Kola Foods status</a>
              </div>
            </div>

            <ol className="grid gap-3.5">
              {QUESTIONS.map(([q, a], i) => (
                <li key={q} className="sheet grid grid-cols-[38px_minmax(0,1fr)] gap-4 p-5">
                  <span className="mono grid size-9 place-items-center rounded-[8px] bg-[var(--brand-tint)] text-[12.5px] font-[700] text-brand ring-1 ring-inset ring-[var(--brand-line)]">
                    0{i + 1}
                  </span>
                  <div>
                    <h3 className="text-[16px] font-[640] text-ink">{q}</h3>
                    <p className="mt-1 text-[14px] leading-[1.6] text-ink-2">{a}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Complete Capability Grid (Zero Soon Stubs) */}
        <section id="features" className="border-b border-line py-18 lg:py-24">
          <div className="wrap">
            <Label className="text-brand!">Complete Reliability Suite</Label>
            <h2 className="h-title mt-2.5 max-w-[20em] text-[28px] md:text-[36px]">
              Synthetic journeys, DNS &amp; TLS watch, on-call rotas, and tamper-evident status pages in one calm workspace.
            </h2>

            <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              <Tile
                eyebrow="Synthetic Flows & GitOps"
                title="API journeys, cURL & OpenAPI sync"
                text="Paste any curl command or OpenAPI 3.x spec, extract $.data.token, expand {{$uuid}} dynamic vars, and assert JSONPath, headers, and regexes."
              >
                <div className="grid gap-1.5 text-[12.5px]">
                  {[["1. POST /login", "200 · kept token"], ["2. GET /orders", "200 · $.ok == true"], ["3. GET /orders/{{order_id}}", "200 · 142 ms"]].map(([stepName, res]) => (
                    <div key={stepName} className="flex items-center justify-between rounded-[8px] border border-line bg-grid px-3 py-2">
                      <Mono className="text-ink">{stepName}</Mono>
                      <span className="mono text-[11.5px] text-up">{res}</span>
                    </div>
                  ))}
                </div>
              </Tile>

              <Tile
                eyebrow="Layer-4, DNS & Inbound"
                title="TCP/TLS ports, DNS & Sentry webhooks"
                text="Probe PostgreSQL (5432), Redis (6379), and custom TCP/TLS sockets across 6 continents, verify DNS-over-HTTPS, or ingest Sentry, Grafana & GitHub alerts."
              >
                <div className="flex flex-wrap gap-1.5">
                  {["TCP / TLS Sockets", "DNS A · AAAA · MX · TXT", "Sentry & Grafana In", "TLS & RDAP Expiry", "Cron Heartbeats"].map((c) => (
                    <span key={c} className={chip}>{c}</span>
                  ))}
                </div>
              </Tile>

              <Tile
                eyebrow="Incident Response & SRE"
                title="On-call rotas, .ics & SRE error budgets"
                text="Sync rotas into Google or Apple Calendar (.ics), halt escalation with 1-tap signed links, and track 30-day Google SRE multi-window burn rates."
              >
                <div className="grid gap-1.5 text-[12.5px]">
                  {[["0m", "Primary SRE Rota", "up", "Acked"], ["5m", "Platform Lead", "muted", "Halted"]].map(([m, who, s, w]) => (
                    <div key={m} className="flex items-center justify-between rounded-[8px] border border-line bg-grid px-3 py-2">
                      <span><Mono className="text-muted">{m}</Mono> · {who}</span>
                      <Mark s={s === "up" ? "up" : "waiting"} word={w} />
                    </div>
                  ))}
                </div>
              </Tile>

              <Tile
                eyebrow="Root-Cause Context"
                title="Deploy & provider correlation"
                text="Pipe deploys from GitHub Actions with a single curl call and link upstream status pages. Incidents surface recent changes and upstream outages side by side."
              >
                <div className="rounded-[8px] border border-down/30 bg-down/[0.06] px-3.5 py-2.5 text-[12.5px]">
                  <div className="flex justify-between font-[620] text-ink"><span>Deploy a8f31c2</span><Mono className="text-muted">6m before</Mono></div>
                  <p className="mt-0.5 text-ink-2">checkout: adjust gateway retry timeout</p>
                </div>
              </Tile>

              <Tile
                eyebrow="Alert Delivery"
                title="5 native channels, delivered once"
                text="Transactional outbox fan-out with exponential backoff across Email, Slack, Discord, Telegram, and HMAC-SHA256 signed webhooks — zero duplicate alerts."
              >
                <div className="flex flex-wrap gap-1.5">
                  {["Email", "Slack", "Discord", "Telegram", "Signed Webhooks"].map((c) => (
                    <span key={c} className={chip}>{c}</span>
                  ))}
                </div>
              </Tile>

              <Tile
                eyebrow="Cryptographic Trust"
                title="Status history nobody can rewrite"
                text="Every incident opening, customer update, maintenance window, and postmortem is SHA-256 hash-chained and independently verifiable inside any customer's browser."
              >
                <div className="rounded-[8px] border border-line bg-grid px-3.5 py-2.5">
                  <div className="flex items-center justify-between text-[12.5px] font-[620]">
                    <span>Kola Foods status</span>
                    <span className="mono text-[11px] text-up">Sealed · verified</span>
                  </div>
                  <div className="mt-2 flex h-4 gap-[2px]">
                    {Array.from({ length: 36 }, (_, d) => (
                      <span key={d} className={`grow rounded-[2px] ${d === 29 ? "bg-down" : d === 14 ? "bg-warn-mark" : "bg-up"}`} />
                    ))}
                  </div>
                </div>
              </Tile>
            </div>
          </div>
        </section>

        {/* Closing Executive Callout */}
        <section className="py-16 lg:py-22">
          <div className="wrap">
            <div className="night-island rounded-[18px] px-6 py-12 text-center md:px-14 md:py-16">
              <p className="label text-[#93c5fd]!">Ready in 60 seconds</p>
              <h2 className="h-title mx-auto mt-2.5 max-w-[18em] text-[28px] text-white md:text-[38px]">
                Know before your customers do — with the evidence already attached.
              </h2>
              <p className="mx-auto mt-3.5 max-w-[42ch] text-[15px] text-slate-300">
                Create your workspace in under a minute, or jump straight into the live Kola Foods workspace with zero sign-up.
              </p>
              <div className="mt-7 flex flex-wrap justify-center gap-3">
                <a href="/signup" className="btn btn-lg">Start free workspace <Icon d={I.arrow} /></a>
                <a href="/demo" className="btn btn-line btn-lg border-slate-600! bg-slate-800/80! text-white! hover:bg-slate-700!">
                  Explore live demo
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>
      <SiteFoot />
    </div>
  );
}

/* ---------- Pricing ---------- */

export function Pricing() {
  useEffect(() => void (document.title = "Pricing · Beacon"), []);
  return (
    <div className="min-h-svh">
      <SiteBar />
      <main className="wrap py-14 pb-22">
        <div className="max-w-[640px]">
          <Label className="text-brand!">Transparent Plans</Label>
          <h1 className="h-display mt-2.5 text-[36px] md:text-[46px]">Every plan answers the first minute.</h1>
          <p className="mt-3 text-[15.5px] leading-[1.6] text-ink-2">
            Start free during early access with multi-region checks, API journeys, DNS &amp; TLS watch, on-call rotas, and a sealed status page included.
          </p>
        </div>

        <div className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {plans.map((p, i) => (
            <div key={p.name} className={`sheet flex flex-col p-6 ${i === 2 ? "border-brand ring-2 ring-brand/20" : ""}`}>
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="h-sub text-[19px]">{p.name}</h2>
                {i === 2 && <span className="pill-badge text-brand">Recommended</span>}
              </div>
              <p className="mt-1 text-[13px] text-muted">{p.for}</p>
              <p className="mt-5 h-title text-[30px]">{p.price}{p.monthly && <span className="text-[13.5px] font-[480] text-muted"> / month</span>}</p>
              {p.naira && p.monthly && <p className="mt-0.5 text-[12.5px] text-muted">or {p.naira}/mo · 2 months free annually</p>}
              <ul className="mt-5 grid gap-2.5 text-[13.5px]">
                {p.items.map((x) => {
                  const clean = x.replace(/^Soon · /, "");
                  const roadmap = x.startsWith("Soon · ");
                  return (
                    <li key={x} className={`flex items-start gap-2 ${roadmap ? "text-muted" : "text-ink-2"}`}>
                      <Icon d={roadmap ? I.pulse : I.check} className={`mt-0.5 size-3.5 ${roadmap ? "text-muted" : "text-brand"}`} />
                      <span>{clean}{roadmap ? " (roadmap)" : ""}</span>
                    </li>
                  );
                })}
              </ul>
              <a href={i === 3 ? "/demo" : "/signup"} className={`btn mt-auto ${i === 2 ? "" : "btn-line"}`} style={{ marginTop: 26 }}>
                {i === 3 ? "Explore enterprise demo" : "Start free"}
              </a>
            </div>
          ))}
        </div>
        <p className="mt-5 text-[13px] text-muted">
          Pay in NGN or USD when billing opens. During early access every workspace runs free with no card required.
        </p>
      </main>
      <SiteFoot />
    </div>
  );
}

/* ---------- Sign In & Sign Up ---------- */

const WORDS = {
  BAD_CREDENTIALS: "Wrong email or password.",
  EMAIL_TAKEN: "An account already uses that email. Sign in instead.",
};

export function SignIn({ mode }) {
  const loc = useLocation();
  const next = new URLSearchParams(loc.split("?")[1] ?? "").get("next");
  const up = mode === "up";
  const [f, setF] = useState({ name: "", email: "", password: "", org: "" });
  useEffect(() => void (document.title = up ? "Create your account · Beacon" : "Sign in · Beacon"), [up]);

  const go = useAction(async () => {
    forgetMe();
    if (up) {
      const out = await api.post("/v1/signup", { name: f.name.trim(), email: f.email.trim(), password: f.password, org: f.org.trim() });
      navigate(`/welcome/${out.org}`);
    } else {
      await api.post("/v1/signin", { email: f.email.trim(), password: f.password });
      const me = await api.get("/v1/me");
      const safe = next && (next.startsWith("/o/") || next.startsWith("/invite/")) ? next : null;
      navigate(safe ?? (me.orgs[0] ? `/o/${me.orgs[0].slug}` : "/"));
    }
  });

  const err = (k) => (go.error instanceof ApiError ? go.error.about(k) : undefined);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  return (
    <div className="min-h-svh grid lg:grid-cols-[1fr_1.05fr]">
      <div className="flex flex-col px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <a href="/"><Wordmark /></a>
          <ThemeToggle className="size-9!" />
        </div>

        <div className="my-auto w-full max-w-[400px] self-center py-10">
          <Label className="text-brand!">{up ? "New Workspace" : "Workspace Access"}</Label>
          <h1 className="h-title mt-2 text-[30px]">{up ? "Create your Beacon account" : "Sign in to Beacon"}</h1>
          <p className="mt-1.5 text-[14px] text-ink-2">
            {up ? "No card required. Your first multi-region checks run within a minute." : "Enter your credentials to open your reliability board."}
          </p>

          <form className="mt-6 grid gap-4" onSubmit={(e) => { e.preventDefault(); go.run(); }}>
            {up && <Field label="Your name" error={err("name")}><input className="field" value={f.name} onChange={set("name")} required autoComplete="name" /></Field>}
            <Field label="Work email" error={err("email")}><input className="field" type="email" value={f.email} onChange={set("email")} required autoComplete="email" /></Field>
            <Field label="Password" error={err("password") && (up ? "Use at least 10 characters." : err("password"))} hint={up ? "At least 10 characters" : undefined}>
              <input className="field" type="password" value={f.password} onChange={set("password")} required minLength={up ? 10 : 1} autoComplete={up ? "new-password" : "current-password"} />
            </Field>
            {up && <Field label="Company or team" error={err("org")} hint="Your public status page will be named after it"><input className="field" value={f.org} onChange={set("org")} required autoComplete="organization" /></Field>}
            <button className="btn btn-lg" disabled={go.busy}>{go.busy ? (up ? "Creating…" : "Signing in…") : up ? "Create account" : "Sign in"}</button>
            {go.error && !err("name") && !err("email") && !err("password") && !err("org") && (
              <p role="alert" className="text-[13.5px] text-down">{WORDS[go.error.code] ?? go.error.message}</p>
            )}
          </form>

          <div className="mt-5 border-t border-line pt-5">
            <a href="/demo" className="btn btn-line w-full justify-center">
              <Icon d={I.play} className="size-3.5 text-brand" />
              Explore Kola Foods live demo (no sign-up)
            </a>
          </div>

          <p className="mt-5 text-[13.5px] text-ink-2">
            {up ? "Already have an account? " : "New to Beacon? "}
            <a href={up ? "/signin" : "/signup"} className="font-[630] text-brand hover:underline">{up ? "Sign in" : "Create an account"}</a>
          </p>
          {!up && <p className="mt-2 text-[13.5px]"><a href="/forgot" className="text-muted underline underline-offset-2 hover:text-ink">Forgot your password?</a></p>}
        </div>
      </div>

      <aside className="night-island relative hidden lg:flex flex-col justify-between overflow-hidden border-l border-line p-12">
        <div className="flex items-center justify-between">
          <span className="mono rounded-full border border-slate-700 bg-slate-800/80 px-3 py-1 text-[11.5px] text-slate-300">
            Quorum verification · SHA-256 audit log
          </span>
          <span className="mono text-[12px] text-emerald-400">● 99.98% 30d</span>
        </div>

        <div className="my-auto py-8">
          <div className="rounded-[12px] border border-slate-800 bg-slate-900/75 p-5">
            <SampleTrace seed={11} out={[[0.86, 1, "down"]]} height={130} grid={false} ink="#60a5fa" />
            <div className="mt-4 grid grid-cols-3 gap-3 border-t border-slate-800 pt-4 text-[12.5px]">
              <div><p className="text-slate-400">Confirmed</p><p className="mt-0.5 font-[650] text-white">3 regions · 22s</p></div>
              <div><p className="text-slate-400">Likely cause</p><p className="mt-0.5 font-[650] text-amber-300">Upstream gateway</p></div>
              <div><p className="text-slate-400">Escalation</p><p className="mt-0.5 font-[650] text-emerald-400">Acked in 1m 35s</p></div>
            </div>
          </div>

          <blockquote className="mt-8">
            <p className="h-title text-[25px] leading-[1.25] text-white">
              “Told once, with the answer attached. I knew it was the payment provider before I opened my laptop.”
            </p>
            <footer className="mt-3 text-[13px] text-slate-400">Built for calm on-call rotations across engineering teams.</footer>
          </blockquote>
        </div>

        <p className="mono text-[11.5px] text-slate-400">Lagos · London · Frankfurt · Ashburn · Singapore</p>
      </aside>
    </div>
  );
}

/* ---------- First 5 Minutes Onboarding Wizard ---------- */

export function Welcome() {
  const { org, me } = useOrg();
  const [step, setStep] = useState(1);
  const [url, setUrl] = useState("https://");
  const [monitorId, setMonitorId] = useState(null);
  const live = useLoad("/v1/regions");
  const watch = useAction(async () => {
    const regions = (live.data?.regions ?? []).map((r) => r.region);
    const host = (() => { try { return new URL(url.trim()).host; } catch { return "My site"; } })();
    const out = await api.post(`/v1/orgs/${org.slug}/monitors`, { name: host, url: url.trim(), interval_seconds: 60, ...(regions.length ? { regions } : {}) });
    setMonitorId(out.monitor.id);
  });
  const mon = useLoad(monitorId ? `/v1/orgs/${org.slug}/monitors/${monitorId}` : null, { every: 4000 });
  const [email, setEmail] = useState(me.email);
  const [channelDone, setChannelDone] = useState(false);
  const channel = useAction(async () => {
    await api.post(`/v1/orgs/${org.slug}/channels`, { kind: "email", target: email.trim() });
    setChannelDone(true);
  });
  const summary = useLoad(step === 3 ? `/status/${org.slug}/summary.json` : null);
  const [team, setTeam] = useState("");
  const [added, setAdded] = useState([]);
  const invite = useAction(async () => {
    const out = [];
    for (const e of team.split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean)) {
      try {
        const r = await api.post(`/v1/orgs/${org.slug}/members`, { email: e, role: "responder" });
        out.push([e, r.invited ? (r.emailed ? "invited by email; the link works for 7 days" : "invited, but Beacon can't send email right now") : "added as a responder, and told by email"]);
      } catch (err) {
        out.push([e, err.message]);
      }
    }
    setAdded(out);
  });
  const results = mon.data?.results ?? [];
  const wanted = mon.data?.monitor.regions ?? [];
  const firstBy = (r) => results.filter((x) => x.region === r).at(-1);
  useEffect(() => void (document.title = "Welcome · Beacon"), []);

  return (
    <div className="min-h-svh">
      <header className="border-b border-line bg-sheet">
        <div className="wrap flex h-14 items-center justify-between">
          <Wordmark />
          <div className="flex items-center gap-3">
            <Mono className="text-muted">step {step} of 4</Mono>
            <ThemeToggle className="size-8!" />
          </div>
        </div>
      </header>
      <div className="h-1 bg-raise"><div className="h-full bg-brand transition-[width] duration-300" style={{ width: `${step * 25}%` }} /></div>
      <main className="wrap max-w-[820px]! py-12">
        {step === 1 && (
          <section className="sheet p-6 sm:p-8 rise">
            <Label className="text-brand!">Step 1 · First Monitor</Label>
            <h1 className="h-title mt-2 text-[28px] sm:text-[32px]">What should Beacon watch first?</h1>
            <p className="mt-2 text-[15px] text-ink-2">
              Paste your website or an API health endpoint. Beacon starts checking it from {live.data?.regions.length ? `${live.data.regions.length} region${live.data.regions.length > 1 ? "s" : ""}` : "its regions"} straight away.
            </p>
            <form className="mt-6 flex flex-wrap gap-2.5" onSubmit={(e) => { e.preventDefault(); watch.run(); }}>
              <input className="field field-mono grow basis-[300px] min-h-[46px]!" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Address to watch" required inputMode="url" disabled={!!monitorId} />
              <button className="btn btn-lg" disabled={watch.busy || !!monitorId}>{monitorId ? "Watching" : watch.busy ? "Starting…" : "Start watching"}</button>
            </form>
            <Problem error={watch.error} className="mt-3" />
            {monitorId && (
              <div className="mt-7 rise">
                <ul className="divide-y divide-line rounded-[10px] border border-line bg-grid px-4">
                  {wanted.map((r) => {
                    const x = firstBy(r);
                    return (
                      <li key={r} className={`flex flex-wrap items-center justify-between gap-3 py-3 text-[14px] ${x ? "" : "opacity-55"}`}>
                        <span>{regionName(r)}{x?.colo && <span className="text-muted"> · ran in {city(x.colo)}</span>}</span>
                        <span className="flex items-center gap-3"><Mono>{x ? ms(x.latency_ms) : "waiting…"}</Mono>{x && <Mark s={x.ok ? "up" : "down"} word={x.status_code ? String(x.status_code) : "No answer"} />}</span>
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-4 text-[14px] text-ink-2">
                  {wanted.every((r) => firstBy(r))
                    ? <><span className="font-[630] text-ink">Every region answered.</span> Beacon checks again every minute.</>
                    : "First checks arrive within a minute. You can continue while probes report in."}
                </p>
              </div>
            )}
          </section>
        )}

        {step === 2 && (
          <section className="sheet p-6 sm:p-8 rise">
            <Label className="text-brand!">Step 2 · Alert Routing</Label>
            <h1 className="h-title mt-2 text-[28px] sm:text-[32px]">Who should hear about confirmed outages?</h1>
            <p className="mt-2 text-[15px] text-ink-2">When a failure is confirmed across regions, Beacon notifies this address once — and again when it recovers.</p>
            <form className="mt-6 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); channel.run(); }}>
              <Field label="Email for alerts" className="grow basis-[280px]"><input className="field" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required disabled={channelDone} /></Field>
              <button className="btn" disabled={channel.busy || channelDone}>{channelDone ? "Added" : channel.busy ? "Adding…" : "Add"}</button>
            </form>
            <Problem error={channel.error} className="mt-3" />
            <p className="mt-4 text-[13px] text-muted">Slack, Discord, Telegram, and HMAC-signed webhooks can be added anytime in On-Call → Alert Channels.</p>
          </section>
        )}

        {step === 3 && (
          <section className="sheet p-6 sm:p-8 rise">
            <Label className="text-brand!">Step 3 · Public Trust</Label>
            <h1 className="h-title mt-2 text-[28px] sm:text-[32px]">Your sealed status page is live.</h1>
            <p className="mt-2 text-[15px] text-ink-2">It reflects your active monitors and published incident updates automatically.</p>
            <div className="mt-6 rounded-[10px] border border-line bg-grid p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-[630]">{summary.data?.title ?? org.name} status</span>
                <a href={`/s/${org.slug}`} target="_blank" rel="noreferrer" className="mono text-brand underline break-all">{location.host}/s/{org.slug}</a>
              </div>
              {summary.data ? (
                <>
                  <p className={`mt-4 rounded-[8px] px-3.5 py-2 text-[14px] font-[630] text-white ${summary.data.status === "operational" ? "bg-up" : "bg-down"}`}>
                    {summary.data.status === "operational" ? "Everything is working" : "Something is down"}
                  </p>
                  {summary.data.components.map((c) => (
                    <div key={c.name} className="mt-3 flex justify-between text-[13.5px]">
                      <span>{c.name}</span>
                      <Mark s={c.status === "down" ? "down" : "up"} word={c.status === "down" ? "Down" : "Working"} />
                    </div>
                  ))}
                </>
              ) : <Loading rows={2} className="mt-4" />}
            </div>
          </section>
        )}

        {step === 4 && (
          <section className="sheet p-6 sm:p-8 rise">
            <Label className="text-brand!">Step 4 · Responders</Label>
            <h1 className="h-title mt-2 text-[28px] sm:text-[32px]">Bring in your team.</h1>
            <p className="mt-2 text-[15px] text-ink-2">Responders can inspect incident evidence, acknowledge alerts, and publish customer updates. Enter one email per line.</p>
            <textarea className="field mt-6 min-h-24" value={team} onChange={(e) => setTeam(e.target.value)} aria-label="Emails to add" placeholder={"tunde@yourcompany.com\nchioma@yourcompany.com"} />
            <button type="button" className="btn btn-line mt-3" onClick={() => invite.run()} disabled={invite.busy || !team.trim()}>{invite.busy ? "Adding…" : "Add them"}</button>
            {added.length > 0 && (
              <ul className="mt-4 divide-y divide-line text-[14px]">
                {added.map(([e, r]) => <li key={e} className="py-2"><span className="font-[580]">{e}</span> <span className="text-ink-2">{r}</span></li>)}
              </ul>
            )}
          </section>
        )}

        <div className="mt-8 flex justify-between">
          <button type="button" className="btn btn-ghost" onClick={() => setStep(Math.max(1, step - 1))} disabled={step === 1}>Back</button>
          {step < 4 ? (
            <button type="button" className="btn" onClick={() => setStep(step + 1)}>{step === 1 && !monitorId ? "Skip for now" : "Continue"}</button>
          ) : (
            <a href={`/o/${org.slug}`} className="btn">Open my board</a>
          )}
        </div>
      </main>
    </div>
  );
}

/* ---------- Live Regional Checkers (/watcher) ---------- */

export function Watcher() {
  const r = useLoad("/v1/regions", { every: 30_000 });
  useEffect(() => void (document.title = "Live regional checkers · Beacon"), []);
  const list = r.data?.regions ?? [];
  return (
    <div className="min-h-svh bg-paper">
      <SiteBar />
      <main className="wrap max-w-[980px]! py-12 pb-20">
        <Label className="text-brand!">Edge Infrastructure</Label>
        <h1 className="h-title mt-2 text-[30px] md:text-[38px]">Beacon's regional checkers, live</h1>
        <p className="mt-2 max-w-[640px] text-[15px] text-ink-2">
          Every region Beacon dispatches checks from, the physical data-centre city its latest run executed in, and live hourly check volume.
        </p>
        <div className="sheet mt-7 p-3 sm:p-5">
          <div className="rounded-[10px] border border-line bg-grid p-2 sm:p-4"><LiveWorld regions={list} /></div>
        </div>
        {r.data ? (
          list.length ? (
            <ul className="sheet mt-6 divide-y divide-line px-5">
              {list.map((x) => (
                <li key={x.region} className="grid gap-x-6 gap-y-1.5 py-3.5 text-[14px] sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_140px_130px] sm:items-center">
                  <span className="font-[610] text-ink">{regionName(x.region)}</span>
                  <span className="text-ink-2">{x.colo ? `${city(x.colo)} (${x.colo})` : "—"}</span>
                  <Mono className="text-muted">{num(x.checks_last_hour)} checks / h</Mono>
                  <Mark s={Date.now() - new Date(x.last_at) < 120_000 ? "up" : "late"} word={`last ${ago(x.last_at)}`} />
                </li>
              ))}
            </ul>
          ) : <p className="mt-8 text-[14.5px] text-down">No checker has reported in the last 10 minutes.</p>
        ) : r.error ? <Problem error={r.error} className="mt-8" /> : <Loading className="mt-6" />}
        <p className="mt-6 text-[13px] text-muted">
          Honest routing note: Cloudflare places each Durable Object inside its nearest regional data centre — every check records the exact airport code where execution occurred.
        </p>
      </main>
      <SiteFoot />
    </div>
  );
}

/* ---------- 404 & /app Redirect ---------- */

export function NotFound() {
  useEffect(() => void (document.title = "Nothing here · Beacon"), []);
  return (
    <div className="min-h-svh bg-paper flex flex-col">
      <SiteBar />
      <main className="wrap grow flex flex-col justify-center py-20">
        <Label>404 · Not found</Label>
        <h1 className="h-display mt-2.5 text-[36px] md:text-[46px]">This address isn't answering.</h1>
        <p className="mt-3 text-[15px] text-ink-2">There is no screen or status page at this path.</p>
        <div className="mt-6 flex flex-wrap gap-2.5">
          <a href="/app" className="btn">Go to my board</a>
          <a href="/demo" className="btn btn-line">Try live demo</a>
          <a href="/" className="btn btn-ghost">Beacon home</a>
        </div>
      </main>
    </div>
  );
}

export function AppHome() {
  useEffect(() => {
    api.get("/v1/me").then(
      (me) => navigate(me.orgs[0] ? `/o/${me.orgs[0].slug}` : "/signup", { replace: true }),
      () => navigate("/signin", { replace: true }),
    );
  }, []);
  return <ShellSkeleton />;
}
