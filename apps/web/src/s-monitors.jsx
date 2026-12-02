// Workspace Board, Monitor Detail, Monitor Creation/Editing (HTTP, Keyword, Multi-Step API, DNS Record, Heartbeat, TLS, Domain),
// API Journeys Hub, Dependencies, and What Changed.
import { useEffect, useMemo, useRef, useState } from "react";
import { fiveAnswers, kindWord } from "./answers";
import { ago, city, clock, dur, every, latestByRegion, ms, num, pct, regionName, since, when, where } from "./format";
import { api, ApiError, csv, download, navigate, useAction, useLoad } from "./lib";
import { ApiForm, ApiSteps } from "./s-api";
import { WatchDetail, WatchForm, watchLine } from "./s-watch";
import {
  App, Block, depMark, Empty, Field, I, Icon, Label, Loading, Mark,
  Mono, monitorMark, Problem, RegionMap, Stats, Tabs, ThemeToggle, toast, Trace, useOrg, Waterfall, Wordmark,
} from "./ui";

const spark = (s = []) => {
  const pts = Array(48).fill(null);
  for (const [a, v, fails] of s) if (a >= 0 && a < 48) pts[47 - a] = { ms: v, fails };
  return pts;
};

/* ---------- Onboarding Readiness Checklist ---------- */

const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private window */ } },
};

function GettingStarted({ monitors }) {
  const { org, base, me } = useOrg();
  const hideKey = `beacon:ready:${org.slug}`;
  const shareKey = `beacon:shared:${org.slug}`;
  const [hidden, setHidden] = useState(() => store.get(hideKey) === "hidden");
  const [shared, setShared] = useState(() => store.get(shareKey) === "yes");
  const get = (p) => (hidden || me.demo ? null : `/v1/orgs/${org.slug}/${p}`);
  const channels = useLoad(get("channels"));
  const rotas = useLoad(get("schedules"));
  const policies = useLoad(get("policies"));
  const members = useLoad(get("members"));
  const deps = useLoad(get("dependencies"));
  if (me.demo || hidden || ![channels, rotas, policies, members, deps].every((x) => x.data)) return null;

  const steps = [
    ["Watch your first site or API", monitors > 0, `${base}/monitors/new`, "Add a monitor; checks start within a minute"],
    ["Tell someone when it breaks", channels.data.channels.length > 0, `${base}/settings/channels`, "Slack, Discord, Telegram, email or a webhook"],
    ["Decide who is on call", rotas.data.schedules.length > 0, `${base}/oncall`, "A rota, so escalation knows who to page"],
    ["Escalate until someone answers", policies.data.policies.some((p) => p.monitors.length > 0), `${base}/settings/escalation`, "Make a policy, then choose it on a monitor"],
    ["Know when it is them, not you", deps.data.dependencies.length > 0, `${base}/dependencies`, "Link a service you rely on"],
    ["Bring in your team", members.data.members.length > 1, `${base}/settings/team`, "They join by email in one step"],
    ["Share your status page", shared, `/s/${org.slug}`, "Open it, then send the link to customers"],
  ];
  const done = steps.filter((s) => s[1]).length;
  if (done === steps.length) return null;
  const next = steps.findIndex((s) => !s[1]);

  return (
    <section className="sheet mb-6 overflow-hidden p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="h-sub text-[16px]">Get Beacon ready</h2>
          <p className="text-[13px] text-muted">{done} of {steps.length} done. Each step takes about a minute.</p>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => { store.set(hideKey, "hidden"); setHidden(true); }}>Hide</button>
      </div>
      <div className="mt-3.5 h-1.5 overflow-hidden rounded-full bg-raise">
        <div className="h-full rounded-full bg-brand transition-[width] duration-500" style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <ol className="mt-4 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map(([title, ok, href, hint], i) => (
          <li key={title}>
            <a
              href={href}
              target={href.startsWith("/s/") ? "_blank" : undefined}
              rel="noreferrer"
              onClick={() => { if (href.startsWith("/s/")) { store.set(shareKey, "yes"); setShared(true); } }}
              className={`card-link flex h-full gap-3 rounded-[10px] border p-3 ${
                ok ? "border-line bg-paper/50 opacity-75" : i === next ? "border-brand/45 bg-[var(--brand-tint)]" : "border-line bg-sheet"
              }`}
            >
              <span
                aria-hidden
                className={`grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-[700] ${
                  ok ? "bg-up/15 text-up" : i === next ? "bg-[var(--btn-bg)] text-white" : "bg-raise text-muted"
                }`}
              >
                {ok ? <Icon d={I.check} className="size-3.5" /> : i + 1}
              </span>
              <span className="min-w-0">
                <span className={`block text-[13.5px] font-[610] text-ink ${ok ? "line-through decoration-muted" : ""}`}>{title}</span>
                <span className="block text-[12px] text-muted">{ok ? "Done" : hint}</span>
              </span>
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ---------- Live Probe Map & Right-Hand Command Panel ---------- */

function BoardMap({ open }) {
  const live = useLoad("/v1/regions", { every: 60_000 });
  const regions = live.data?.regions ?? [];
  const failing = new Set(open.flatMap((i) => i.regions ?? []));
  if (!regions.length) return null;
  return (
    <section className="sheet p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3">
        <h2 className="h-sub text-[15px]">Where your checks run, live</h2>
        <span className="text-[13px] text-muted">{failing.size ? `${failing.size} region${failing.size > 1 ? "s" : ""} seeing a failure` : "Every region answering"}</span>
      </div>
      <RegionMap items={regions.map((r) => ({ region: r.region, colo: r.colo, bad: failing.has(r.region) }))} />
      <ul className="mt-3 flex flex-wrap gap-2">
        {regions.map((r) => (
          <li key={r.region}>
            <Mark s={failing.has(r.region) ? "down" : "up"} word={`${regionName(r.region)} · ${city(r.colo) ?? r.colo ?? "starting"}`} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function shortTarget(m) {
  if (m.dns) return `${m.dns.host} · ${m.dns.record_type}`;
  if (m.tcp) return `${m.tcp.host}:${m.tcp.port}`;
  if (m.inbound) return `${m.inbound.provider === "sentry" ? "Sentry" : m.inbound.provider} push webhook`;
  if (m.kind === "heartbeat") return `Every ${every(m.interval_seconds)}`;
  const clean = String(m.url ?? "").replace(/^https?:\/\//, "").replace(/\/$/, "");
  if (m.kind === "tls" || m.kind === "domain") return clean;
  return `${m.method ?? "GET"} ${clean}`;
}

const MONITOR_GRID = "md:grid-cols-[74px_98px_minmax(190px,1.75fr)_minmax(116px,1fr)_68px_60px_52px]";

function MonitorTableHeader() {
  return (
    <div className={`hidden md:grid ${MONITOR_GRID} items-center gap-x-3.5 border-b border-line bg-[var(--table-head-bg)] px-5 py-2.5`}>
      <Label>State</Label>
      <Label>Service</Label>
      <Label>Monitor</Label>
      <Label>24h latency</Label>
      <Label className="text-right">30d</Label>
      <Label className="text-right">p95</Label>
      <Label className="text-right">Every</Label>
    </div>
  );
}

const protoChip = "mono shrink-0 rounded-[5px] bg-[var(--brand-tint)] px-1.5 py-0.5 text-[10px] font-[580] text-brand ring-1 ring-inset ring-[var(--brand-line)]";

function MonitorRow({ m, open }) {
  const { base } = useOrg();
  const s = monitorMark(m);
  const pushMode = Boolean(m.inbound || m.kind === "heartbeat");
  return (
    <a
      href={`${base}/monitors/${m.id}`}
      className={`group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-2 border-b border-line px-5 py-[10.5px] last:border-b-0 ${MONITOR_GRID} transition-colors hover:bg-[var(--table-hover-bg)]`}
    >
      <span className="order-2 md:order-none justify-self-end md:justify-self-start">
        {m.in_maintenance ? <Mark s="late" word="Maint." /> : <Mark s={s} word={s === "down" && open ? `Down ${since(open.opened_at)}` : undefined} />}
      </span>
      <span className="hidden md:inline-flex min-w-0">
        <span className="truncate rounded-[5.5px] bg-raise px-2 py-0.5 text-[11.5px] font-[540] text-ink-2 ring-1 ring-inset ring-line">
          {m.component || "Core"}
        </span>
      </span>
      <span className="order-1 md:order-none min-w-0">
        <span className="flex items-center gap-1.5 min-w-0">
          <span className="truncate text-[14px] font-[580] text-ink group-hover:text-brand">{m.name}</span>
          {m.dns && <span className={protoChip}>DNS</span>}
          {m.tcp && <span className={protoChip}>{m.tcp.tls ? "TLS" : "TCP"}</span>}
          {m.inbound && <span className={protoChip}>Webhook</span>}
          {!m.dns && !m.tcp && m.kind === "api" && <span className={protoChip}>API</span>}
          {m.latency_spike && !m.paused && m.state === "up" && (
            <span className="mono shrink-0 rounded-[5px] bg-warn-mark/15 px-1.5 py-0.5 text-[10px] font-[600] text-warn">Spike</span>
          )}
        </span>
        <span className="mt-0.5 block truncate mono text-[11.5px] text-muted">{shortTarget(m)}</span>
      </span>
      <span className="order-3 col-span-2 md:col-span-1 md:order-none">
        {pushMode ? (
          <span className="inline-flex h-[25px] items-center gap-1.5 rounded-[5.5px] border border-dashed border-[var(--brand-line)] bg-[var(--brand-tint)]/55 px-2.5 mono text-[11px] text-brand">
            <span className="size-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
            <span>{m.inbound ? "Webhook · live" : "Cron · armed"}</span>
          </span>
        ) : (
          <Trace points={spark(m.spark)} height={26} grid={false} ink={m.paused ? "var(--color-muted)" : "var(--color-signal)"} label={`${m.name}: response time, last 24 hours`} />
        )}
      </span>
      <span className="order-4 md:order-none mono text-[12px] font-[510] text-ink md:text-right">
        <span className="md:hidden text-muted">30d </span>{pct(m.uptime_30d)}
      </span>
      <span className="order-5 md:order-none mono text-[12px] text-ink-2 md:text-right">
        <span className="md:hidden text-muted">p95 </span>{ms(m.p95_ms)}
      </span>
      <span className="hidden md:block mono text-[11.5px] text-right text-muted">{m.paused ? "paused" : every(m.interval_seconds)}</span>
    </a>
  );
}

function NowPanel({ open }) {
  const { org, base, incidents, can, reloadIncidents } = useOrg();
  const first = open[0];
  const detail = useLoad(first ? `/v1/orgs/${org.slug}/incidents/${first.number}` : null, { every: 20_000 });
  const deps = useLoad(`/v1/orgs/${org.slug}/dependencies`, { every: 60_000 });
  const changes = useLoad(`/v1/orgs/${org.slug}/changes`, { every: 60_000 });
  const rotas = useLoad(`/v1/orgs/${org.slug}/schedules`, { every: 60_000 });
  const liveRegions = useLoad("/v1/regions", { every: 60_000 });
  const ack = useAction(async () => {
    await api.post(`/v1/orgs/${org.slug}/incidents/${first.number}/ack`);
    toast("Acknowledged. Escalation has stopped.");
    detail.reload();
    reloadIncidents();
  });
  const inc = detail.data?.incident;
  const today = (changes.data?.changes ?? []).filter((c) => new Date(c.at) > Date.now() - 86_400_000);
  const regions = liveRegions.data?.regions ?? [];
  const failingRegions = new Set(open.flatMap((i) => i.regions ?? []));
  const lastResolved = incidents
    .filter((i) => i.status === "resolved")
    .sort((a, b) => new Date(b.resolved_at ?? b.opened_at) - new Date(a.resolved_at ?? a.opened_at))[0];
  const rotaFirst = rotas.data?.schedules?.[0];
  const depList = deps.data?.dependencies ?? [];

  return (
    <aside className="grid gap-4 content-start">
      {first ? (
        <section className="sheet overflow-hidden border-down/45 ring-1 ring-down/20">
          <div className="bg-down/[0.06] px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <Label className="text-down!">INC-{first.number}</Label>
              <Mono className="text-muted">{since(first.opened_at)}</Mono>
            </div>
            <h2 className="h-sub mt-1.5 text-[14.5px]">{first.title}</h2>
            <p className="mt-0.5 text-[12px] text-muted">
              {first.acknowledged_at ? `Acked ${ago(first.acknowledged_at)}` : "Unacknowledged"}{open.length > 1 ? ` · +${open.length - 1} open` : ""}
            </p>
          </div>
          {inc && (
            <dl className="grid text-[12.5px]">
              {fiveAnswers(inc, detail.data.updates).map(([q, a]) => (
                <div key={q} className="grid grid-cols-[104px_minmax(0,1fr)] gap-2.5 border-t border-line px-4 py-2">
                  <dt className="text-muted">{q}</dt>
                  <dd className="font-[560] text-ink">{a}</dd>
                </div>
              ))}
            </dl>
          )}
          <div className="flex flex-wrap gap-2 border-t border-line px-4 py-2.5">
            {can("responder") && (
              <button type="button" className={`btn btn-sm ${first.acknowledged_at ? "btn-line" : ""}`} onClick={() => ack.run()} disabled={!!first.acknowledged_at || ack.busy}>
                {first.acknowledged_at ? "Acknowledged" : ack.busy ? "Saving…" : "Acknowledge"}
              </button>
            )}
            <a href={`${base}/incidents/${first.number}`} className="btn btn-line btn-sm">Evidence →</a>
          </div>
          <Problem error={ack.error} className="px-4 pb-2.5" />
        </section>
      ) : (
        <section className="sheet overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-line bg-[var(--table-head-bg)] px-4 py-2.5">
            <h2 className="h-sub text-[13px] text-ink">Incident posture</h2>
            <Mark s="up" word="All clear" />
          </div>
          <dl className="divide-y divide-line text-[12.5px]">
            <div className="flex items-center justify-between gap-3 px-4 py-2.5">
              <dt className="text-muted">Latest resolved</dt>
              <dd className="truncate font-[540]">
                {lastResolved ? (
                  <a href={`${base}/incidents/${lastResolved.number}`} className="text-ink hover:text-brand hover:underline">
                    <Mono className="text-brand">INC-{lastResolved.number}</Mono>
                    {lastResolved.resolved_at ? ` · ${dur(new Date(lastResolved.resolved_at) - new Date(lastResolved.opened_at))}` : ""}
                  </a>
                ) : (
                  <span className="text-muted">None in 30d</span>
                )}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-2.5">
              <dt className="text-muted">On-call</dt>
              <dd className="truncate">
                {rotaFirst ? (
                  <a href={`${base}/oncall`} className="font-[540] text-ink hover:text-brand hover:underline">
                    {rotas.data.names[rotaFirst.now.user_id] ?? "Assigned"}
                  </a>
                ) : (
                  <a href={`${base}/oncall`} className="font-[540] text-brand hover:underline">Set rota →</a>
                )}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-2.5">
              <dt className="text-muted">Dependencies</dt>
              <dd className="truncate">
                {depList.length ? (
                  <a href={`${base}/dependencies`} className="font-[540] text-ink hover:text-brand hover:underline">
                    {depList.length} linked
                  </a>
                ) : (
                  <a href={`${base}/dependencies`} className="font-[540] text-brand hover:underline">Connect →</a>
                )}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-2.5">
              <dt className="text-muted">Deploys (24h)</dt>
              <dd className="truncate">
                <a href={`${base}/changes`} className="font-[540] text-brand hover:underline">
                  {today.length ? `${today.length} recorded →` : "Timeline →"}
                </a>
              </dd>
            </div>
          </dl>
        </section>
      )}

      {regions.length > 0 && (
        <section className="sheet overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-line bg-[var(--table-head-bg)] px-4 py-3">
            <h2 className="h-sub text-[13px] text-ink">Global probe mesh</h2>
            <Mono className="text-brand font-[580]">{regions.length} live</Mono>
          </div>
          <div className="p-3.5">
            <RegionMap items={regions.map((r) => ({ region: r.region, colo: r.colo, bad: failingRegions.has(r.region) }))} />
            <div className="mt-2.5 grid grid-cols-2 gap-1.5">
              {regions.map((r) => {
                const bad = failingRegions.has(r.region);
                return (
                  <span
                    key={r.region}
                    className={`inline-flex items-center gap-1.5 rounded-[5.5px] px-2 py-1 text-[11.5px] ring-1 ring-inset ${
                      bad ? "bg-down/10 text-down ring-down/30" : "bg-grid text-ink-2 ring-line"
                    }`}
                  >
                    <span className={`size-1.5 shrink-0 rounded-full ${bad ? "bg-down" : "bg-up"}`} aria-hidden />
                    <span className="mono text-[10px] text-muted">{r.region}</span>
                    <span className="truncate">{city(r.colo) ?? regionName(r.region)}</span>
                  </span>
                );
              })}
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-line bg-[var(--table-head-bg)] px-4 py-2.5 text-[12px]">
            <span className="text-muted">SHA-256 history</span>
            <a href={`${base}/settings/audit`} className="inline-flex items-center gap-1 font-[560] text-brand hover:underline">
              <Icon d={I.seal} className="size-3.5" />Audit seal →
            </a>
          </div>
        </section>
      )}
    </aside>
  );
}

function playAlertChime() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.56);
  } catch {}
}

function WarRoom({ org, base, monitors, stats, open, openBy, onExit }) {
  const [audio, setAudio] = useState(false);
  const [nowTick, setNowTick] = useState(() => new Date());
  const prevOpenCount = useRef(open.length);

  useEffect(() => {
    const t = setInterval(() => setNowTick(new Date()), 1000);
    const k = (e) => e.key === "Escape" && onExit();
    addEventListener("keydown", k);
    return () => {
      clearInterval(t);
      removeEventListener("keydown", k);
    };
  }, [onExit]);

  useEffect(() => {
    if (audio && open.length > prevOpenCount.current) {
      playAlertChime();
      try {
        if ("Notification" in window && Notification.permission === "granted") {
          new Notification(`${org.name} · Incident Opened`, {
            body: open[0]?.title ?? `${open.length} active incident(s)`,
          });
        }
      } catch {}
    }
    prevOpenCount.current = open.length;
  }, [audio, open, org.name]);

  const live = monitors.filter((m) => !m.paused);
  const good = live.filter((m) => m.state === "up").length;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-paper p-4 sm:p-6" role="dialog" aria-label="Operations Command View">
      <div className="mx-auto max-w-[1600px]">
        <header className="sheet flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Wordmark iconOnly />
            <div>
              <p className="text-[15px] font-[680] text-ink">{org.name} · Command Wall</p>
              <p className="mono text-[12px] text-muted">
                {good}/{live.length} healthy · {num(stats.checks_last_hour)} checks/hr · {stats.regions} regions · {clock(nowTick)}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={`btn btn-sm ${audio ? "" : "btn-line"}`}
              onClick={() => {
                const next = !audio;
                setAudio(next);
                if (next) {
                  playAlertChime();
                  try {
                    if ("Notification" in window && Notification.permission === "default") {
                      Notification.requestPermission?.();
                    }
                  } catch {}
                }
              }}
            >
              {audio ? "Audio & OS alerts armed" : "Arm audio & OS alerts"}
            </button>
            <ThemeToggle className="size-8!" />
            <button type="button" className="btn btn-line btn-sm" onClick={onExit}>
              Exit Command View
            </button>
          </div>
        </header>

        {open.length > 0 && (
          <div className="mt-4 rounded-[12px] border border-down/45 bg-down/10 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <Label className="text-down!">{open.length} Active Incident{open.length > 1 ? "s" : ""}</Label>
              <p className="h-sub mt-1 text-[18px] text-ink">{open.map((i) => `INC-${i.number}: ${i.title}`).join(" · ")}</p>
            </div>
            <a href={`${base}/incidents/${open[0].number}`} className="btn btn-red btn-sm">Open Triage Evidence</a>
          </div>
        )}

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {monitors.map((m) => {
            const s = monitorMark(m);
            const inc = openBy.get(m.id);
            return (
              <a
                key={m.id}
                href={`${base}/monitors/${m.id}`}
                className={`sheet p-4 transition-colors hover:border-line-2 ${s === "down" ? "border-down/60 ring-1 ring-down/25" : ""}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-[640] text-ink">{m.name}</p>
                    <p className="truncate mono text-[11.5px] text-muted">{m.component || watchLine(m)}</p>
                  </div>
                  <Mark s={s} word={s === "down" && inc ? `INC-${inc.number}` : undefined} />
                </div>
                <div className="mt-3">
                  <Trace points={spark(m.spark)} height={34} ink={m.paused ? "var(--color-muted)" : "var(--color-signal)"} label={`${m.name} latency`} />
                </div>
                <div className="mt-2.5 flex items-center justify-between mono text-[12px] text-muted">
                  <span>30d {pct(m.uptime_30d)}</span>
                  <span>{m.latency_spike ? <span className="text-warn font-[630]">Spike · {ms(m.p95_ms)}</span> : `p95 ${ms(m.p95_ms)}`}</span>
                </div>
              </a>
            );
          })}
        </div>

        <div className="mt-4">
          <BoardMap open={open} />
        </div>
      </div>
    </div>
  );
}

/* ---------- Workspace Overview Board ---------- */

export function Board() {
  const { org, base, incidents, can } = useOrg();
  const mons = useLoad(`/v1/orgs/${org.slug}/monitors`, { every: 15_000 });
  const [tab, setTab] = useState("all");
  const [q, setQ] = useState("");
  const [warRoom, setWarRoom] = useState(() => new URLSearchParams(location.search).get("tv") === "1");
  const open = incidents.filter((i) => i.status === "open").sort((a, b) => new Date(a.opened_at) - new Date(b.opened_at));
  const openBy = new Map(open.map((i) => [i.monitor_id, i]));
  const add = (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="btn btn-line btn-sm" onClick={() => setWarRoom(true)}>
        <Icon d={I.screen} />Command view
      </button>
      {can("admin") && (
        <>
          <a href={`${base}/monitors/new?type=api`} className="btn btn-line btn-sm"><Icon d={I.play} />New journey</a>
          <a href={`${base}/monitors/new`} className="btn btn-sm"><Icon d={I.plus} />New monitor</a>
        </>
      )}
    </div>
  );

  if (!mons.data) return <App active="" hub="monitors" title="Overview">{mons.error ? <Problem error={mons.error} /> : <Loading rows={5} />}</App>;
  if (warRoom) {
    return (
      <WarRoom
        org={org}
        base={base}
        monitors={mons.data.monitors}
        stats={mons.data.stats}
        open={open}
        openBy={openBy}
        onExit={() => setWarRoom(false)}
      />
    );
  }

  const list = mons.data.monitors;
  const stats = mons.data.stats;
  const live = list.filter((m) => !m.paused);
  const failing = live.filter((m) => m.state === "down");
  const paused = list.filter((m) => m.paused);
  const good = live.filter((m) => m.state === "up").length;
  const shown = list
    .filter((m) =>
      tab === "all" ||
      (tab === "failing" && !m.paused && m.state === "down") ||
      (tab === "synthetic" && (m.kind === "api" || m.dns || m.tcp)) ||
      (tab === "paused" && m.paused),
    )
    .filter((m) => !q || `${m.name} ${m.url} ${m.component ?? ""} ${m.dns?.host ?? ""} ${m.tcp ? `${m.tcp.host}:${m.tcp.port}` : ""}`.toLowerCase().includes(q.toLowerCase()));
  const groups = [...new Set(shown.map((m) => m.component ?? ""))].sort((a, b) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)));

  const title = !list.length
    ? "Overview"
    : open.length
      ? `${open.length} incident${open.length > 1 ? "s" : ""} open`
      : "Overview";
  const lead = stats.checks_last_hour
    ? `${good} of ${live.length} monitors healthy · latest check ${ago(stats.last_check_at)}`
    : list.length ? "Awaiting next regional check cycle." : "Add a website, API journey, DNS record, or heartbeat.";

  return (
    <App active="" hub="monitors" title={title} lead={lead} actions={add}>
      <GettingStarted monitors={list.length} />

      {list.length > 0 && (
        <Stats
          className="mb-4"
          items={[
            ["Healthy monitors", live.length ? `${good} / ${live.length}` : "Paused", failing.length ? "down" : live.length ? "up" : undefined],
            ["Open incidents", open.length, open.length ? "down" : "up"],
            ["Checks (last hour)", num(stats.checks_last_hour)],
            ["Active regions", stats.regions || "—"],
            ["30-day availability", pct(live.filter((m) => m.uptime_30d != null).reduce((s, m, _, a) => s + Number(m.uptime_30d) / a.length, 0) || null)],
          ]}
        />
      )}

      <div className="flex flex-wrap gap-5">
        <div className="min-w-0 flex-[999_1_640px] content-start">
          <section className="sheet overflow-hidden">
            {list.length ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-line px-5 py-3">
                  <Tabs
                    items={[
                      ["all", `All (${list.length})`],
                      ["failing", `Failing (${failing.length})`],
                      ["synthetic", `API, TCP & DNS (${list.filter((m) => m.kind === "api" || m.dns || m.tcp).length})`],
                      ["paused", `Paused (${paused.length})`],
                    ]}
                    value={tab}
                    onChange={setTab}
                  />
                  <input
                    className="field max-w-[210px] min-h-[32px]! py-1! text-[12.5px]"
                    placeholder="Filter monitors…"
                    aria-label="Filter monitors"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                  />
                </div>
                <MonitorTableHeader />
                <div>
                  {[...shown]
                    .sort((a, b) => (a.component ?? "zz").localeCompare(b.component ?? "zz") || a.name.localeCompare(b.name))
                    .map((m) => <MonitorRow key={m.id} m={m} open={openBy.get(m.id)} />)}
                </div>
                {!shown.length && <p className="py-8 text-center text-[13px] text-muted">No monitor matches your filter.</p>}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-[var(--table-head-bg)] px-5 py-3.5">
                  <div className="flex items-center gap-2.5">
                    <span className="grid size-7 shrink-0 place-items-center rounded-[7px] bg-[var(--brand-tint)] text-brand ring-1 ring-inset ring-[var(--brand-line)]" aria-hidden>
                      <Icon d={I.pulse} className="size-3.5" />
                    </span>
                    <div className="text-[12.5px]">
                      <span className="font-[580] text-ink">Showing {shown.length} of {list.length} monitors</span>
                      {groups.length > 1 && <span className="text-muted"> · {groups.length} services</span>}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="inline-flex items-center gap-1.5 rounded-[6px] bg-[var(--brand-tint)] px-2.5 py-1 text-[11.5px] font-[560] text-brand ring-1 ring-inset ring-[var(--brand-line)]">
                      <Icon d={I.seal} className="size-3" />
                      <span>Quorum: 2+ regions · 3 checks</span>
                    </span>
                    <a href={`/s/${org.slug}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12.5px] font-[560] text-brand hover:underline">
                      <span>Status page</span>
                      <Icon d={I.out} className="size-3" />
                    </a>
                  </div>
                </div>
              </>
            ) : (
              <div className="p-4">
                <Empty
                  icon={I.pulse}
                  title="Watch your first website, API, or DNS record"
                  action={add}
                >
                  Multi-region verification, automatic deploy correlation, and instant incident replay.
                </Empty>
              </div>
            )}
          </section>
        </div>

        <div className="min-w-0 flex-[1_1_296px] max-w-full xl:max-w-[338px]">
          <NowPanel open={open} />
        </div>
      </div>
    </App>
  );
}

/* ---------- Monitor Detail ---------- */

const SPANS = [[1, "1 hour"], [24, "24 hours"], [168, "7 days"], [720, "30 days"]];
const axisFor = (h) => (h === 1 ? ["60m ago", "45m", "30m", "15m", "now"] : h === 24 ? ["24h ago", "18h", "12h", "6h", "now"] : h === 168 ? ["7d ago", "5d", "3d", "2d", "now"] : ["30d ago", "22d", "15d", "7d", "now"]);

function shape(series, regions) {
  const per = Object.fromEntries(regions.map((r) => [r, Array(60).fill(null)]));
  const all = Array.from({ length: 60 }, () => ({ sum: 0, checks: 0, fails: 0 }));
  for (const p of series?.points ?? []) {
    if (p.ago < 0 || p.ago >= 60) continue;
    const i = 59 - p.ago;
    (per[p.region] ??= Array(60).fill(null))[i] = { ms: p.ms, fails: p.fails };
    all[i].sum += p.ms * p.checks;
    all[i].checks += p.checks;
    all[i].fails += p.fails;
  }
  return { per, all: all.map((a) => (a.checks ? { ms: Math.round(a.sum / a.checks), fails: a.fails } : null)) };
}

function rules(m, r) {
  if (!r) return [];
  const answered = r.status_code != null;
  return [
    [`Status is ${m.expected_status}`, r.status_code === m.expected_status, answered ? String(r.status_code) : "no answer"],
    ...(m.body_contains ? [[`Body contains “${m.body_contains}”`, answered && !String(r.error ?? "").includes("doesn't contain"), answered ? (String(r.error ?? "").includes("doesn't contain") ? "missing" : "found") : "—"]] : []),
    ...(m.max_latency_ms ? [[`Answers in under ${num(m.max_latency_ms)} ms`, r.latency_ms <= m.max_latency_ms, ms(r.latency_ms)]] : []),
    [`Answers within ${m.timeout_ms / 1000} s`, answered, answered ? ms(r.latency_ms) : "timed out or refused"],
  ];
}

export function Monitor({ id }) {
  const { org, base, can, incidents } = useOrg();
  const d = useLoad(`/v1/orgs/${org.slug}/monitors/${id}`, { every: 15_000 });
  const [hours, setHours] = useState(24);
  const series = useLoad(`/v1/orgs/${org.slug}/monitors/${id}/series?hours=${hours}`, { every: 30_000 });
  const [tested, setTested] = useState(null);
  const test = useAction(async () => {
    const mm = d.data.monitor;
    if (mm.dns) {
      setTested((await api.post(`/v1/orgs/${org.slug}/dns/test`, { host: mm.dns.host, record_type: mm.dns.record_type, expected: null, timeout_ms: mm.timeout_ms })).result);
    } else if (mm.tcp) {
      setTested((await api.post(`/v1/orgs/${org.slug}/tcp/test`, { host: mm.tcp.host, port: mm.tcp.port, tls: mm.tcp.tls, send: mm.tcp.send, expect_banner: mm.steps?.[0]?.contains ?? null, timeout_ms: mm.timeout_ms })).result);
    } else if (mm.kind === "api") {
      setTested((await api.post(`/v1/orgs/${org.slug}/api-checks/test`, { steps: mm.steps, timeout_ms: mm.timeout_ms, max_latency_ms: mm.max_latency_ms })).result);
    } else {
      setTested((await api.post(`/v1/orgs/${org.slug}/monitors/test`, specOf(mm))).result);
    }
  });
  const pause = useAction(async (paused) => {
    await api.patch(`/v1/orgs/${org.slug}/monitors/${id}`, { paused });
    toast(paused ? "Paused. No checks until you resume it." : "Resumed. Checks start again within a minute.");
    d.reload();
  });
  const shaped = useMemo(() => shape(series.data, d.data?.monitor.regions ?? []), [series.data, d.data]);
  if (!d.data) return <App active="">{d.error?.status === 404 ? <NotThere /> : d.error ? <Problem error={d.error} className="pt-8" /> : <Loading rows={4} />}</App>;
  const { monitor: m, results, stats, dependencies } = d.data;
  const multi = m.kind === "api";
  if (m.kind !== "http" && !multi) {
    return (
      <App active={m.kind === "heartbeat" ? "/heartbeats" : ""} title={null}>
        <WatchDetail data={{ ...d.data, monitor: { ...m, in_maintenance: false } }} pause={pause} base={base} />
      </App>
    );
  }
  const last = results[0];
  const latest = latestByRegion(results);
  const open = incidents.find((i) => i.status === "open" && i.monitor_id === m.id);
  const s = monitorMark(m);
  const nextIn = stats.next_check_at ? Math.round((new Date(stats.next_check_at) - Date.now()) / 1000) : null;

  return (
    <App active={m.kind === "api" ? "/journeys" : ""} title={null}>
      <div className="pt-5 pb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <p className="hidden lg:block text-[12px] text-muted">
            <a href={m.kind === "api" ? `${base}/journeys` : base} className="font-[540] text-ink-2 hover:underline">{m.kind === "api" ? "Checks & Journeys" : "Overview"}</a>
            {m.component ? ` / ${m.component}` : ""}
          </p>
          <div className="lg:mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h1 className="h-title text-[20px] md:text-[22px]">{m.name}</h1>
            <Mark s={s} word={s === "down" && open ? `Down ${since(open.opened_at)}` : undefined} />
          </div>
          <p className="mt-0.5 mono text-[12px] text-muted break-all">
            {m.dns ? `DNS ${m.dns.record_type} · ${m.dns.host}` : m.tcp ? `${m.tcp.tls ? "TLS" : "TCP"} ${m.tcp.host}:${m.tcp.port}` : multi ? `${m.steps?.length ?? 0} steps · ${m.url}` : `${m.method} ${m.url}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {can("admin") && <button type="button" className="btn btn-line btn-sm" onClick={() => test.run()} disabled={test.busy}><Icon d={I.play} />{test.busy ? "Testing…" : "Test now"}</button>}
          {can("admin") && <button type="button" className="btn btn-line btn-sm" onClick={() => pause.run(!m.paused)} disabled={pause.busy}><Icon d={m.paused ? I.play : I.pause} />{m.paused ? "Resume" : "Pause"}</button>}
          {can("admin") && <a href={`${base}/monitors/${m.id}/edit`} className="btn btn-line btn-sm">Edit</a>}
          {stats.open_incident && <a href={`${base}/incidents/${stats.open_incident}`} className="btn btn-red btn-sm">INC-{stats.open_incident}</a>}
        </div>
      </div>

      {(tested || test.error || pause.error) && (
        <div className="mb-6 sheet px-4 py-3 text-[13.5px] rise" role="status">
          {tested && (
            <>
              <Mark s={tested.ok ? "up" : "down"} word={tested.ok ? "Passed" : "Failed"} />{" "}
              {tested.answers ? (
                <Mono>{tested.answers.map((a) => `${a.data} (TTL ${a.ttl}s)`).join(", ") || "no records"}</Mono>
              ) : (
                <Mono>{tested.statusCode ?? "completed"}</Mono>
              )}{" "}
              in <Mono>{ms(tested.latencyMs)}</Mono>
              {tested.banner ? <span className="text-muted"> · banner <Mono>{tested.banner.slice(0, 72)}</Mono></span> : null}
              {tested.error ? <span className="text-down"> · {tested.error}</span> : null}
              <span className="text-muted"> · live test from Beacon core</span>
            </>
          )}
          <Problem error={test.error ?? pause.error} />
        </div>
      )}

      <Stats
        items={[
          ["Uptime, 30 days", pct(stats.uptime_30d)],
          ["Median, 24 h", ms(stats.p50_ms)],
          ["p95, 24 h", ms(stats.p95_ms)],
          ["Checks today", num(stats.checks_today)],
          ["Incidents, 30 days", num(stats.incidents_30d)],
          ["Next check", m.paused ? "paused" : nextIn == null ? "—" : nextIn <= 0 ? "now" : `in ${nextIn} s`],
        ]}
      />

      <section className="mt-5 sheet overflow-hidden">
        <div className="p-4 sm:p-4.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <h2 className="h-sub text-[13.5px]">Response time</h2>
            <Tabs items={SPANS} value={hours} onChange={setHours} />
          </div>
          <Trace points={shaped.all} height={156} axis={axisFor(hours)} className="mt-3.5 border border-line" label={`${m.name}: response time, all regions`} />
        </div>
        <div className="grid grid-cols-1 border-t border-line bg-grid/45 sm:grid-cols-2 lg:grid-cols-3">
          {m.regions.map((r, idx) => {
            const lr = latest.find((x) => x.region === r);
            return (
              <div
                key={r}
                className={`border-line px-4 py-3 ${idx > 0 ? "border-t" : ""} ${idx === 1 ? "sm:border-t-0" : ""} ${idx === 2 ? "lg:border-t-0" : ""} ${idx % 2 === 1 ? "sm:border-l lg:border-l-0" : ""} ${idx % 3 !== 0 ? "lg:border-l" : ""}`}
              >
                <div className="flex items-baseline justify-between gap-2 text-[12px]">
                  <span className="truncate font-[560] text-ink">{regionName(r)}{lr?.colo ? <span className="font-normal text-muted"> · {city(lr.colo)}</span> : null}</span>
                  <Mono className={lr && !lr.ok ? "text-down" : "text-muted"}>{lr ? `${lr.status_code ?? "—"} · ${ms(lr.latency_ms)}` : "…"}</Mono>
                </div>
                <Trace points={shaped.per[r] ?? []} height={26} grid={false} className="mt-1.5" label={`${regionName(r)}: response time`} />
              </div>
            );
          })}
        </div>
      </section>

      <div className="mt-8 flex flex-wrap gap-6">
        <Block
          title={multi ? (tested ? "The steps, as just run" : "The steps, at the last run") : "Latest check evidence"}
          aside={last ? `${where(last.region, last.colo)} · ${clock(last.checked_at)} · ${last.ok ? "passed" : "failed"}` : "waiting for first check"}
          className="min-w-0 flex-[3_1_520px]"
        >
          {multi ? (
            <>
              <ApiSteps m={m} last={last} tested={tested} />
              {last?.error && <p className="mt-3 text-[13.5px] text-down">{last.error}</p>}
              {!can("admin") && <p className="mt-3 text-[12.5px] text-muted">Step headers and URLs are visible to workspace admins only because they can hold credentials.</p>}
            </>
          ) : last ? (
            <div className="grid gap-6 pt-4 lg:grid-cols-2">
              <div className="min-w-0">
                <Label>Request</Label>
                <pre className="mono mt-2 rounded-[8px] border border-line bg-grid p-3 whitespace-pre-wrap break-all text-[12px] leading-[1.6] text-ink-2">{`${m.method} ${pathOf(m.url)}
host: ${hostOf(m.url)}
user-agent: Beacon/1.0 (+https://beacon-core.josephbeacon.workers.dev)`}</pre>
                <Label className="mt-5">Response</Label>
                <pre className="mono mt-2 rounded-[8px] border border-line bg-grid p-3 whitespace-pre-wrap break-all text-[12px] leading-[1.6] text-ink-2">
                  {last.status_code != null ? `HTTP ${last.status_code} in ${num(last.latency_ms)} ms` : `No answer after ${num(last.latency_ms)} ms`}
                  {last.error ? <span className="text-down">{`\n${last.error}`}</span> : null}
                </pre>
              </div>
              <div className="min-w-0">
                {last.timings && (
                  <>
                    <Label>Timing breakdown</Label>
                    <Waterfall className="mt-3 mb-6" total={ms(last.latency_ms)} rows={[["DNS", last.timings.dns], ["Connect", last.timings.connect], ["TLS", last.timings.tls], ["Waiting", last.timings.wait, !last.ok], ["Download", last.timings.download]]} />
                  </>
                )}
                <Label>Assertions</Label>
                <ul className="mt-2 divide-y divide-line text-[13.5px]">
                  {rules(m, last).map(([t, ok, got]) => (
                    <li key={t} className="flex items-center justify-between gap-3 py-2">
                      <span className="flex items-center gap-2 min-w-0">
                        <Icon d={ok ? I.check : I.x} className={`size-4 ${ok ? "text-up" : "text-down"}`} />
                        <span className="min-w-0">{t}</span>
                      </span>
                      <Mono className={ok ? "text-muted" : "text-down"}>{got}</Mono>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : <p className="pt-4 text-[14px] text-muted">Regional probes pick up new monitors within 60 seconds.</p>}
        </Block>

        <div className="min-w-0 flex-[2_1_320px] grid gap-6 content-start">
          <Block title="Regions" aside={latest.length ? `${latest.filter((r) => !r.ok).length} of ${latest.length} failing` : null}>
            <RegionMap items={latest.map((r) => ({ region: r.region, colo: r.colo, bad: !r.ok }))} className="mt-4" />
            <p className="mt-2 text-[12.5px] text-muted">Each marker plots the physical airport data centre of the latest probe check.</p>
          </Block>
          <Block title="Configuration">
            <dl className="divide-y divide-line text-[13.5px]">
              {[
                ["Schedule", `${every(m.interval_seconds)} from ${m.regions.map(regionName).join(", ")}`],
                ["Opens incident", m.regions.length > 1 ? "3 consecutive failures + 2-region quorum" : "3 consecutive failures"],
                ["Auto-resolves", "2 consecutive passing checks"],
                ["Timeout", `${m.timeout_ms / 1000} seconds`],
                ["Status component", m.component ?? m.name],
                ["Dependencies", dependencies.length ? dependencies.map((x) => x.name).join(", ") : <a href={`${base}/dependencies`} className="text-brand underline">Link a provider</a>],
              ].map(([k, v]) => (
                <div key={k} className="grid grid-cols-[135px_minmax(0,1fr)] gap-3 py-2.5">
                  <dt className="text-muted">{k}</dt>
                  <dd className="text-ink">{v}</dd>
                </div>
              ))}
            </dl>
          </Block>
        </div>
      </div>

      <Block
        title="Recent checks"
        aside={
          <button
            type="button"
            className="text-[12.5px] font-[560] text-brand hover:underline"
            onClick={() => download(`${m.name}-checks.csv`, csv([["checked_at", "region", "city", "ok", "status", "ms", "error"], ...results.map((r) => [r.checked_at, r.region, r.colo, r.ok, r.status_code, r.latency_ms, r.error])]))}
          >
            Export CSV
          </button>
        }
        className="mt-6"
      >
        <div className="mt-3 overflow-hidden rounded-[9px] border border-line scroll-x">
          <table className="data-table stack min-w-[640px]">
            <thead>
              <tr>
                <th>Time</th>
                <th>Region</th>
                <th>Result</th>
                <th className="num-col">Latency</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {results.slice(0, 20).map((r, i) => (
                <tr key={i}>
                  <td data-label="Time"><Mono className="text-muted">{when(r.checked_at)}:{String(new Date(r.checked_at).getSeconds()).padStart(2, "0")}</Mono></td>
                  <td data-label="Region" className="text-ink-2">{where(r.region, r.colo)}</td>
                  <td data-label="Result"><Mark s={r.ok ? "up" : "down"} word={r.status_code != null ? String(r.status_code) : "No answer"} /></td>
                  <td data-label="Latency" className="num-col"><Mono className="text-ink">{ms(r.latency_ms)}</Mono></td>
                  <td data-label="Details" data-wide="true" className="text-muted break-words">{r.error ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!results.length && <p className="p-4 text-[13px] text-muted">No checks recorded yet.</p>}
        </div>
      </Block>
    </App>
  );
}

const hostOf = (u) => { try { return new URL(u).host; } catch { return u; } };
const pathOf = (u) => { try { const x = new URL(u); return x.pathname + x.search; } catch { return "/"; } };
const specOf = (m) => ({ name: m.name, url: m.url, method: m.method, expected_status: m.expected_status, body_contains: m.body_contains, max_latency_ms: m.max_latency_ms, interval_seconds: m.interval_seconds, timeout_ms: m.timeout_ms, component: m.component, regions: m.regions });

function NotThere() {
  const { base } = useOrg();
  return <div className="py-16"><Label>404</Label><h1 className="h-title mt-2 text-[30px]">This monitor isn't here.</h1><a href={base} className="btn mt-6">Back to the board</a></div>;
}

/* ---------- Monitor Creation & Editing (9 Live Monitor Kinds — Zero Disabled Stubs) ---------- */

const TYPES = [
  ["http", "Website or API", "Verify HTTP status code, latency budget, and response availability across regions."],
  ["keyword", "Page content", "Verify that an HTML page or JSON endpoint contains an expected phrase."],
  ["api", "Multi-step API", "Chain requests in order: sign in, extract tokens, call downstream endpoints."],
  ["tcp", "TCP or TLS port", "Verify PostgreSQL (5432), Redis (6379), MySQL, mail, or custom sockets across regions."],
  ["dns", "DNS record", "Verify A, AAAA, CNAME, MX, TXT, or NS records across regions via DNS-over-HTTPS."],
  ["heartbeat", "Heartbeat", "Scheduled cron jobs ping Beacon when done; missed check-ins open an incident."],
  ["inbound", "Inbound alert webhook", "Receive push alerts from Sentry, Grafana/Alertmanager, GitHub Actions, or custom JSON."],
  ["tls", "TLS certificate", "Monitor certificate transparency logs and alert days before expiry."],
  ["domain", "Domain expiry", "Query registry RDAP records and warn weeks before domain expiration."],
];
const INTERVALS = [[30, "30 seconds"], [60, "1 minute"], [300, "5 minutes"], [900, "15 minutes"], [3600, "1 hour"]];
const TIMEOUTS = [[5000, "5 seconds"], [10000, "10 seconds"], [30000, "30 seconds"]];
const DNS_RECORDS = ["A", "AAAA", "CNAME", "MX", "TXT", "NS"];
const TCP_PRESETS = [
  ["PostgreSQL", 5432, false],
  ["Redis", 6379, false],
  ["MySQL", 3306, false],
  ["SSH", 22, false],
  ["SMTPS", 465, true],
  ["MQTTS", 8883, true],
];

function TcpForm({ id, m, live, policies, components, base, slug, regionsBlock }) {
  const [f, setF] = useState(() => ({
    host: m?.tcp?.host ?? "",
    port: String(m?.tcp?.port ?? 5432),
    tls: m?.tcp?.tls ?? false,
    send: m?.tcp?.send ?? "",
    expect_banner: m?.steps?.[0]?.contains ?? "",
    name: m?.name ?? "",
    interval_seconds: m?.interval_seconds ?? 60,
    timeout_ms: m?.timeout_ms ?? 10000,
    component: m?.component ?? "",
    regions: m?.regions ?? live.map((r) => r.region),
    policy_id: m?.policy_id ?? "",
  }));
  const [tested, setTested] = useState(null);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));

  const cleanHost = () => f.host.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^tcp:\/\//, "").replace(/\/.*$/, "").replace(/:\d+$/, "");
  const payload = () => ({
    host: cleanHost(),
    port: Number(f.port) || 443,
    tls: !!f.tls,
    send: f.send ? f.send.replace(/\\r/g, "\r").replace(/\\n/g, "\n") : null,
    expect_banner: f.expect_banner.trim() || null,
    ...(f.name.trim() ? { name: f.name.trim() } : {}),
    interval_seconds: Number(f.interval_seconds),
    timeout_ms: Number(f.timeout_ms),
    component: f.component.trim() || null,
    regions: f.regions,
    policy_id: f.policy_id || null,
  });

  const test = useAction(async () => {
    const p = payload();
    const out = await api.post(`/v1/orgs/${slug}/tcp/test`, {
      host: p.host,
      port: p.port,
      tls: p.tls,
      send: p.send,
      expect_banner: p.expect_banner,
      timeout_ms: p.timeout_ms,
    });
    setTested(out.result);
  });

  const save = useAction(async () => {
    const out = id
      ? await api.put(`/v1/orgs/${slug}/tcp/${id}`, payload())
      : await api.post(`/v1/orgs/${slug}/tcp`, payload());
    toast(id ? "TCP socket monitor updated." : "Watching TCP/TLS port across regions.");
    navigate(`${base}/monitors/${out.monitor.id}`);
  });

  const err = (k) => (save.error instanceof ApiError ? save.error.about(k) : undefined) ?? (test.error instanceof ApiError ? test.error.about(k) : undefined);

  return (
    <form className="min-w-0 flex-[999_1_520px] grid gap-6 content-start" onSubmit={(e) => { e.preventDefault(); save.run(); }}>
      <Block title="Layer-4 TCP & TLS socket check" aside="Direct socket connection from each selected edge region">
        <div className="flex flex-wrap items-center gap-1.5 pt-4">
          <span className="text-[12px] text-muted mr-1">Port presets:</span>
          {TCP_PRESETS.map(([label, port, tls]) => (
            <button
              key={label}
              type="button"
              className={`btn btn-sm ${Number(f.port) === port && !!f.tls === tls ? "" : "btn-line"}`}
              onClick={() => setF((x) => ({ ...x, port: String(port), tls }))}
            >
              {label} · {port}
            </button>
          ))}
        </div>

        <div className="grid gap-4 pt-4 sm:grid-cols-[minmax(0,1fr)_120px]">
          <Field label="Hostname or public IP" error={err("host")} hint="Private RFC 1918 / loopback ranges are blocked for SSRF safety">
            <input className="field field-mono" value={f.host} onChange={set("host")} required placeholder="db.example.com" autoComplete="off" spellCheck={false} />
          </Field>
          <Field label="Port" error={err("port")} hint="1–65535 (except 25)">
            <input className="field field-mono" inputMode="numeric" value={f.port} onChange={set("port")} required />
          </Field>
        </div>

        <label className="mt-4 flex items-center gap-2.5 text-[14px] cursor-pointer">
          <input type="checkbox" checked={f.tls} onChange={(e) => setF((x) => ({ ...x, tls: e.target.checked }))} />
          <span className="font-[560] text-ink">Upgrade socket with TLS handshake (SNI)</span>
          <span className="text-[12.5px] text-muted">— verifies certificate &amp; cipher negotiation</span>
        </label>

        <div className="grid gap-4 pt-4 sm:grid-cols-2">
          <Field label="Expected greeting banner (optional)" hint="Substring such as SSH-2.0, 220, or +PONG">
            <input className="field field-mono" value={f.expect_banner} onChange={set("expect_banner")} placeholder="SSH-2.0" />
          </Field>
          <Field label="Probe payload to send (optional)" hint="Sent on connect (use \\r\\n for CRLF, e.g. PING\\r\\n)">
            <input className="field field-mono" value={f.send} onChange={set("send")} placeholder="PING\r\n" />
          </Field>
        </div>

        <div className="grid gap-4 pt-4 sm:grid-cols-3">
          <Field label="Name (optional)">
            <input className="field" value={f.name} onChange={set("name")} placeholder={`${f.tls ? "TLS" : "TCP"} ${cleanHost() || "db.example.com"}:${f.port}`} />
          </Field>
          <Field label="Check every">
            <select className="field" value={f.interval_seconds} onChange={set("interval_seconds")}>
              {INTERVALS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </Field>
          <Field label="Give up after">
            <select className="field" value={f.timeout_ms} onChange={set("timeout_ms")}>
              {TIMEOUTS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </Field>
        </div>
      </Block>

      {regionsBlock(f.regions, (regions) => setF((x) => ({ ...x, regions })), err("regions"))}

      <div className="grid gap-6 sm:grid-cols-2">
        <Block title="When it fails">
          <Field label="Escalation policy" className="pt-4">
            <select className="field" value={f.policy_id} onChange={set("policy_id")}>
              <option value="">None: alert organisation channels only</option>
              {policies.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
        </Block>
        <Block title="On the status page">
          <Field label="Show it as" className="pt-4">
            <input className="field" list="tcp-components" value={f.component} onChange={set("component")} placeholder="Core Database" />
          </Field>
          <datalist id="tcp-components">{components.map((c) => <option key={c} value={c} />)}</datalist>
        </Block>
      </div>

      <div className="grid gap-3 border-t border-line pt-5">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn btn-line" onClick={() => test.run()} disabled={test.busy || !f.host.trim()}>
            <Icon d={I.play} />{test.busy ? "Connecting…" : "Test TCP socket now"}
          </button>
          <button className="btn" disabled={save.busy || !f.regions.length}>{save.busy ? "Saving…" : id ? "Save changes" : "Save and start watching"}</button>
          {id && <a href={`${base}/monitors/${id}`} className="btn btn-ghost">Cancel</a>}
        </div>
        {tested && (
          <div className="sheet p-3.5 text-[13.5px] rise" role="status">
            <div className="flex flex-wrap items-center gap-2">
              <Mark s={tested.ok ? "up" : "down"} word={tested.ok ? "Socket connected" : "Failed"} />
              <span>in <Mono>{ms(tested.latencyMs)}</Mono></span>
              {tested.banner && <span className="text-muted">· banner <Mono>{tested.banner.slice(0, 80)}</Mono></span>}
              {tested.error && <span className="text-down">· {tested.error}</span>}
            </div>
          </div>
        )}
        <Problem error={save.error && !err("host") && !err("port") ? save.error : test.error && !err("host") && !err("port") ? test.error : null} />
      </div>
    </form>
  );
}

function DnsForm({ id, m, live, policies, components, base, slug, regionsBlock }) {
  const existingContains = m?.steps?.[0]?.contains;
  const [f, setF] = useState(() => ({
    host: m?.dns?.host ?? "",
    record_type: m?.dns?.record_type ?? "A",
    expected: existingContains && existingContains !== '"Status":0' ? existingContains : "",
    name: m?.name ?? "",
    interval_seconds: m?.interval_seconds ?? 300,
    timeout_ms: m?.timeout_ms ?? 10000,
    component: m?.component ?? "",
    regions: m?.regions ?? live.map((r) => r.region),
    policy_id: m?.policy_id ?? "",
  }));
  const [tested, setTested] = useState(null);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));

  const cleanHost = () => f.host.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const payload = () => ({
    host: cleanHost(),
    record_type: f.record_type,
    expected: f.expected.trim() || null,
    ...(f.name.trim() ? { name: f.name.trim() } : {}),
    interval_seconds: Number(f.interval_seconds),
    timeout_ms: Number(f.timeout_ms),
    component: f.component.trim() || null,
    regions: f.regions,
    policy_id: f.policy_id || null,
  });

  const test = useAction(async () => {
    const out = await api.post(`/v1/orgs/${slug}/dns/test`, {
      host: cleanHost(),
      record_type: f.record_type,
      expected: f.expected.trim() || null,
      timeout_ms: Number(f.timeout_ms),
    });
    setTested(out.result);
  });

  const save = useAction(async () => {
    const out = id
      ? await api.put(`/v1/orgs/${slug}/dns/${id}`, payload())
      : await api.post(`/v1/orgs/${slug}/dns`, payload());
    toast(id ? "DNS monitor updated." : "Watching DNS records across regions.");
    navigate(`${base}/monitors/${out.monitor.id}`);
  });

  const err = (k) => (save.error instanceof ApiError ? save.error.about(k) : undefined) ?? (test.error instanceof ApiError ? test.error.about(k) : undefined);

  return (
    <form className="min-w-0 flex-[999_1_520px] grid gap-6 content-start" onSubmit={(e) => { e.preventDefault(); save.run(); }}>
      <Block title="DNS record check" aside="Resolved via RFC 8484 DNS-over-HTTPS from each selected region">
        <div className="grid gap-4 pt-4 sm:grid-cols-[130px_minmax(0,1fr)]">
          <Field label="Record type">
            <select className="field field-mono" value={f.record_type} onChange={set("record_type")}>
              {DNS_RECORDS.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </Field>
          <Field label="Host or domain" error={err("host")} hint="Without https:// (e.g. api.kolafoods.ng)">
            <input className="field field-mono" value={f.host} onChange={set("host")} required placeholder="api.example.com" autoComplete="off" spellCheck={false} />
          </Field>
        </div>
        <div className="grid gap-4 pt-4 sm:grid-cols-3">
          <Field label="Expected value (optional)" hint="IP, CNAME target, or TXT substring">
            <input className="field field-mono" value={f.expected} onChange={set("expected")} placeholder={f.record_type === "TXT" ? "v=spf1" : "93.184.215.14"} />
          </Field>
          <Field label="Name (optional)">
            <input className="field" value={f.name} onChange={set("name")} placeholder={`DNS ${f.record_type} · ${cleanHost() || "example.com"}`} />
          </Field>
          <Field label="Check every">
            <select className="field" value={f.interval_seconds} onChange={set("interval_seconds")}>
              {INTERVALS.filter(([v]) => v >= 60).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </Field>
        </div>
      </Block>

      {regionsBlock(f.regions, (regions) => setF((x) => ({ ...x, regions })), err("regions"))}

      <div className="grid gap-6 sm:grid-cols-2">
        <Block title="When it fails">
          <Field label="Escalation policy" className="pt-4">
            <select className="field" value={f.policy_id} onChange={set("policy_id")}>
              <option value="">None: alert organisation channels only</option>
              {policies.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
        </Block>
        <Block title="On the status page">
          <Field label="Show it as" className="pt-4">
            <input className="field" list="dns-components" value={f.component} onChange={set("component")} placeholder="DNS & Edge" />
          </Field>
          <datalist id="dns-components">{components.map((c) => <option key={c} value={c} />)}</datalist>
        </Block>
      </div>

      <div className="grid gap-3 border-t border-line pt-5">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn btn-line" onClick={() => test.run()} disabled={test.busy || !f.host.trim()}>
            <Icon d={I.play} />{test.busy ? "Resolving…" : "Test DNS record now"}
          </button>
          <button className="btn" disabled={save.busy || !f.regions.length}>{save.busy ? "Saving…" : id ? "Save changes" : "Save and start watching"}</button>
          {id && <a href={`${base}/monitors/${id}`} className="btn btn-ghost">Cancel</a>}
        </div>
        {tested && (
          <div className="sheet p-3.5 text-[13.5px] rise" role="status">
            <div className="flex flex-wrap items-center gap-2">
              <Mark s={tested.ok ? "up" : "down"} word={tested.ok ? "Resolved" : "Failed"} />
              <span>in <Mono>{ms(tested.latencyMs)}</Mono></span>
              {tested.error && <span className="text-down">· {tested.error}</span>}
            </div>
            {tested.answers?.length > 0 && (
              <ul className="mt-2 grid gap-1 mono text-[12px] text-ink-2">
                {tested.answers.map((a, idx) => <li key={idx}>{f.record_type} → {a.data} <span className="text-muted">(TTL {a.ttl}s)</span></li>)}
              </ul>
            )}
          </div>
        )}
        <Problem error={save.error && !err("host") ? save.error : test.error && !err("host") ? test.error : null} />
      </div>
    </form>
  );
}

export function MonitorForm({ id }) {
  const { org, base, can } = useOrg();
  const existing = useLoad(id ? `/v1/orgs/${org.slug}/monitors/${id}` : null);
  const live = useLoad("/v1/regions");
  const mons = useLoad(`/v1/orgs/${org.slug}/monitors`);
  const policies = useLoad(`/v1/orgs/${org.slug}/policies`);
  if (!can("admin")) return <App active="" title="Only admins can add or change monitors" lead={`Ask an owner or admin of ${org.name}.`} />;
  if (id && !existing.data) return <App active="">{existing.error ? <Problem error={existing.error} className="pt-8" /> : <Loading rows={3} />}</App>;
  if (!live.data) return <App active="">{live.error ? <Problem error={live.error} className="pt-8" /> : <Loading rows={3} />}</App>;
  return (
    <MonitorFormBody
      key={id ?? "new"}
      id={id}
      m={existing.data?.monitor}
      live={live.data.regions}
      policies={policies.data?.policies ?? []}
      components={[...new Set((mons.data?.monitors ?? []).map((x) => x.component).filter(Boolean))]}
      base={base}
      slug={org.slug}
    />
  );
}

function MonitorFormBody({ id, m, live, policies, components, base, slug }) {
  const asked = new URLSearchParams(location.search).get("type");
  const initialType = m?.inbound
    ? "inbound"
    : m?.tcp
      ? "tcp"
      : m?.dns
        ? "dns"
        : m?.kind === "api"
          ? "api"
          : m?.body_contains
            ? "keyword"
            : !id && ["heartbeat", "inbound", "tls", "domain", "api", "tcp", "dns", "keyword"].includes(asked)
              ? asked
              : "http";
  const [type, setType] = useState(initialType);
  const [curlOpen, setCurlOpen] = useState(false);
  const [curlCmd, setCurlCmd] = useState("");
  const [initialCurlStep, setInitialCurlStep] = useState(null);
  const watch = ["heartbeat", "inbound", "tls", "domain"].includes(type);
  const [f, setF] = useState(() => ({
    name: m?.name ?? "",
    url: m?.url ?? "https://",
    method: m?.method ?? "GET",
    expected_status: String(m?.expected_status ?? 200),
    body_contains: m?.body_contains ?? "",
    max_latency_ms: m?.max_latency_ms ? String(m.max_latency_ms) : "",
    interval_seconds: m?.interval_seconds ?? 60,
    timeout_ms: m?.timeout_ms ?? 10000,
    component: m?.component ?? "",
    regions: m?.regions ?? live.map((r) => r.region),
    policy_id: m?.policy_id ?? "",
  }));
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const [tested, setTested] = useState(null);

  const importHttpCurl = useAction(async () => {
    const { parsed } = await api.post(`/v1/orgs/${slug}/curl/parse`, { command: curlCmd });
    const hasCustomHeadersOrBody = Object.keys(parsed.headers ?? {}).length > 0 || !!parsed.body || !["GET", "HEAD", "POST"].includes(parsed.method);
    if (hasCustomHeadersOrBody && !id) {
      setInitialCurlStep({
        name: `${parsed.method} ${hostOf(parsed.url) || "endpoint"}`,
        method: parsed.method,
        url: parsed.url,
        headers: Object.entries(parsed.headers ?? {}).map(([k, v]) => ({ k, v })),
        body: parsed.body ?? "",
        expect_status: "200",
        contains: "",
        assertions: [],
        extract: [],
      });
      setType("api");
      setCurlOpen(false);
      setCurlCmd("");
      toast("Switched to API Journey to preserve custom headers and payload.");
    } else {
      setF((x) => ({ ...x, url: parsed.url, method: ["GET", "HEAD", "POST"].includes(parsed.method) ? parsed.method : "GET", name: x.name || hostOf(parsed.url) }));
      setCurlOpen(false);
      setCurlCmd("");
      toast("Populated URL and method from cURL.");
    }
  });
  const body = () => ({
    name: f.name.trim() || hostOf(f.url),
    url: f.url.trim(),
    method: f.method,
    expected_status: Number(f.expected_status) || 200,
    body_contains: type === "keyword" || f.body_contains.trim() ? f.body_contains.trim() || null : null,
    max_latency_ms: f.max_latency_ms ? Number(f.max_latency_ms) : null,
    interval_seconds: Number(f.interval_seconds),
    timeout_ms: Number(f.timeout_ms),
    component: f.component.trim() || null,
    regions: f.regions,
    policy_id: f.policy_id || null,
  });
  const test = useAction(async () => setTested((await api.post(`/v1/orgs/${slug}/monitors/test`, body())).result));
  const save = useAction(async () => {
    const out = id ? await api.patch(`/v1/orgs/${slug}/monitors/${id}`, body()) : await api.post(`/v1/orgs/${slug}/monitors`, body());
    toast(id ? "Saved. Changes apply from the next check." : "Watching. The first checks arrive within a minute.");
    navigate(`${base}/monitors/${out.monitor.id}`);
  });
  const err = (k) => (save.error instanceof ApiError ? save.error.about(k) : undefined) ?? (test.error instanceof ApiError ? test.error.about(k) : undefined);

  const regionsBlock = (chosen, choose, error) => {
    const all = [...new Map([...live.map((r) => [r.region, r]), ...chosen.filter((r) => !live.some((x) => x.region === r)).map((r) => [r, { region: r, colo: null, quiet: true }])]).values()];
    return (
      <Block title="Where it checks from" aside="More regions, fewer false alarms">
        {all.length ? (
          <div className="grid gap-2.5 pt-4 sm:grid-cols-2">
            {all.map((r) => (
              <label key={r.region} className="flex items-center gap-2 text-[14px]">
                <input type="checkbox" checked={chosen.includes(r.region)} onChange={() => choose(chosen.includes(r.region) ? chosen.filter((y) => y !== r.region) : [...chosen, r.region])} />
                <span>{regionName(r.region)}</span>
                <span className="text-[12.5px] text-muted">{r.quiet ? "not reporting now" : r.colo ? `runs in ${city(r.colo)}` : ""}</span>
              </label>
            ))}
          </div>
        ) : <p className="pt-4 text-[14px] text-down">No regional checker is reporting right now, so nothing would check this monitor yet.</p>}
        <p className="mt-3 text-[13px] text-muted">Opens an incident after 3 failures in a row once a second region agrees. Resolves after 2 passes.</p>
        {error && <p className="mt-2 text-[13px] text-down">Pick at least one region.</p>}
      </Block>
    );
  };

  return (
    <App active="" title={id ? `Edit ${m.name}` : "New monitor"} lead={id ? "Changes apply from the next check." : "Choose what to watch and test it live before saving."}>
      <div className="flex flex-wrap gap-8">
        <fieldset className="min-w-0 flex-[1_1_290px] max-w-full lg:max-w-[340px]">
          <legend className="label mb-3">What to watch</legend>
          <div className="grid gap-2">
            {TYPES.map(([tid, name, note]) => {
              const lockedOnEdit = !!id && (
                ["heartbeat", "inbound", "tls", "domain"].includes(tid) ||
                (tid === "dns") !== !!m?.dns ||
                (tid === "tcp") !== !!m?.tcp ||
                (tid === "api") !== (m?.kind === "api" && !m?.dns && !m?.tcp)
              );
              const selected = type === tid;
              return (
                <label
                  key={tid}
                  className={`flex gap-3 rounded-[10px] border p-3.5 transition-colors ${
                    lockedOnEdit ? "opacity-45 cursor-not-allowed border-line bg-sheet" : selected ? "cursor-pointer border-brand bg-[var(--brand-tint)] ring-1 ring-brand/25" : "cursor-pointer border-line bg-sheet hover:border-line-2"
                  }`}
                >
                  <input type="radio" name="type" className="mt-1" checked={selected} disabled={lockedOnEdit} onChange={() => { setType(tid); setTested(null); }} />
                  <span>
                    <span className="block text-[14px] font-[620] text-ink">{name}</span>
                    <span className="mt-0.5 block text-[12.5px] leading-[1.45] text-muted">{note}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {watch ? (
          <WatchForm key={type} kind={type} slug={slug} base={base} policies={policies} components={components} />
        ) : type === "tcp" ? (
          <TcpForm id={id} m={m} live={live} policies={policies} components={components} base={base} slug={slug} regionsBlock={regionsBlock} />
        ) : type === "dns" ? (
          <DnsForm id={id} m={m} live={live} policies={policies} components={components} base={base} slug={slug} regionsBlock={regionsBlock} />
        ) : type === "api" ? (
          <ApiForm key={initialCurlStep ? "curl-api" : "api"} id={id} m={m} live={live} policies={policies} components={components} base={base} slug={slug} regionsBlock={regionsBlock} initialCurlStep={initialCurlStep} />
        ) : (
          <form className="min-w-0 flex-[999_1_520px] grid gap-6 content-start" onSubmit={(e) => { e.preventDefault(); save.run(); }}>
            <Block
              title={TYPES.find((t) => t[0] === type)[1]}
              aside={
                !id && (
                  <button type="button" className="btn btn-line btn-sm" onClick={() => setCurlOpen((v) => !v)}>
                    {curlOpen ? "Hide cURL" : "Paste cURL"}
                  </button>
                )
              }
            >
              {curlOpen && (
                <div className="mt-4 rounded-[10px] border border-brand/30 bg-[var(--brand-tint)] p-3.5 rise">
                  <p className="text-[13px] text-ink-2">Paste any <Mono>curl</Mono> command — if it includes auth headers or a JSON payload, Beacon automatically upgrades it into an encrypted API step.</p>
                  <textarea className="field field-mono mt-2 min-h-[68px]" value={curlCmd} onChange={(e) => setCurlCmd(e.target.value)} placeholder="curl -H 'Authorization: Bearer ...' https://api.example.com/health" spellCheck={false} />
                  <div className="mt-2 flex items-center gap-2">
                    <button type="button" className="btn btn-sm" disabled={importHttpCurl.busy || !curlCmd.trim()} onClick={() => importHttpCurl.run()}>
                      {importHttpCurl.busy ? "Parsing…" : "Fill from cURL"}
                    </button>
                    <Problem error={importHttpCurl.error} />
                  </div>
                </div>
              )}
              <div className="grid gap-4 pt-4 sm:grid-cols-[110px_minmax(0,1fr)]">
                <Field label="Method"><select className="field" value={f.method} onChange={set("method")}><option>GET</option><option>HEAD</option><option>POST</option></select></Field>
                <Field label="URL" error={err("url")}><input className="field field-mono" value={f.url} onChange={set("url")} required inputMode="url" autoComplete="off" spellCheck={false} /></Field>
              </div>
              <div className="grid gap-4 pt-4 sm:grid-cols-3">
                <Field label="Name" error={err("name")} hint="Shown on the board and in alerts"><input className="field" value={f.name} onChange={set("name")} placeholder={hostOf(f.url) || "Checkout API"} /></Field>
                <Field label="Check every"><select className="field" value={f.interval_seconds} onChange={set("interval_seconds")}>{INTERVALS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Field>
                <Field label="Give up after"><select className="field" value={f.timeout_ms} onChange={set("timeout_ms")}>{TIMEOUTS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Field>
              </div>
            </Block>

            <Block title="It is healthy when">
              <div className="grid gap-4 pt-4 sm:grid-cols-3">
                <Field label="Status is" error={err("expected_status")}><input className="field field-mono" inputMode="numeric" value={f.expected_status} onChange={set("expected_status")} /></Field>
                <Field label={type === "keyword" ? "The page contains" : "The body contains (optional)"} error={err("body_contains")}><input className="field" value={f.body_contains} onChange={set("body_contains")} required={type === "keyword"} placeholder={type === "keyword" ? "Add to basket" : ""} /></Field>
                <Field label="Answers in under (ms, optional)" error={err("max_latency_ms")}><input className="field field-mono" inputMode="numeric" value={f.max_latency_ms} onChange={set("max_latency_ms")} placeholder="2000" /></Field>
              </div>
            </Block>

            {regionsBlock(f.regions, (regions) => setF((x) => ({ ...x, regions })), err("regions"))}

            <div className="grid gap-6 sm:grid-cols-2">
              <Block title="When it fails">
                <Field label="Escalation policy" className="pt-4" hint={policies.length ? "Who is paged first, and who next" : "None yet: create one in On-Call → Escalation"}>
                  <select className="field" value={f.policy_id} onChange={set("policy_id")}>
                    <option value="">None: tell the organisation's channels only</option>
                    {policies.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </Field>
              </Block>

              <Block title="On the status page">
                <Field label="Show it as" className="pt-4" hint="Monitors with the same component share one line">
                  <input className="field" list="components" value={f.component} onChange={set("component")} placeholder={f.name || "Checkout"} />
                </Field>
                <datalist id="components">{components.map((c) => <option key={c} value={c} />)}</datalist>
              </Block>
            </div>

            <div className="grid gap-3 border-t border-line pt-5">
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" className="btn btn-line" onClick={() => test.run()} disabled={test.busy}><Icon d={I.play} />{test.busy ? "Testing…" : "Test it now"}</button>
                <button className="btn" disabled={save.busy || !f.regions.length}>{save.busy ? "Saving…" : id ? "Save changes" : "Save and start watching"}</button>
                {id && <a href={`${base}/monitors/${id}`} className="btn btn-ghost">Cancel</a>}
              </div>
              {tested && (
                <p className="rise text-[13.5px]" role="status">
                  <Mark s={tested.ok ? "up" : "down"} word={tested.ok ? "Passed" : "Failed"} /> <Mono>{tested.statusCode ?? "no answer"}</Mono> in <Mono>{ms(tested.latencyMs)}</Mono>
                  {tested.error ? <span className="text-down"> · {tested.error}</span> : null}
                  <span className="text-muted"> · tested from Beacon's core, nothing saved</span>
                </p>
              )}
              <Problem error={save.error && !err("url") && !err("name") ? save.error : test.error && !err("url") ? test.error : null} />
            </div>
          </form>
        )}
      </div>
    </App>
  );
}

/* ---------- Live Multi-Step API Journeys & DNS Hub (/o/:org/journeys) ---------- */

export function Journey() {
  const { org, base, can } = useOrg();
  const mons = useLoad(`/v1/orgs/${org.slug}/monitors`, { every: 20_000 });
  const [syncOpen, setSyncOpen] = useState(false);
  const [syncMode, setSyncMode] = useState("openapi");
  const [baseUrl, setBaseUrl] = useState("");
  const [specText, setSpecText] = useState("");
  const [previewed, setPreviewed] = useState(null);

  const exportPack = useAction(async () => {
    const out = await api.get(`/v1/orgs/${org.slug}/monitors/export`);
    download(`beacon-monitors-${org.slug}.json`, JSON.stringify(out, null, 2));
    toast("Exported Monitors-as-Code JSON pack.");
  });

  const runSync = useAction(async (dryRun) => {
    const body =
      syncMode === "openapi"
        ? { openapi: specText, ...(baseUrl.trim() ? { base_url: baseUrl.trim() } : {}), dry_run: dryRun }
        : { ...(JSON.parse(specText)), dry_run: dryRun };
    const out = await api.post(`/v1/orgs/${org.slug}/monitors/sync`, body);
    if (dryRun) {
      setPreviewed(out.monitors);
    } else {
      toast(`Synced ${out.total} monitors (${out.created} new, ${out.updated} updated).`);
      setSyncOpen(false);
      setPreviewed(null);
      setSpecText("");
      mons.reload();
    }
  });

  const list = mons.data?.monitors ?? [];
  const journeys = list.filter((m) => m.kind === "api" && !m.dns && !m.tcp);
  const tcpChecks = list.filter((m) => !!m.tcp);
  const dnsChecks = list.filter((m) => !!m.dns);
  const combined = [...journeys, ...tcpChecks, ...dnsChecks];
  const healthy = combined.filter((m) => !m.paused && m.state === "up").length;

  return (
    <App
      active="/journeys"
      hub="monitors"
      title="API Journeys, TCP & DNS"
      lead="Chain multi-step authenticated API workflows, probe PostgreSQL / Redis / TLS sockets across 6 continents, verify global DNS records, or sync from OpenAPI."
      actions={
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-line" onClick={() => exportPack.run()} disabled={exportPack.busy}>
            <Icon d={I.down} />{exportPack.busy ? "Exporting…" : "Export JSON"}
          </button>
          {can("admin") && (
            <>
              <button type="button" className="btn btn-line" onClick={() => setSyncOpen((v) => !v)}>
                {syncOpen ? "Close import" : "Import OpenAPI / Sync"}
              </button>
              <a href={`${base}/monitors/new?type=tcp`} className="btn btn-line">New TCP check</a>
              <a href={`${base}/monitors/new?type=dns`} className="btn btn-line"><Icon d={I.globe} />New DNS check</a>
              <a href={`${base}/monitors/new?type=api`} className="btn"><Icon d={I.plus} />New API journey</a>
            </>
          )}
        </div>
      }
    >
      <Problem error={exportPack.error} className="mb-4" />

      {syncOpen && can("admin") && (
        <section className="sheet mb-6 p-5 rise">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <Label className="text-brand!">Monitors-as-Code &amp; OpenAPI 3.x Discovery</Label>
              <p className="mt-1 text-[13.5px] text-ink-2">
                Bootstrap monitors directly from an OpenAPI / Swagger JSON spec or sync an exported <Mono>beacon-monitors.json</Mono> pack idempotently by name.
              </p>
            </div>
            <Tabs
              items={[
                ["openapi", "OpenAPI 3.x Spec"],
                ["pack", "Beacon JSON Pack"],
              ]}
              value={syncMode}
              onChange={(v) => { setSyncMode(v); setPreviewed(null); }}
            />
          </div>

          {syncMode === "openapi" && (
            <Field label="Base URL override (optional if servers[0].url is in the spec)" className="mt-4 max-w-[440px]">
              <input className="field field-mono" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://api.yourcompany.com" />
            </Field>
          )}

          <Field label={syncMode === "openapi" ? "OpenAPI 3.x / Swagger JSON" : "Beacon Monitor Pack JSON"} className="mt-4">
            <textarea
              className="field field-mono min-h-[130px]"
              spellCheck={false}
              value={specText}
              onChange={(e) => setSpecText(e.target.value)}
              placeholder={
                syncMode === "openapi"
                  ? '{"openapi":"3.0.3","servers":[{"url":"https://api.example.com"}],"paths":{"/health":{"get":{"summary":"API Health"}}}}'
                  : '{"monitors":[{"kind":"http","name":"API Health","url":"https://api.example.com/health"}]}'
              }
            />
          </Field>

          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <button type="button" className="btn btn-line" disabled={runSync.busy || !specText.trim()} onClick={() => runSync.run(true)}>
              Preview ({syncMode === "openapi" ? "discover endpoints" : "dry run"})
            </button>
            <button type="button" className="btn" disabled={runSync.busy || !specText.trim()} onClick={() => runSync.run(false)}>
              {runSync.busy ? "Syncing…" : "Sync monitors now"}
            </button>
          </div>
          <Problem error={runSync.error} className="mt-3" />

          {previewed && (
            <div className="mt-4 rounded-[10px] border border-line bg-grid p-3.5 text-[13px]">
              <p className="font-[630] text-ink">Discovered {previewed.length} monitor{previewed.length === 1 ? "" : "s"} ready to sync:</p>
              <ul className="mt-2 grid gap-1 mono text-[12px] text-ink-2">
                {previewed.map((p, idx) => (
                  <li key={idx}>{p.kind.toUpperCase()} · {p.name} → {p.url ?? p.host}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
      {!mons.data ? (
        mons.error ? <Problem error={mons.error} /> : <Loading rows={4} />
      ) : (
        <>
          <Stats
            className="mb-6"
            items={[
              ["API Journeys", journeys.length],
              ["TCP & TLS Ports", tcpChecks.length],
              ["DNS Checks", dnsChecks.length],
              ["Passing now", combined.length ? `${healthy} / ${combined.filter((m) => !m.paused).length}` : "—", combined.some((m) => !m.paused && m.state === "down") ? "down" : combined.length ? "up" : undefined],
              ["30d availability", pct(combined.filter((m) => m.uptime_30d != null).reduce((s, m, _, a) => s + Number(m.uptime_30d) / a.length, 0) || null)],
            ]}
          />

          {combined.length ? (
            <section className="sheet overflow-hidden">
              <MonitorTableHeader />
              {combined.map((m) => <MonitorRow key={m.id} m={m} />)}
            </section>
          ) : (
            <Empty
              card
              icon={I.play}
              title="No API journeys, TCP sockets, or DNS checks yet"
              action={
                can("admin") && (
                  <div className="flex flex-wrap justify-center gap-2">
                    <a href={`${base}/monitors/new?type=api`} className="btn"><Icon d={I.plus} />Create API journey</a>
                    <a href={`${base}/monitors/new?type=tcp`} className="btn btn-line">Create TCP check</a>
                    <a href={`${base}/monitors/new?type=dns`} className="btn btn-line">Create DNS check</a>
                  </div>
                )
              }
            >
              A single `/health` endpoint can return 200 OK while login tokens, PostgreSQL/Redis sockets, or DNS records fail. Chain up to 10 encrypted steps or probe raw sockets across 6 continents.
            </Empty>
          )}

          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {[
              ["Sign in → List → Open", "POST credentials, extract $.data.token, pass Bearer {{token}} to downstream endpoints, and assert JSON fields."],
              ["Layer-4 TCP & TLS Sockets", "Connect directly to PostgreSQL (5432), Redis (6379), MySQL, mail, or custom TLS sockets and verify server greeting banners."],
              ["Multi-region DNS-over-HTTPS", "Verify A, AAAA, CNAME, MX, TXT, and NS answers from every region to catch propagation drift or hijacks early."],
            ].map(([h, p]) => (
              <div key={h} className="sheet p-5">
                <h3 className="h-sub text-[15px]">{h}</h3>
                <p className="mt-1.5 text-[13.5px] leading-[1.55] text-ink-2">{p}</p>
              </div>
            ))}
          </div>
        </>
      )}
    </App>
  );
}

/* ---------- Upstream Dependencies ---------- */

const PRESETS = [
  ["Flutterwave", "https://status.flutterwave.com"], ["Africa's Talking", "https://status.africastalking.com"], ["Twilio", "https://status.twilio.com"],
  ["Cloudflare", "https://www.cloudflarestatus.com"], ["GitHub", "https://www.githubstatus.com"], ["Vercel", "https://www.vercel-status.com"],
  ["Netlify", "https://www.netlifystatus.com"], ["Supabase", "https://status.supabase.com"], ["DigitalOcean", "https://status.digitalocean.com"],
  ["Render", "https://status.render.com"], ["Sentry", "https://status.sentry.io"], ["OpenAI", "https://status.openai.com"],
  ["Discord", "https://discordstatus.com"], ["Atlassian", "https://status.atlassian.com"],
];

const statusJson = (u) => {
  try {
    const x = new URL(u.trim());
    return x.pathname.endsWith(".json") ? x.toString() : `${x.origin}/api/v2/status.json`;
  } catch {
    return u.trim();
  }
};

export function Dependencies() {
  const { org, base, can, incidents } = useOrg();
  const deps = useLoad(`/v1/orgs/${org.slug}/dependencies`, { every: 30_000 });
  const mons = useLoad(`/v1/orgs/${org.slug}/monitors`);
  const [f, setF] = useState({ name: "", url: "", monitor: "" });
  const add = useAction(async () => {
    await api.post(`/v1/orgs/${org.slug}/monitors/${f.monitor}/dependencies`, { name: f.name.trim(), status_url: statusJson(f.url) });
    toast(`${f.name.trim()} linked. Beacon reads their status page within 2 minutes.`);
    setF({ name: "", url: "", monitor: f.monitor });
    deps.reload();
  });
  const list = deps.data?.dependencies ?? [];
  const bad = list.filter((d) => d.status === "degraded" || d.status === "down");
  const matched = incidents.find((i) => i.status === "open" && i.cause && bad.some((d) => d.name === i.cause.name));

  return (
    <App active="/dependencies" hub="monitors" title="Upstream Dependencies" lead="Beacon polls the status feeds of services your product depends on. When a monitor fails while a linked provider is degraded, the incident attributes it automatically.">
      {bad.length > 0 && (
        <section className="sheet border-warn-mark/45 bg-warn-mark/10 p-5 mb-6">
          <Label className="text-warn!">Provider disruption active</Label>
          <p className="h-sub mt-1.5 text-[18px]">{bad.map((d) => d.name).join(", ")} {bad.length > 1 ? "are" : "is"} reporting problems.</p>
          {bad.map((d) => <p key={d.id} className="mt-1 text-[14px] text-ink-2">{d.name}: “{d.description ?? d.status}”{d.since ? ` since ${when(d.since)}` : ""}.</p>)}
          {matched && <p className="mt-2 text-[14px]"><a href={`${base}/incidents/${matched.number}`} className="font-[620] text-brand underline underline-offset-2">INC-{matched.number}</a> names {matched.cause.name} as the likely cause.</p>}
        </section>
      )}

      {deps.data ? (
        list.length ? (
          <div className="sheet divide-y divide-line overflow-hidden">
            {list.map((d) => (
              <div key={d.id} className="grid gap-x-8 gap-y-2 p-4 sm:p-5 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.5fr)_minmax(0,1.3fr)_100px] md:items-center">
                <div className="min-w-0">
                  <p className="text-[15px] font-[610] text-ink">{d.name}</p>
                  <p className="mono text-[12px] text-muted break-all">{d.status_url}</p>
                </div>
                <div>
                  <p className="label">Provider status</p>
                  <p className="mt-0.5 text-[13.5px] text-ink-2">{d.description ?? (d.checked_at ? "Operational" : "Polling within 2 minutes")}</p>
                  {d.checked_at && <p className="text-[12px] text-muted">checked {ago(d.checked_at)}</p>}
                </div>
                <div>
                  <p className="label">Linked monitors</p>
                  <p className="mt-0.5 text-[13.5px] text-ink-2">{d.monitors.join(", ") || "—"}</p>
                </div>
                <div className="md:justify-self-end"><Mark s={depMark(d.status)} /></div>
              </div>
            ))}
          </div>
        ) : <Empty card icon={I.link} title="No upstream services linked yet">Link payment gateways, cloud hosts, SMS providers, or auth services your monitors rely on.</Empty>
      ) : deps.error ? <Problem error={deps.error} /> : <Loading rows={3} />}

      {can("admin") && (
        <Block title="Link an upstream provider" aside="Supports Statuspage.io v2 JSON feeds" className="mt-8">
          <div className="flex flex-wrap gap-2 pt-4">
            {PRESETS.map(([n, u]) => (
              <button key={n} type="button" className={`btn btn-line btn-sm ${f.name === n ? "border-brand! bg-[var(--brand-tint)]! text-brand!" : ""}`} onClick={() => setF((x) => ({ ...x, name: n, url: u }))}>
                {n}
              </button>
            ))}
          </div>
          <form className="mt-5 grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); add.run(); }}>
            <Field label="Service"><input className="field" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required placeholder="Flutterwave" /></Field>
            <Field label="Its status page" error={add.error?.about?.("status_url")}><input className="field field-mono" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} required placeholder="https://status.example.com" /></Field>
            <Field label="Used by">
              <select className="field" value={f.monitor} onChange={(e) => setF({ ...f, monitor: e.target.value })} required>
                <option value="">Choose a monitor</option>
                {(mons.data?.monitors ?? []).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </Field>
            <button className="btn" disabled={add.busy}>{add.busy ? "Adding…" : "Add"}</button>
          </form>
          <Problem error={add.error && !add.error.about?.("status_url") ? add.error : null} className="mt-3" />
        </Block>
      )}
    </App>
  );
}

/* ---------- What Changed (Deploy & Config Correlation) ---------- */

const KINDS = [["all", "Everything"], ["deploy", "Deploys"], ["flag", "Flags"], ["dns", "DNS"], ["certificate", "Certificates"], ["response", "Responses"], ["config", "Config"], ["other", "Other"]];

export function Changes() {
  const { org, base, can, incidents } = useOrg();
  const changes = useLoad(`/v1/orgs/${org.slug}/changes`, { every: 30_000 });
  const [k, setK] = useState("all");
  const [f, setF] = useState({ kind: "deploy", description: "", ref: "", actor: "" });
  const record = useAction(async () => {
    await api.post(`/v1/orgs/${org.slug}/changes`, {
      kind: f.kind,
      description: f.description.trim(),
      ...(f.ref.trim() ? { ref: f.ref.trim() } : {}),
      ...(f.actor.trim() ? { actor: f.actor.trim() } : {}),
      source: "Beacon app",
    });
    setF({ ...f, description: "", ref: "" });
    toast("Change recorded.");
    changes.reload();
  });
  const after = (c) => incidents.filter((i) => { const d = new Date(i.opened_at) - new Date(c.at); return d >= 0 && d <= 30 * 60_000; }).sort((a, b) => new Date(a.opened_at) - new Date(b.opened_at))[0];
  const list = (changes.data?.changes ?? []).filter((c) => k === "all" || c.kind === k);
  const origin = location.origin;

  return (
    <App active="/changes" hub="monitors" title="What Changed" lead="Deploys, feature flags, DNS edits, and config updates — automatically correlated with any incident that opens within 30 minutes.">
      <Tabs items={KINDS} value={k} onChange={setK} />
      {changes.data ? (
        list.length ? (
          <ol className="sheet mt-4 divide-y divide-line px-5">
            {list.map((c) => {
              const inc = after(c);
              return (
                <li key={c.id} className="grid gap-x-6 gap-y-1 py-4 md:grid-cols-[135px_120px_minmax(0,1fr)_minmax(0,0.85fr)] md:items-center">
                  <Mono className="text-muted">{when(c.at)}</Mono>
                  <span className="text-[13.5px] font-[610] text-ink">{kindWord(c.kind)}</span>
                  <span className="min-w-0">
                    <span className="block text-[14px] text-ink">{c.ref && <Mono className="mr-1.5 rounded bg-raise px-1.5 py-0.5 text-brand">{c.ref}</Mono>}{c.description}</span>
                    <span className="block text-[12.5px] text-muted">{[c.actor, c.source].filter(Boolean).join(" · ") || "—"}</span>
                  </span>
                  <span className="text-[13px]">
                    {inc ? (
                      <a href={`${base}/incidents/${inc.number}`} className="font-[610] text-down hover:underline">
                        {dur(new Date(inc.opened_at) - new Date(c.at))} later: INC-{inc.number} opened
                      </a>
                    ) : (
                      <span className="text-muted">No incident followed</span>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
        ) : <Empty card icon={I.doc} className="mt-4" title={`No changes recorded${k !== "all" ? " of this kind" : ""} yet`} />
      ) : changes.error ? <Problem error={changes.error} className="mt-4" /> : <Loading rows={3} className="mt-4" />}

      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
        {can("admin") && (
          <Block title="Record a change">
            <form className="grid gap-4 pt-4" onSubmit={(e) => { e.preventDefault(); record.run(); }}>
              <div className="grid gap-4 sm:grid-cols-[150px_minmax(0,1fr)]">
                <Field label="Kind"><select className="field" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{KINDS.slice(1).map(([v, t]) => <option key={v} value={v}>{t.replace(/s$/, "")}</option>)}</select></Field>
                <Field label="What changed" error={record.error?.about?.("description")}><input className="field" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} required maxLength={300} placeholder="checkout: retry payments on 502" /></Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Reference (optional)" hint="Commit SHA, tag, or PR"><input className="field field-mono" value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} maxLength={80} /></Field>
                <Field label="Who (optional)"><input className="field" value={f.actor} onChange={(e) => setF({ ...f, actor: e.target.value })} maxLength={80} /></Field>
              </div>
              <div><button className="btn" disabled={record.busy}>{record.busy ? "Recording…" : "Record it"}</button></div>
              <Problem error={record.error && !record.error.about?.("description") ? record.error : null} />
            </form>
          </Block>
        )}
        <Block title="From your CI/CD pipeline" aside={<a href={`${base}/settings/developers`} className="font-[560] text-brand hover:underline">Create API key</a>}>
          <p className="pt-3 text-[13.5px] text-ink-2">Send each deploy from GitHub Actions, GitLab CI, or any shell pipeline using a key with the <Mono>changes</Mono> scope:</p>
          <pre tabIndex={0} className="mono mt-3 overflow-x-auto rounded-[8px] border border-line bg-grid p-3 text-[12px] leading-[1.6]">{`curl -X POST ${origin}/v1/orgs/${org.slug}/changes \\
  -H "authorization: Bearer $BEACON_KEY" \\
  -H "content-type: application/json" \\
  -d '{"kind":"deploy","ref":"'$GIT_SHA'","description":"checkout v2.4","actor":"ci"}'`}</pre>
        </Block>
      </div>
    </App>
  );
}
