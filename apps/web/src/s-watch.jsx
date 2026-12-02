// Heartbeats, TLS Certificate & RDAP Domain Expiry Watch, Planned Maintenance, Blameless Postmortems, and SLA Uptime Reports.
import { useState } from "react";
import { ago, dur, every, num, when } from "./format";
import { api, csv, download, navigate, useAction, useLoad } from "./lib";
import { sealWords } from "./seal";
import {
  App, ask, Block, copy, Empty, Field, I, Icon, Loading,
  Mark, Mono, monitorMark, Problem, Stats, Tabs, toast, useOrg,
} from "./ui";

const daysLeft = (t) => Math.floor((new Date(t).getTime() - Date.now()) / 86_400_000);
const dateOnly = (t) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

const PROVIDER_LABEL = { sentry: "Sentry", grafana: "Grafana / Alertmanager", github: "GitHub Actions", generic: "Custom Webhook" };

export function watchLine(m) {
  if (m.dns) return `DNS-over-HTTPS · ${m.dns.host} (${m.dns.record_type} record)`;
  if (m.tcp) return `${m.tcp.tls ? "TLS" : "TCP"} socket · ${m.tcp.host}:${m.tcp.port}`;
  if (m.inbound) return `Inbound alert webhook (${PROVIDER_LABEL[m.inbound.provider] ?? m.inbound.provider}) · ${m.last_ping_at ? `last event ${ago(m.last_ping_at)}` : "listening"}`;
  if (m.kind === "heartbeat") return `Heartbeat · every ${every(m.interval_seconds)} · ${m.last_ping_at ? `last check-in ${ago(m.last_ping_at)}` : "no check-in yet"}`;
  if (m.kind === "tls" || m.kind === "domain") {
    const what = m.kind === "tls" ? "Certificate" : "Domain";
    return `${what} · ${m.url} · ${m.expires_at ? `runs out in ${daysLeft(m.expires_at)} days` : m.watch_note ? "couldn't read it yet" : "first reading within a minute"}`;
  }
  if (m.kind === "api") return `Multi-step API · starts at ${m.url}`;
  return `${m.method} ${m.url}`;
}

function InboundHelp({ url, provider = "generic" }) {
  const secretHidden = String(url).includes("••••");
  const lines = [
    [
      "Trigger an incident (Sentry / Grafana / Custom JSON)",
      `curl -X POST "${url}" \\\n  -H "content-type: application/json" \\\n  -d '{"status":"firing","title":"Payment worker OOM in prod"}'`,
    ],
    [
      "Auto-resolve the open incident",
      `curl -X POST "${url}" \\\n  -H "content-type: application/json" \\\n  -d '{"status":"resolved","title":"Payment worker healthy"}'`,
    ],
  ];
  return (
    <Block title={`Inbound ${PROVIDER_LABEL[provider] ?? "Alert"} Webhook`} aside={secretHidden ? "Visible to workspace admins" : "Treat this URL as a secret token"}>
      <p className="pt-3 text-[13.5px] text-ink-2">
        Paste this webhook URL into {PROVIDER_LABEL[provider] ?? "your alerting tool"}. Beacon normalizes Sentry, Grafana/Alertmanager, GitHub Actions, and custom JSON payloads automatically.
      </p>
      <div className="mt-3.5 flex flex-wrap items-center gap-3">
        <Mono className="min-w-0 grow break-all rounded-[8px] border border-line bg-grid px-3 py-2 text-[13px]">{url}</Mono>
        {!secretHidden && <button type="button" className="btn btn-line btn-sm" onClick={() => copy(url)}><Icon d={I.copy} />Copy URL</button>}
      </div>
      {!secretHidden && (
        <div className="mt-5 grid gap-4">
          {lines.map(([k, v]) => (
            <div key={k}>
              <p className="text-[13px] font-[580] text-ink-2">{k}</p>
              <pre tabIndex={0} className="mono mt-1.5 overflow-x-auto rounded-[8px] border border-line bg-grid p-3 text-[12px]">{v}</pre>
            </div>
          ))}
        </div>
      )}
    </Block>
  );
}

function PingHelp({ url }) {
  const lines = [
    ["At the end of a cron job", `0 2 * * * /opt/backup.sh && curl -fsS --retry 3 ${url} > /dev/null`],
    ["From any script or worker", `curl -fsS --retry 3 ${url}`],
    ["Report an explicit job failure", `curl -fsS -X POST --data "disk full" ${url}/fail`],
  ];
  return (
    <Block title="Its check-in address" aside="Treat this URL as a secret token">
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Mono className="min-w-0 grow break-all rounded-[8px] border border-line bg-grid px-3 py-2 text-[13px]">{url}</Mono>
        <button type="button" className="btn btn-line btn-sm" onClick={() => copy(url)}><Icon d={I.copy} />Copy</button>
      </div>
      <div className="mt-5 grid gap-4">
        {lines.map(([k, v]) => (
          <div key={k}>
            <p className="text-[13px] font-[580] text-ink-2">{k}</p>
            <pre tabIndex={0} className="mono mt-1.5 overflow-x-auto rounded-[8px] border border-line bg-grid p-3 text-[12px]">{v}</pre>
          </div>
        ))}
      </div>
    </Block>
  );
}

const PERIODS = [[300, "5 minutes"], [900, "15 minutes"], [3600, "1 hour"], [21600, "6 hours"], [86400, "1 day"], [604800, "1 week"]];
const GRACE = [[60, "1 minute"], [300, "5 minutes"], [900, "15 minutes"], [3600, "1 hour"]];

export function WatchForm({ kind, slug, base, policies, components }) {
  const [f, setF] = useState({ name: "", provider: "sentry", every: 3600, grace: 300, host: "", warn: kind === "tls" ? 14 : 30, component: "", policy_id: "" });
  const [made, setMade] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = useAction(async () => {
    const common = { component: f.component.trim() || null, policy_id: f.policy_id || null };
    if (kind === "inbound") {
      const out = await api.post(`/v1/orgs/${slug}/inbound`, { name: f.name.trim(), provider: f.provider, ...common });
      toast("Inbound alert webhook ready.");
      setMade({ ...out, inbound: true });
    } else if (kind === "heartbeat") {
      const out = await api.post(`/v1/orgs/${slug}/heartbeats`, { name: f.name.trim(), every_seconds: Number(f.every), grace_seconds: Number(f.grace), ...common });
      toast("Heartbeat ready. Add its address to your job.");
      setMade(out);
    } else {
      const host = f.host.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
      const out = await api.post(`/v1/orgs/${slug}/expiry`, { kind, host, warn_days: Number(f.warn), ...common });
      toast("Watching. The first reading arrives within a minute.");
      navigate(`${base}/monitors/${out.monitor.id}`);
    }
  });
  const err = (k) => save.error?.about?.(k);
  if (made) {
    return (
      <div className="min-w-0 flex-[999_1_520px] grid gap-6 content-start rise">
        <div className="sheet p-5">
          <Mark s="up" word={made.inbound ? "Listening for inbound alerts" : "Waiting for its first check-in"} />
          <h2 className="h-sub mt-3 text-[20px]">{made.monitor.name} is ready</h2>
          <p className="mt-1 text-[14px] text-ink-2">
            {made.inbound
              ? "Any firing event POSTed to this address opens a Beacon incident, correlates recent deploys, seals the SHA-256 chain, and pages on-call."
              : `Beacon expects a check-in every ${every(made.monitor.interval_seconds)}, allowing ${dur(made.monitor.grace_seconds * 1000)} grace before opening an incident.`}
          </p>
        </div>
        {made.inbound ? <InboundHelp url={made.webhook_url} provider={f.provider} /> : <PingHelp url={made.ping_url} />}
        <div><a href={`${base}/monitors/${made.monitor.id}`} className="btn">Open monitor <Icon d={I.arrow} /></a></div>
      </div>
    );
  }
  return (
    <form className="min-w-0 flex-[999_1_520px] grid gap-6 content-start" onSubmit={(e) => { e.preventDefault(); save.run(); }}>
      {kind === "inbound" ? (
        <Block title="Inbound alert webhook" aside="Sentry · Grafana · GitHub · Custom JSON">
          <p className="pt-4 text-[14px] text-ink-2">
            Receive push alerts directly from your backend error tracker, Prometheus/Grafana metrics, or CI/CD workflows to page on-call and seal your incident log.
          </p>
          <div className="grid gap-4 pt-4 sm:grid-cols-2">
            <Field label="Source integration">
              <select className="field" value={f.provider} onChange={set("provider")}>
                <option value="sentry">Sentry (Issue &amp; Metric Alerts)</option>
                <option value="grafana">Grafana / Prometheus Alertmanager</option>
                <option value="github">GitHub Actions (Workflow Failures)</option>
                <option value="generic">Custom JSON / PagerDuty-style Webhook</option>
              </select>
            </Field>
            <Field label="Name" error={err("name")}>
              <input className="field" value={f.name} onChange={set("name")} required maxLength={120} placeholder="Sentry · Checkout Service" />
            </Field>
          </div>
        </Block>
      ) : kind === "heartbeat" ? (
        <Block title="Heartbeat">
          <p className="pt-4 text-[14px] text-ink-2">Your scheduled job pings its unique URL when complete. Missed deadlines open an incident automatically.</p>
          <div className="grid gap-4 pt-4 sm:grid-cols-3">
            <Field label="Name" error={err("name")}><input className="field" value={f.name} onChange={set("name")} required maxLength={120} placeholder="Nightly backup" /></Field>
            <Field label="It should check in every"><select className="field" value={f.every} onChange={set("every")}>{PERIODS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Field>
            <Field label="Allow it to be late by"><select className="field" value={f.grace} onChange={set("grace")}>{GRACE.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Field>
          </div>
        </Block>
      ) : (
        <Block title={kind === "tls" ? "TLS certificate" : "Domain expiry"}>
          <p className="pt-4 text-[14px] text-ink-2">
            {kind === "tls"
              ? "Beacon queries public certificate transparency logs (crt.sh) twice daily and alerts before your newest certificate expires."
              : "Beacon queries domain registry RDAP records twice daily and alerts well ahead of domain expiration."}
          </p>
          <div className="grid gap-4 pt-4 sm:grid-cols-[minmax(0,1fr)_200px]">
            <Field label={kind === "tls" ? "Name on the certificate" : "Registered domain"} error={err("host")} hint={kind === "tls" ? "Like shop.example.com" : "Like example.com, without www"}>
              <input className="field field-mono" value={f.host} onChange={set("host")} required autoComplete="off" spellCheck={false} placeholder={kind === "tls" ? "shop.example.com" : "example.com"} />
            </Field>
            <Field label="Warn this many days before"><input className="field field-mono" type="number" min={1} max={180} value={f.warn} onChange={set("warn")} required /></Field>
          </div>
        </Block>
      )}
      <Block title="When it fails">
        <div className="grid gap-4 pt-4 sm:grid-cols-2">
          <Field label="Escalation policy">
            <select className="field" value={f.policy_id} onChange={set("policy_id")}>
              <option value="">None: tell the organisation's channels only</option>
              {policies.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="On the status page, show it as" hint="Leave empty to keep it off public components">
            <input className="field" list="components" value={f.component} onChange={set("component")} placeholder="Backups" />
          </Field>
          <datalist id="components">{components.map((c) => <option key={c} value={c} />)}</datalist>
        </div>
      </Block>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn" disabled={save.busy}>{save.busy ? "Saving…" : kind === "inbound" ? "Create inbound webhook" : kind === "heartbeat" ? "Make the heartbeat" : "Start watching"}</button>
      </div>
      <Problem error={save.error && !err("name") && !err("host") ? save.error : null} />
    </form>
  );
}

export function WatchDetail({ data, pause, base }) {
  const { can } = useOrg();
  const { monitor: m, results, stats } = data;
  const s = m.in_maintenance ? "late" : monitorMark(m);
  const beat = m.kind === "heartbeat" && !m.inbound;
  const isInbound = !!m.inbound;
  const days = m.expires_at ? daysLeft(m.expires_at) : null;
  const items = isInbound
    ? [
        ["Source", PROVIDER_LABEL[m.inbound.provider] ?? m.inbound.provider],
        ["Mode", "Push webhook"],
        ["Last event", m.last_ping_at ? ago(m.last_ping_at) : "none yet"],
        ["Events kept", num(results.length)],
        ["Incidents, 30 days", num(stats.incidents_30d)],
      ]
    : beat
    ? [["Expected", `every ${every(m.interval_seconds)}`], ["Allowed late", dur(m.grace_seconds * 1000)], ["Last check-in", m.last_ping_at ? ago(m.last_ping_at) : "none yet"], ["Next deadline", m.paused ? "paused" : when(m.next_due_at)], ["Incidents, 30 days", num(stats.incidents_30d)]]
    : [["Runs out", m.expires_at ? dateOnly(m.expires_at) : "—", days != null && days <= m.warn_days ? "down" : undefined], ["Days left", days ?? "—", days != null && days <= m.warn_days ? "down" : "up"], ["Warns at", `${m.warn_days} days`], ["Last read", results[0] ? ago(results[0].checked_at) : "—"], ["Incidents, 30 days", num(stats.incidents_30d)]];

  return (
    <>
      <div className="pt-5 pb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <p className="hidden lg:block text-[12px] text-muted"><a href={beat || isInbound ? `${base}/heartbeats` : base} className="font-[540] text-ink-2 hover:underline">{beat || isInbound ? "Heartbeats & Webhooks" : "Overview"}</a>{m.component ? ` / ${m.component}` : ""}</p>
          <div className="lg:mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1"><h1 className="h-title text-[20px] md:text-[22px]">{m.name}</h1><Mark s={s} word={m.in_maintenance ? "Maintenance" : undefined} /></div>
          <p className="mt-0.5 mono text-[12px] text-muted break-all">{isInbound ? `Inbound ${PROVIDER_LABEL[m.inbound.provider] ?? "Alert"} Webhook` : beat ? "Heartbeat" : m.kind === "tls" ? `Certificate · ${m.url}` : `Domain · ${m.url}`}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {can("admin") && <button type="button" className="btn btn-line btn-sm" onClick={() => pause.run(!m.paused)} disabled={pause.busy}><Icon d={m.paused ? I.play : I.pause} />{m.paused ? "Resume" : "Pause"}</button>}
          {stats.open_incident && <a href={`${base}/incidents/${stats.open_incident}`} className="btn btn-red btn-sm">INC-{stats.open_incident}</a>}
        </div>
      </div>
      <Stats items={items} />
      {m.watch_note && <p className="mt-4 rounded-[10px] bg-warn-mark/10 px-4 py-3 text-[14px] text-ink-2 ring-1 ring-inset ring-warn-mark/30">Beacon couldn't read it last time: {m.watch_note}. It retries within the hour without paging anyone.</p>}
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        {isInbound ? <InboundHelp url={m.url} provider={m.inbound.provider} /> : beat ? <PingHelp url={m.url} /> : (
          <Block title="Data source">
            <p className="pt-4 text-[14px] leading-[1.6] text-ink-2">{m.kind === "tls" ? "Public certificate transparency logs (crt.sh), checked twice daily for the newest valid certificate covering this host." : "Official domain registry RDAP records (rdap.org), checked twice daily."}</p>
            <p className="mt-3 text-[13px] text-muted">Opens an incident when {m.warn_days} days or fewer remain, and resolves automatically once renewed.</p>
          </Block>
        )}
        <Block title="Recent events" aside={results.length ? `${results.length} kept` : null}>
          {results.length ? (
            <ul className="divide-y divide-line text-[14px]">
              {results.slice(0, 12).map((r, i) => (
                <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2.5">
                  <span className="min-w-0"><Mark s={r.ok ? "up" : "down"} word={r.ok ? (isInbound ? "Resolved" : beat ? "Checked in" : "Fine") : isInbound ? "Firing" : beat ? "Missed" : "Warning"} /> <span className="text-ink-2">{r.error ?? ""}</span></span>
                  <Mono className="text-muted">{when(r.checked_at)}</Mono>
                </li>
              ))}
            </ul>
          ) : <p className="pt-3 text-[14px] text-muted">{isInbound ? "No webhook events received yet." : beat ? "No check-ins yet." : "The first reading arrives within a minute."}</p>}
        </Block>
      </div>
    </>
  );
}

export function HeartbeatsPage() {
  const { org, base, can } = useOrg();
  const mons = useLoad(`/v1/orgs/${org.slug}/monitors`, { every: 30_000 });
  const beats = (mons.data?.monitors ?? []).filter((m) => m.kind === "heartbeat");
  return (
    <App
      active="/heartbeats"
      hub="monitors"
      title="Heartbeats & Inbound Webhooks"
      lead="Dead-man's-switch checks for cron jobs and push webhook receivers for Sentry, Grafana/Alertmanager, GitHub Actions, and internal services."
      actions={
        can("admin") && (
          <div className="flex flex-wrap gap-2">
            <a href={`${base}/monitors/new?type=inbound`} className="btn btn-line"><Icon d={I.bolt} />New inbound webhook</a>
            <a href={`${base}/monitors/new?type=heartbeat`} className="btn"><Icon d={I.plus} />New heartbeat</a>
          </div>
        )
      }
    >
      {!mons.data ? (
        mons.error ? <Problem error={mons.error} /> : <Loading rows={3} />
      ) : beats.length ? (
        <div className="sheet overflow-hidden scroll-x">
          <table className="data-table stack min-w-[660px]">
            <thead>
              <tr>
                <th>Monitor</th>
                <th>Cadence</th>
                <th>Last signal</th>
                <th className="num-col">State</th>
              </tr>
            </thead>
            <tbody>
              {beats.map((m) => {
                const late = m.state === "down" && !m.paused;
                const isIn = !!m.inbound;
                return (
                  <tr key={m.id}>
                    <td data-label="Monitor">
                      <a href={`${base}/monitors/${m.id}`} className="inline-flex items-center gap-2 font-[580] text-ink hover:text-brand hover:underline">
                        <span>{m.name}</span>
                        <span className="mono rounded bg-raise px-1.5 py-0.5 text-[10px] font-[550] text-muted">{isIn ? (PROVIDER_LABEL[m.inbound.provider] ?? "Webhook") : "Cron"}</span>
                      </a>
                      {m.component && <span className="block text-[11.5px] text-muted">{m.component}</span>}
                    </td>
                    <td data-label="Cadence" className="text-ink-2">{isIn ? `Inbound ${PROVIDER_LABEL[m.inbound.provider] ?? "webhook"}` : `Every ${every(m.interval_seconds)} · ${dur(m.grace_seconds * 1000)} grace`}</td>
                    <td data-label="Last signal"><Mono className="text-muted">{m.last_ping_at ? `${isIn ? "event" : "in"} ${ago(m.last_ping_at)}` : isIn ? "listening" : "never"}</Mono></td>
                    <td data-label="State" className="num-col"><Mark s={m.paused ? "paused" : late ? "down" : m.state === "up" || isIn ? "up" : "waiting"} word={m.paused ? "Paused" : late ? (isIn ? "Firing" : "Late") : isIn ? "Listening" : m.state === "up" ? "On time" : "Waiting"} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty
          card
          icon={I.heart}
          title="No heartbeats or inbound webhooks yet"
          action={
            can("admin") && (
              <div className="flex flex-wrap justify-center gap-2">
                <a href={`${base}/monitors/new?type=inbound`} className="btn"><Icon d={I.bolt} />New inbound webhook</a>
                <a href={`${base}/monitors/new?type=heartbeat`} className="btn btn-line"><Icon d={I.plus} />New heartbeat</a>
              </div>
            )
          }
        >
          Monitor nightly backups and cron jobs by deadline, or ingest push alerts directly from Sentry, Grafana, GitHub Actions, and internal workers.
        </Empty>
      )}
    </App>
  );
}

/* ---------- Planned Maintenance ---------- */

const local = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };

export function MaintenancePage() {
  const { org, can } = useOrg();
  const list = useLoad(`/v1/orgs/${org.slug}/maintenance`, { every: 60_000 });
  const mons = useLoad(`/v1/orgs/${org.slug}/monitors`);
  const start = new Date(Date.now() + 3_600_000);
  start.setMinutes(0, 0, 0);
  const [f, setF] = useState({ title: "", notice: "", from: local(start), until: local(start.getTime() + 3_600_000), all: true, ids: [] });
  const plan = useAction(async () => {
    await api.post(`/v1/orgs/${org.slug}/maintenance`, { title: f.title.trim(), ...(f.notice.trim() ? { notice: f.notice.trim() } : {}), starts_at: new Date(f.from).toISOString(), ends_at: new Date(f.until).toISOString(), monitor_ids: f.all ? [] : f.ids });
    toast("Planned. It's on your status page now.");
    setF({ ...f, title: "", notice: "" });
    list.reload();
  });
  const cancel = useAction(async (w) => {
    if (!(await ask({ title: `Cancel “${w.title}”?`, body: "Alerts work normally again at once, and the status page stops announcing it.", yes: "Cancel the window", danger: true }))) return;
    await api.del(`/v1/orgs/${org.slug}/maintenance/${w.id}`);
    toast("Cancelled.");
    list.reload();
  });
  const rows = list.data?.maintenance ?? [];
  const now = Date.now();
  const coming = rows.filter((w) => new Date(w.ends_at) > now).sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));
  const past = rows.filter((w) => new Date(w.ends_at) <= now);
  const err = (k) => plan.error?.about?.(k);

  return (
    <App active="/settings/maintenance" hub="status" title="Planned Maintenance" lead="Schedule maintenance windows in advance. Checks continue recording evidence while paging is muted and customers see a banner on your status page.">
      <div className="flex flex-wrap gap-6">
        <div className="min-w-0 flex-[999_1_520px] grid gap-6 content-start">
          <Block title="Active & upcoming windows">
            {!list.data ? <Loading rows={2} className="pt-3" /> : coming.length ? (
              <ul className="divide-y divide-line pt-1">
                {coming.map((w) => (
                  <li key={w.id} className="grid gap-x-4 gap-y-1 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-[15px] font-[610] text-ink">{w.title}{w.active && <Mark s="late" word="Happening now" />}</p>
                      <Mono className="text-ink-2">{when(w.starts_at)} → {when(w.ends_at)}</Mono>
                      <p className="text-[13px] text-muted">{w.monitor_ids.length ? w.monitor_names.join(", ") : "Every monitor"}{w.notice ? ` · “${w.notice}”` : ""}</p>
                    </div>
                    {can("admin") && <button type="button" className="btn btn-ghost btn-sm justify-self-start" onClick={() => cancel.run(w)}>Cancel</button>}
                  </li>
                ))}
              </ul>
            ) : <p className="pt-3 text-[14px] text-muted">Nothing planned.</p>}
            <Problem error={cancel.error} className="mt-2" />
          </Block>
          {past.length > 0 && (
            <Block title="Completed (last 30 days)">
              <ul className="divide-y divide-line text-[14px]">
                {past.map((w) => <li key={w.id} className="flex flex-wrap justify-between gap-x-3 py-2.5"><span>{w.title}</span><Mono className="text-muted">{when(w.starts_at)} → {when(w.ends_at)}</Mono></li>)}
              </ul>
            </Block>
          )}
        </div>

        {can("admin") && (
          <form className="min-w-0 flex-[1_1_340px] sheet p-5 grid gap-4 content-start" onSubmit={(e) => { e.preventDefault(); plan.run(); }}>
            <p className="h-sub text-[16px]">Plan maintenance</p>
            <Field label="What" error={err("title")}><input className="field" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required maxLength={120} placeholder="Database upgrade" /></Field>
            <Field label="From"><input className="field field-mono" type="datetime-local" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} required /></Field>
            <Field label="Until" error={err("ends_at")}><input className="field field-mono" type="datetime-local" value={f.until} onChange={(e) => setF({ ...f, until: e.target.value })} required /></Field>
            <fieldset className="grid gap-1.5">
              <legend className="mb-1.5 text-[13px] font-[580] text-ink-2">Which monitors stay quiet</legend>
              <label className="flex items-center gap-2 text-[14px]"><input type="radio" checked={f.all} onChange={() => setF({ ...f, all: true })} />Every monitor</label>
              <label className="flex items-center gap-2 text-[14px]"><input type="radio" checked={!f.all} onChange={() => setF({ ...f, all: false })} />Only these</label>
              {!f.all && (
                <div className="mt-1 grid max-h-48 gap-1 overflow-y-auto rounded-[8px] border border-line bg-grid p-2.5">
                  {(mons.data?.monitors ?? []).map((m) => (
                    <label key={m.id} className="flex items-center gap-2 text-[13.5px]">
                      <input type="checkbox" checked={f.ids.includes(m.id)} onChange={() => setF({ ...f, ids: f.ids.includes(m.id) ? f.ids.filter((x) => x !== m.id) : [...f.ids, m.id] })} />
                      <span>{m.name}</span>
                    </label>
                  ))}
                </div>
              )}
            </fieldset>
            <Field label="Tell your customers (optional)" hint="Published on your status page alongside the window"><textarea className="field min-h-20" value={f.notice} onChange={(e) => setF({ ...f, notice: e.target.value })} maxLength={600} placeholder="Checkout may pause briefly during primary failover." /></Field>
            <button className="btn" disabled={plan.busy || (!f.all && !f.ids.length)}>{plan.busy ? "Planning…" : "Plan it"}</button>
            <Problem error={plan.error && !err("title") && !err("ends_at") ? plan.error : null} />
          </form>
        )}
      </div>
    </App>
  );
}

/* ---------- Blameless Postmortems ---------- */

export function PostmortemsPage() {
  const { org, base } = useOrg();
  const list = useLoad(`/v1/orgs/${org.slug}/postmortems`);
  const rows = list.data?.incidents ?? [];
  return (
    <App active="/postmortems" hub="incidents" title="Postmortems" lead="Blameless incident reviews backed by sealed timelines. Publishing a postmortem seals its summary onto your public status page.">
      {!list.data ? (
        list.error ? <Problem error={list.error} /> : <Loading rows={3} />
      ) : rows.length ? (
        <div className="sheet divide-y divide-line px-5 py-1">
          {rows.map((x) => (
            <a key={x.number} href={`${base}/incidents/${x.number}/postmortem`} className="grid gap-x-6 gap-y-1 py-3.5 sm:grid-cols-[minmax(0,1fr)_150px_140px] sm:items-center hover:bg-raise/40">
              <span className="min-w-0">
                <span className="block text-[15px] font-[610] text-ink">{x.title}</span>
                <Mono className="text-muted">INC-{x.number} · {when(x.opened_at)}</Mono>
              </span>
              <span className="text-[13px] text-ink-2">{x.status === "open" ? "Still open" : `lasted ${dur(new Date(x.resolved_at) - new Date(x.opened_at))}`}</span>
              <span className="sm:justify-self-end"><Mark s={x.published_at ? "up" : x.written ? "late" : "waiting"} word={x.published_at ? "Published" : x.written ? "Draft" : "Not written"} /></span>
            </a>
          ))}
        </div>
      ) : (
        <Empty card icon={I.doc} title="No incidents to review yet">Postmortems are created from resolved incidents.</Empty>
      )}
    </App>
  );
}

export function PostmortemEditor({ n }) {
  const { org, base, can } = useOrg();
  const inc = useLoad(`/v1/orgs/${org.slug}/incidents/${n}`);
  const pm = useLoad(`/v1/orgs/${org.slug}/incidents/${n}/postmortem`);
  if (!inc.data || !pm.data) return <App active="/postmortems">{inc.error || pm.error ? <Problem error={inc.error ?? pm.error} className="pt-8" /> : <Loading rows={3} />}</App>;
  return <PostmortemBody key={pm.data.postmortem?.updated_at ?? "new"} n={n} slug={org.slug} base={base} canWrite={can("responder")} data={inc.data} p={pm.data.postmortem} reload={pm.reload} />;
}

function PostmortemBody({ n, slug, base, canWrite, data, p, reload }) {
  const { incident: i, timeline, updates } = data;
  const [f, setF] = useState({ summary: p?.summary ?? "", cause: p?.cause ?? "", went_well: p?.went_well ?? "", actions: p?.actions ?? [] });
  const body = () => ({ ...f, actions: f.actions.filter((a) => a.text.trim()).map((a) => ({ ...a, text: a.text.trim() })) });
  const save = useAction(async () => {
    await api.put(`/v1/orgs/${slug}/incidents/${n}/postmortem`, body());
    toast("Saved.");
    reload();
  });
  const publish = useAction(async () => {
    if (!(await ask({ title: "Publish this postmortem?", body: "What happened and why go on your public status page with the incident, sealed into its history. The action items stay inside Beacon.", yes: "Publish" }))) return;
    await api.put(`/v1/orgs/${slug}/incidents/${n}/postmortem`, body());
    await api.post(`/v1/orgs/${slug}/incidents/${n}/postmortem/publish`);
    toast("Published to your status page.");
    reload();
  });
  const setAction = (k, a) => setF((x) => ({ ...x, actions: x.actions.map((y, j) => (j === k ? a : y)) }));
  const lasted = (i.resolved_at ? new Date(i.resolved_at) : new Date()) - new Date(i.opened_at);
  const area = (k, label, hint) => (
    <Field label={label} hint={hint}>
      <textarea className="field min-h-28 text-[14.5px] leading-[1.6]" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} disabled={!canWrite} maxLength={4000} />
    </Field>
  );

  return (
    <App active="/postmortems" title={null}>
      <div className="pt-6 pb-6">
        <p className="text-[13px] text-muted"><a href={`${base}/postmortems`} className="font-[560] text-ink-2 underline underline-offset-2">Postmortems</a> / <a href={`${base}/incidents/${n}`} className="font-[560] text-ink-2 underline underline-offset-2">INC-{n}</a></p>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1"><h1 className="h-title text-[28px] md:text-[32px]">{i.title}</h1><Mark s={p?.published_at ? "up" : p ? "late" : "waiting"} word={p?.published_at ? `Published ${when(p.published_at)}` : p ? "Draft" : "Not written"} /></div>
        {p?.published_at && <p className="mt-1 text-[13.5px] text-ink-2">Live on your status page: <a href={`/s/${slug}/incidents/${n}`} target="_blank" rel="noreferrer" className="text-brand underline">open public record</a>{p.updated_at > p.published_at ? ". Edited since; publish again to seal the updated revision." : "."}</p>}
      </div>
      <Stats items={[["Lasted", dur(lasted)], ["Answered in", i.acknowledged_at ? dur(new Date(i.acknowledged_at) - new Date(i.opened_at)) : "never"], ["Regions", i.regions.length], ["Customer updates", updates.length]]} />
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <form className="grid gap-6 content-start" onSubmit={(e) => { e.preventDefault(); save.run(); }}>
          <Block title="The write-up" aside="Blameless: describe system mechanics, not individuals">
            <div className="grid gap-5 pt-4">
              {area("summary", "What happened", "Plain words a customer can understand")}
              {area("cause", "Why it happened")}
              {area("went_well", "What went well", "Internal to your workspace")}
            </div>
          </Block>
          <Block title="Follow-up actions" aside="Internal to your workspace">
            <ul className="grid gap-3 pt-4">
              {f.actions.map((a, k) => (
                <li key={k} className="grid gap-2 sm:grid-cols-[22px_minmax(0,1fr)_130px_100px_32px] sm:items-center">
                  <input type="checkbox" checked={a.done} onChange={(e) => setAction(k, { ...a, done: e.target.checked })} aria-label="Done" disabled={!canWrite} />
                  <input className="field" value={a.text} onChange={(e) => setAction(k, { ...a, text: e.target.value })} placeholder="Add circuit breaker timeout" aria-label="Action" disabled={!canWrite} maxLength={300} />
                  <input className="field" value={a.owner} onChange={(e) => setAction(k, { ...a, owner: e.target.value })} placeholder="Owner" aria-label="Who" disabled={!canWrite} maxLength={80} />
                  <input className="field" value={a.due} onChange={(e) => setAction(k, { ...a, due: e.target.value })} placeholder="Due" aria-label="By when" disabled={!canWrite} maxLength={20} />
                  {canWrite && <button type="button" className="btn btn-ghost btn-sm" aria-label="Remove" onClick={() => setF({ ...f, actions: f.actions.filter((_, j) => j !== k) })}><Icon d={I.x} /></button>}
                </li>
              ))}
            </ul>
            {canWrite && <button type="button" className="btn btn-line btn-sm mt-3" onClick={() => setF({ ...f, actions: [...f.actions, { text: "", owner: "", due: "", done: false }] })} disabled={f.actions.length >= 30}><Icon d={I.plus} />Add an action</button>}
          </Block>
          {canWrite && (
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-line" disabled={save.busy}>{save.busy ? "Saving…" : "Save draft"}</button>
              <button type="button" className="btn" onClick={() => publish.run()} disabled={publish.busy || !f.summary.trim()}>{publish.busy ? "Publishing…" : p?.published_at ? "Publish again" : "Publish"}</button>
            </div>
          )}
          <Problem error={save.error ?? publish.error} />
        </form>
        <Block title="Timeline" aside="From the sealed history">
          <ol className="divide-y divide-line pt-2 text-[13.5px]">
            {timeline.map((e) => (
              <li key={e.seq} className="grid grid-cols-[88px_minmax(0,1fr)] gap-3 py-2.5">
                <Mono className="text-muted">{when(e.at).replace(/^Today /, "")}</Mono>
                <span className="text-ink-2 break-words">{sealWords(e)}</span>
              </li>
            ))}
          </ol>
        </Block>
      </div>
    </App>
  );
}

/* ---------- SLA & Uptime Reports ---------- */

const iso = (d) => d.toISOString().slice(0, 10);
function span(k) {
  const now = new Date();
  if (k === "month") return [`${iso(now).slice(0, 8)}01`, iso(now)];
  if (k === "last") {
    const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
    return [iso(first), iso(end)];
  }
  return [iso(new Date(now.getTime() - 89 * 86_400_000)), iso(now)];
}

export function ReportsPage() {
  const { org, can } = useOrg();
  const [k, setK] = useState("month");
  const [from, to] = span(k);
  const r = useLoad(`/v1/orgs/${org.slug}/reports?from=${from}&to=${to}`);
  const [target, setTarget] = useState(null);
  const saveTarget = useAction(async () => {
    await api.patch(`/v1/orgs/${org.slug}/settings`, { sla_target: Number(target) });
    toast("Target saved.");
    setTarget(null);
    r.reload();
  });
  const d = r.data;
  const exportCsv = () =>
    download(
      `beacon-report-${from}-to-${to}.csv`,
      csv([
        ["component", "uptime_percent", "target_percent", "met", "down_minutes", "incidents", "checks"],
        ...d.components.map((c) => [c.name, c.uptime, d.sla_target, c.met, c.down_minutes, c.incidents, c.checks]),
      ]),
    );
  const exportCert = () =>
    download(
      `beacon-sla-certificate-${org.slug}-${to}.json`,
      JSON.stringify(
        {
          certificate: "Beacon Cryptographically Anchored SLA Compliance Report",
          organisation: { name: org.name, slug: org.slug },
          period: { from, to },
          sla_target_percent: d.sla_target,
          sre_error_budget: d.sre_burn ?? null,
          components: d.components,
          incident_response_medians: d.answering,
          cryptographic_seal: d.seal_head ?? null,
          verify_url: `${location.origin}/s/${org.slug}/history`,
          generated_at: new Date().toISOString(),
        },
        null,
        2,
      ),
    );

  return (
    <App
      active="/reports"
      hub="status"
      title="SLA & Uptime Reports"
      lead="Measured availability against your promised SLA target, Google SRE error-budget burn rate, and cryptographically anchored compliance reports."
      actions={
        d && (
          <>
            <button type="button" className="btn btn-line" onClick={exportCert}><Icon d={I.shield} />Signed SLA Certificate</button>
            <button type="button" className="btn btn-line" onClick={exportCsv}><Icon d={I.down} />Export CSV</button>
            <button type="button" className="btn btn-line" onClick={() => print()}>Print / Save PDF</button>
          </>
        )
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs items={[["month", "This month"], ["last", "Last month"], ["90", "Last 90 days"]]} value={k} onChange={setK} />
        <Mono className="text-muted">{from} → {to}</Mono>
      </div>

      {!d ? (
        r.error ? <Problem error={r.error} className="mt-6" /> : <Loading rows={3} className="mt-6" />
      ) : (
        <>
          <Stats
            className="mt-6"
            items={[
              ["Incidents", d.answering.incidents],
              ["Acknowledged in", d.answering.ack_seconds == null ? "—" : `${dur(d.answering.ack_seconds * 1000)} median`],
              ["Resolved in", d.answering.resolve_seconds == null ? "—" : `${dur(d.answering.resolve_seconds * 1000)} median`],
              ["SLA target", `${d.sla_target}%`],
              ["Components meeting SLA", `${d.components.filter((c) => c.met).length} / ${d.components.filter((c) => c.met != null).length}`],
            ]}
          />

          {d.sre_burn && (
            <Block
              title="Google SRE Error-Budget Burn Rate (30-day rolling)"
              aside={<Mark s={d.sre_burn.state === "critical" ? "down" : d.sre_burn.state === "warning" ? "slow" : "up"} word={d.sre_burn.state === "critical" ? "Fast burn" : d.sre_burn.state === "warning" ? "Elevated burn" : "Budget healthy"} />}
              className="mt-6"
            >
              <p className="pt-3 text-[14px] text-ink-2">{d.sre_burn.headline}</p>
              <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-raise">
                <div
                  className={`h-full rounded-full ${d.sre_burn.state === "critical" ? "bg-down" : d.sre_burn.state === "warning" ? "bg-warn-mark" : "bg-up"}`}
                  style={{ width: `${Math.max(2, d.sre_burn.remaining_percent)}%` }}
                />
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-4 border-t border-line pt-4 sm:grid-cols-4 text-[13px]">
                <div>
                  <dt className="label">Budget remaining</dt>
                  <dd className="mono mt-1 text-[16px] font-[650] text-ink">{d.sre_burn.remaining_percent}%</dd>
                </div>
                <div>
                  <dt className="label">30d allowance</dt>
                  <dd className="mono mt-1 text-[16px] font-[650] text-ink">{d.sre_burn.budget_minutes_30d} min</dd>
                </div>
                <div>
                  <dt className="label">1h / 6h burn</dt>
                  <dd className="mono mt-1 text-[16px] font-[650] text-ink">{d.sre_burn.burn_1h}× / {d.sre_burn.burn_6h}×</dd>
                </div>
                <div>
                  <dt className="label">24h burn</dt>
                  <dd className="mono mt-1 text-[16px] font-[650] text-ink">{d.sre_burn.burn_24h}×</dd>
                </div>
              </dl>
              {d.seal_head && (
                <p className="mt-3 text-[12px] text-muted">
                  Anchored to SHA-256 audit entry <Mono>#{d.seal_head.seq}</Mono> (<Mono>{String(d.seal_head.hash).slice(0, 16)}…</Mono>).
                </p>
              )}
            </Block>
          )}

          <Block title="Promised against delivered" aside={`target ${d.sla_target}% uptime`} className="mt-6">
            {d.components.length ? (
              <div className="mt-3 overflow-hidden rounded-[9px] border border-line scroll-x">
                <table className="data-table stack min-w-[640px]">
                  <thead>
                    <tr>
                      <th>Component</th>
                      <th className="num-col">Uptime</th>
                      <th>Range (95–100%)</th>
                      <th className="num-col">Down for</th>
                      <th className="num-col">Incidents</th>
                      <th className="num-col">SLA</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.components.map((c) => (
                      <tr key={c.name}>
                        <td data-label="Component" className="font-[580] text-ink">{c.name}</td>
                        <td data-label="Uptime" className={`num-col mono ${c.met === false ? "text-down" : "text-ink"}`}>{c.uptime == null ? "—" : `${c.uptime.toFixed(3)}%`}</td>
                        <td data-wide="true" className="w-[30%]">
                          <span className="relative block h-2 rounded-full bg-raise">
                            <span className={`absolute inset-y-0 left-0 rounded-full ${c.met === false ? "bg-down" : "bg-up"}`} style={{ width: `${c.uptime == null ? 0 : Math.max(3, Math.min(100, (c.uptime - 95) * 20))}%` }} />
                            <span className="absolute -inset-y-1 w-0.5 bg-ink" style={{ left: `${Math.max(0, Math.min(100, (d.sla_target - 95) * 20))}%` }} title={`${d.sla_target}% target`} />
                          </span>
                        </td>
                        <td data-label="Down for" className="num-col mono text-ink-2">{c.down_minutes ? dur(c.down_minutes * 60_000) : "0"}</td>
                        <td data-label="Incidents" className="num-col mono">{c.incidents}</td>
                        <td data-label="SLA" className="num-col">{c.met == null ? <span className="text-muted">no checks</span> : <Mark s={c.met ? "up" : "down"} word={c.met ? "Kept" : "Missed"} />}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="pt-3 text-[13.5px] text-muted">No checks recorded in this period.</p>}
            <p className="mt-3 text-[12.5px] text-muted">Vertical marker indicates your {d.sla_target}% SLA target across a 95%–100% scale.</p>
          </Block>

          {can("admin") && (
            <form className="mt-6 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); saveTarget.run(); }}>
              <Field label="Uptime you promise customers (%)" className="w-[240px]">
                <input className="field field-mono" type="number" step="0.01" min={90} max={100} value={target ?? d.sla_target} onChange={(e) => setTarget(e.target.value)} />
              </Field>
              <button className="btn btn-line" disabled={saveTarget.busy || target == null}>Save target</button>
              <Problem error={saveTarget.error} />
            </form>
          )}
        </>
      )}
    </App>
  );
}
