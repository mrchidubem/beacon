// Workspace Settings Hub: Team & Access, API Keys, Sealed Audit Log, Live Plan & Usage Quotas (/settings/billing),
// Live Alert & Notification Studio (/settings/emails), and Personal Account Settings.
import { useEffect, useState } from "react";
import { ago, num, when } from "./format";
import { api, csv, download, navigate, useAction, useLoad } from "./lib";
import { sealWords, shortHash, verify } from "./seal";
import { ChannelForm, ChannelList } from "./s-oncall";
import {
  App, ask, Block, copy, Empty, Field, forgetMe, I, Icon, Label, Loading,
  Mark, Mono, Problem, Stats, Tabs, ThemeSwitch, toast, useOrg,
} from "./ui";

const ROLES = [
  ["owner", "Owner", "Full workspace control, billing, and ownership"],
  ["admin", "Admin", "Monitors, team invites, alert channels, API keys, and status page"],
  ["responder", "Responder", "Acknowledge incidents, cover shifts, and publish status updates"],
  ["viewer", "Viewer", "Read-only access to monitors, incidents, replay, and audit seal"],
];

/* ---------- Team & Access ---------- */

export function Team() {
  const { org, me, can } = useOrg();
  const list = useLoad(`/v1/orgs/${org.slug}/members`);
  const [f, setF] = useState({ email: "", role: "responder" });
  const [done, setDone] = useState(null);
  const invites = useLoad(can("admin") ? `/v1/orgs/${org.slug}/invitations` : null);
  const invite = useAction(async (email, role) => {
    const r = await api.post(`/v1/orgs/${org.slug}/members`, { email, role });
    const as = role === "admin" ? "an admin" : `a ${role}`;
    setDone(
      r.invited
        ? r.emailed ? `Invitation emailed to ${email}, as ${as}. Valid for 7 days.` : `${email} is invited, though email delivery isn't enabled on this server.`
        : r.added ? `${email} added as ${as} and notified.` : `${email} updated to ${role}.`,
    );
    list.reload();
    invites.reload();
    return true;
  });
  const withdraw = useAction(async (i) => {
    await api.del(`/v1/orgs/${org.slug}/invitations/${i.id}`);
    invites.reload();
  });

  return (
    <App active="/settings/team" hub="settings" title="Team & Access" lead="Manage workspace members, roles, and pending invitations.">
      {list.data ? (
        <div className="sheet overflow-hidden scroll-x">
          <table className="data-table stack min-w-[600px]">
            <thead>
              <tr>
                <th>Member</th>
                <th>Email</th>
                <th>Role</th>
              </tr>
            </thead>
            <tbody>
              {list.data.members.map((p) => (
                <tr key={p.id}>
                  <td data-label="Member" className="font-[580] text-ink">{p.name}{p.id === me.id && <span className="font-normal text-muted"> · you</span>}</td>
                  <td data-label="Email" className="text-ink-2 break-all">{p.email}</td>
                  <td data-label="Role">
                    {can("admin") && p.role !== "owner" && p.id !== me.id ? (
                      <select className="field min-h-[30px]! w-auto py-1!" value={p.role} aria-label={`Role of ${p.name}`} onChange={(e) => invite.run(p.email, e.target.value)}>
                        {ROLES.slice(1).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                      </select>
                    ) : (
                      <span className="pill-badge capitalize text-ink-2">{p.role}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : list.error ? <Problem error={list.error} /> : <Loading rows={3} />}
      {done && <p className="mt-3 text-[13.5px] text-up rise" role="status">{done}</p>}
      <Problem error={invite.error} className="mt-3" />

      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
        {can("admin") && (
          <Block title="Invite teammate">
            <form className="grid gap-4 pt-4 sm:grid-cols-[minmax(0,1fr)_150px_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); invite.run(f.email.trim().toLowerCase(), f.role).then((ok) => ok && setF({ ...f, email: "" })); }}>
              <Field label="Their email"><input className="field" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required placeholder="sre@company.com" /></Field>
              <Field label="Role"><select className="field" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>{ROLES.slice(1).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Field>
              <button className="btn btn-sm" disabled={invite.busy}>{invite.busy ? "Adding…" : "Add member"}</button>
            </form>
            <p className="mt-3 text-[13px] text-muted">Existing Beacon users join immediately; new teammates receive a single-use 7-day invite link.</p>
            {invites.data?.invitations.length > 0 && (
              <div className="mt-6 border-t border-line pt-4">
                <p className="label">Pending invitations</p>
                <ul className="mt-2 divide-y divide-line text-[13.5px]">
                  {invites.data.invitations.map((i) => (
                    <li key={i.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5">
                      <span className="min-w-0">
                        <span className="font-[580] break-all">{i.email}</span> <span className="text-muted capitalize">· {i.role}</span>
                        <span className="block text-[12px] text-muted">invited by {i.invited_by ?? "admin"} · expires {when(i.expires_at)}</span>
                      </span>
                      <span className="flex gap-3 text-[13px]">
                        <button type="button" className="text-brand underline" onClick={() => invite.run(i.email, i.role)}>Resend</button>
                        <button type="button" className="text-muted underline hover:text-down" onClick={() => withdraw.run(i)}>Withdraw</button>
                      </span>
                    </li>
                  ))}
                </ul>
                <Problem error={withdraw.error} className="mt-2" />
              </div>
            )}
          </Block>
        )}
        <Block title="Role permissions">
          <dl className="divide-y divide-line text-[13.5px]">
            {ROLES.map(([, r, d]) => (
              <div key={r} className="grid grid-cols-[100px_minmax(0,1fr)] gap-3 py-2.5">
                <dt className="font-[610] text-ink">{r}</dt>
                <dd className="text-ink-2">{d}</dd>
              </div>
            ))}
          </dl>
        </Block>
      </div>
    </App>
  );
}

/* ---------- API Keys & CI Integration ---------- */

const SCOPES = [
  ["changes", "Record changes", "For CI/CD deploy pipelines"],
  ["monitors:read", "Read & export monitors", "For internal dashboards & backups"],
  ["monitors:write", "Sync monitors-as-code", "For OpenAPI & GitOps monitor sync"],
];

export function Developers() {
  const { org, can } = useOrg();
  const keys = useLoad(can("admin") ? `/v1/orgs/${org.slug}/api-keys` : null);
  const [f, setF] = useState({ name: "", scopes: ["changes"] });
  const [shown, setShown] = useState(null);
  const [t, setT] = useState("read");
  const create = useAction(async () => {
    const out = await api.post(`/v1/orgs/${org.slug}/api-keys`, { name: f.name.trim(), scopes: f.scopes });
    setShown({ name: f.name.trim(), key: out.key });
    setF({ name: "", scopes: ["changes"] });
    keys.reload();
  });
  const revoke = useAction(async (k) => {
    if (!(await ask({ title: `Revoke “${k.name}”?`, body: "Anything using this key stops working at once. This can't be undone.", yes: "Revoke key", danger: true }))) return;
    await api.del(`/v1/orgs/${org.slug}/api-keys/${k.id}`);
    toast(`“${k.name}” revoked.`);
    keys.reload();
  });
  const origin = location.origin;

  return (
    <App active="/settings/developers" hub="settings" title="API Keys & CI" lead="Scoped bearer tokens for CI/CD pipelines and automation. Keys are SHA-256 hashed at rest.">
      {can("admin") ? (
        <Block title="API keys">
          {keys.data ? (
            keys.data.keys.length ? (
              <ul className="divide-y divide-line pt-1">
                {keys.data.keys.map((k) => (
                  <li key={k.id} className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[minmax(0,1fr)_150px_minmax(0,1.2fr)_130px_80px] sm:items-center">
                    <span className="font-[600] text-[14px] break-words">{k.name}</span>
                    <Mono className="text-ink-2">{k.prefix}…</Mono>
                    <span className="text-[13px] text-ink-2">{k.scopes.join(", ")}</span>
                    <span className="text-[12.5px] text-muted">{k.last_used_at ? `used ${ago(k.last_used_at)}` : "never used"}</span>
                    <button type="button" className="btn btn-ghost btn-sm justify-self-start sm:justify-self-end" onClick={() => revoke.run(k)} disabled={revoke.busy}>Revoke</button>
                  </li>
                ))}
              </ul>
            ) : <p className="pt-4 text-[14px] text-muted">No keys yet.</p>
          ) : keys.error ? <Problem error={keys.error} className="pt-3" /> : <Loading rows={2} className="pt-3" />}
          <Problem error={revoke.error} className="mt-2" />

          {shown && (
            <div className="mt-4 rounded-[10px] border border-brand/35 bg-[var(--brand-tint)] p-4 rise" role="status">
              <p className="text-[14px] font-[630]">Your new key: “{shown.name}”</p>
              <p className="text-[12.5px] text-muted">Shown once. Beacon stores only its SHA-256 hash — copy it now.</p>
              <pre tabIndex={0} className="mono mt-2 overflow-x-auto rounded-[7px] border border-line bg-sheet p-2.5 text-[12.5px]">{shown.key}</pre>
              <button type="button" className="btn btn-line btn-sm mt-2" onClick={() => copy(shown.key)}><Icon d={I.copy} />Copy key</button>
            </div>
          )}

          <form className="mt-6 grid gap-4 border-t border-line pt-5" onSubmit={(e) => { e.preventDefault(); create.run(); }}>
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
              <Field label="Name" hint="Where this token will run"><input className="field" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required maxLength={60} placeholder="github-actions-prod" /></Field>
              <fieldset className="grid gap-1.5">
                <legend className="text-[13px] font-[580] text-ink-2 mb-1">Scopes</legend>
                {SCOPES.map(([v, t2, note]) => (
                  <label key={v} className="flex items-center gap-2 text-[13.5px]">
                    <input type="checkbox" checked={f.scopes.includes(v)} onChange={() => setF({ ...f, scopes: f.scopes.includes(v) ? f.scopes.filter((x) => x !== v) : [...f.scopes, v] })} />
                    <span>{t2}</span>
                    <span className="text-[12px] text-muted">· {note}</span>
                  </label>
                ))}
              </fieldset>
            </div>
            <div><button className="btn" disabled={create.busy || !f.scopes.length}><Icon d={I.plus} />{create.busy ? "Creating…" : "New API key"}</button></div>
            <Problem error={create.error} />
          </form>
        </Block>
      ) : (
        <div className="sheet p-5 text-[14px] text-ink-2">API keys are visible to workspace admins and owners only. Reference examples below show how keys authenticate.</div>
      )}

      <Tabs items={[["read", "Read & export"], ["sync", "GitOps & OpenAPI sync"], ["changes", "Record a deploy"], ["events", "Verify webhook signatures"]]} value={t} onChange={setT} className="mt-8" />
      <pre tabIndex={0} className="mono mt-3 sheet p-4 overflow-x-auto text-[12.5px] leading-[1.7] text-ink-2">{{
        read: `curl ${origin}/v1/orgs/${org.slug}/monitors/export \\
  -H "authorization: Bearer $BEACON_KEY" > beacon-monitors.json`,
        sync: `# Sync a declarative monitor pack or OpenAPI 3.x spec idempotently from CI:
curl -X POST ${origin}/v1/orgs/${org.slug}/monitors/sync \\
  -H "authorization: Bearer $BEACON_KEY" \\
  -H "content-type: application/json" \\
  -d @beacon-monitors.json`,
        changes: `curl -X POST ${origin}/v1/orgs/${org.slug}/changes \\
  -H "authorization: Bearer $BEACON_KEY" \\
  -H "content-type: application/json" \\
  -d '{"kind":"deploy","ref":"a1b2c3f","description":"checkout v2.4","actor":"ci"}'`,
        events: `incident.opened     incident.resolved

Each event is POSTed as JSON with HMAC-SHA256 signature headers:
beacon-signature: t=<unix_seconds>,v1=hmac_sha256(secret, t + "." + body)
beacon-delivery:  dlv_<id>   (idempotency key across retries)`,
      }[t]}</pre>
    </App>
  );
}

/* ---------- Sealed SHA-256 Audit Log ---------- */

export function Audit() {
  const { org } = useOrg();
  const seal = useLoad(`/v1/orgs/${org.slug}/seal`, { every: 60_000 });
  const [state, setState] = useState(null);
  const entries = seal.data?.entries ?? [];
  const run = async () => {
    setState({ n: 0 });
    const out = await verify(entries, (k) => setState({ n: k }));
    setState({ n: out.checked, done: out });
  };

  return (
    <App
      active="/settings/audit"
      hub="settings"
      title="Sealed Audit Chain"
      lead={`Tamper-evident SHA-256 ledger for ${org.name} across incidents, escalations, and customer updates.`}
      actions={
        entries.length > 0 && (
          <>
            <button type="button" className="btn btn-line btn-sm" onClick={() => download("sealed-history.csv", csv([["seq", "at", "kind", "body", "hash"], ...entries.map((e) => [e.seq, e.at, e.kind, JSON.stringify(e.body), e.hash])]))}>
              <Icon d={I.down} />Export CSV
            </button>
            <button type="button" className="btn btn-sm" onClick={run} disabled={state && !state.done}>
              {state && !state.done ? `Checking ${state.n}…` : "Verify in browser"}
            </button>
          </>
        )
      }
    >
      {state?.done && (
        <div className="mb-5 sheet p-4 text-[14px] rise" role="status">
          {state.done.ok ? (
            <><Mark s="up" word={`All ${entries.length} entries match.`} /> <span className="ml-2 text-ink-2">Every SHA-256 link verified from entry #1 to #{entries.length}.</span></>
          ) : (
            <span className="font-[630] text-down">Entry {state.done.brokenAt} failed verification: the chain was modified after writing.</span>
          )}
        </div>
      )}

      {seal.data ? (
        <div className="sheet overflow-hidden scroll-x">
          <table className="data-table stack min-w-[680px]">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Entry</th>
                <th>Sealed event</th>
                <th className="num-col">SHA-256 hash</th>
              </tr>
            </thead>
            <tbody>
              {[...entries].reverse().map((e) => (
                <tr key={e.seq}>
                  <td data-label="Timestamp" className="whitespace-nowrap"><Mono className="text-muted">{when(e.at)}</Mono></td>
                  <td data-label="Entry" className="whitespace-nowrap"><Mono className="font-[600] text-brand">#{e.seq}</Mono></td>
                  <td data-label="Sealed event" data-wide="true" className="text-ink break-words">{sealWords(e)}</td>
                  <td data-label="SHA-256 hash" className="num-col whitespace-nowrap"><Mono className="text-muted">{shortHash(e.hash)}</Mono></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : seal.error ? <Problem error={seal.error} /> : <Loading rows={4} />}
    </App>
  );
}

/* ---------- Live Workspace Plan & Resource Quotas (/settings/billing) ---------- */

function Meter({ label, used, limit, hint }) {
  const ratio = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  return (
    <div className="sheet p-4">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[13.5px] font-[610] text-ink">{label}</span>
        <Mono className="text-[13px] text-ink-2">{num(used)} / {num(limit)}</Mono>
      </div>
      <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-raise">
        <div className={`h-full rounded-full transition-[width] ${ratio >= 90 ? "bg-warn-mark" : "bg-brand"}`} style={{ width: `${Math.max(ratio, used > 0 ? 4 : 0)}%` }} />
      </div>
      {hint && <p className="mt-2 text-[12px] text-muted">{hint}</p>}
    </div>
  );
}

export function Billing() {
  const { org } = useOrg();
  const usage = useLoad(`/v1/orgs/${org.slug}/usage`, { every: 60_000 });
  const d = usage.data;

  return (
    <App
      active="/settings/billing"
      hub="settings"
      title="Plan & Usage Quotas"
      lead={`Live resource consumption and capacity limits for ${org.name}. During early access, Workspace Edition runs at $0 with no credit card required.`}
      actions={<a href="/pricing" className="btn btn-line">Compare plans</a>}
    >
      {!d ? (
        usage.error ? <Problem error={usage.error} /> : <Loading rows={4} />
      ) : (
        <>
          <Stats
            items={[
              ["Current tier", d.plan.name],
              ["Checks (24h)", num(d.checks.last_24h)],
              ["Checks (30d)", num(d.checks.last_30d)],
              ["Active regions", d.checks.regions_active || "—"],
              ["Sealed entries", num(d.seal.entries)],
            ]}
          />

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Meter label="Monitors" used={d.monitors.total} limit={d.plan.limits.monitors} hint={`${d.monitors.active} active · ${d.monitors.paused} paused`} />
            <Meter label="Team seats" used={d.team.members} limit={d.plan.limits.members} hint={d.team.pending_invites ? `${d.team.pending_invites} pending invite(s)` : "Unlimited viewers"} />
            <Meter label="Status subscribers" used={d.subscribers.confirmed} limit={d.plan.limits.subscribers} hint={d.subscribers.pending ? `${d.subscribers.pending} awaiting confirmation` : "Confirmed email followers"} />
            <Meter label="Daily subscriber mail" used={d.subscribers.sent_24h} limit={d.subscribers.daily_cap} hint={d.subscribers.email_ready ? "Resend transactional rail active" : "Email sender not configured"} />
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Block title="Monitors by protocol" aside={`${d.monitors.total} configured`}>
              <dl className="divide-y divide-line pt-2 text-[13.5px]">
                {[
                  ["HTTP & Keyword endpoints", d.monitors.by_kind.http],
                  ["Multi-step API journeys", d.monitors.by_kind.api],
                  ["Layer-4 TCP & TLS sockets", d.monitors.by_kind.tcp ?? 0],
                  ["DNS-over-HTTPS record checks", d.monitors.by_kind.dns],
                  ["Scheduled job heartbeats", d.monitors.by_kind.heartbeat],
                  ["Inbound alert webhooks", d.monitors.by_kind.inbound ?? 0],
                  ["TLS certificate transparency watch", d.monitors.by_kind.tls],
                  ["RDAP domain registration watch", d.monitors.by_kind.domain],
                ].map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between py-2.5">
                    <dt className="text-ink-2">{k}</dt>
                    <dd className="mono font-[620] text-ink">{num(v)}</dd>
                  </div>
                ))}
              </dl>
            </Block>

            <Block title="Included in your workspace" aside="Early access · $0 / mo">
              <dl className="divide-y divide-line pt-2 text-[13.5px]">
                {[
                  ["Minimum check interval", `${d.plan.limits.interval_min_seconds} seconds`],
                  ["Alert deliveries (last 30d)", `${num(d.channels.deliveries_30d)} across ${d.channels.total} channel(s)`],
                  ["Raw check retention", `${d.plan.limits.retention_days} days (then rolled into daily SLA aggregates)`],
                  ["Public status history", `${d.plan.limits.history_days} days + permanent SHA-256 seal`],
                  ["Supported currencies (at GA)", "NGN (₦) & USD ($) via card or bank transfer"],
                ].map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between gap-4 py-2.5">
                    <dt className="text-muted">{k}</dt>
                    <dd className="font-[560] text-ink text-right">{v}</dd>
                  </div>
                ))}
              </dl>
            </Block>
          </div>
        </>
      )}
    </App>
  );
}

/* ---------- Live Alert & Notification Payload Studio (/settings/emails) ---------- */

const EVENTS = [
  ["incident.opened", "Incident opened"],
  ["escalation.2", "Escalation step 2"],
  ["incident.resolved", "Incident resolved"],
  ["status.update", "Subscriber update"],
  ["maintenance.planned", "Planned maintenance"],
];

export function Emails() {
  const { org } = useOrg();
  const mons = useLoad(`/v1/orgs/${org.slug}/monitors`);
  const [event, setEvent] = useState("incident.opened");
  const [monitorId, setMonitorId] = useState("");
  const [channelTab, setChannelTab] = useState("email");
  const [preview, setPreview] = useState(null);

  const loadPreview = useAction(async (ev, mid) => {
    const out = await api.post(`/v1/orgs/${org.slug}/alert-preview`, {
      event: ev,
      ...(mid ? { monitor_id: mid } : {}),
    });
    setPreview(out);
  });

  useEffect(() => {
    loadPreview.run(event, monitorId);
  }, [org.slug, event, monitorId]);

  const monitorList = mons.data?.monitors ?? [];

  return (
    <App
      active="/settings/emails"
      hub="oncall"
      title="Alert & Payload Studio"
      lead="Inspect the exact Email, Slack, Discord, Telegram, HMAC-signed Webhook JSON, and Status Subscriber messages Beacon generates for your monitors."
    >
      <div className="sheet p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0 max-w-full">
            <Label className="mb-2">Scenario</Label>
            <Tabs items={EVENTS} value={event} onChange={setEvent} />
          </div>
          {monitorList.length > 0 && (
            <Field label="Preview with monitor" className="min-w-[220px]">
              <select className="field min-h-[36px]! py-1!" value={monitorId} onChange={(e) => setMonitorId(e.target.value)}>
                <option value="">First workspace monitor</option>
                {monitorList.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </Field>
          )}
        </div>
      </div>

      <div className="mt-6 min-w-0 max-w-full">
        <Tabs
          items={[
            ["email", "Responder Email"],
            ["slack", "Slack / Discord / Telegram"],
            ["webhook", "Signed Webhook JSON"],
            ["subscriber", "Status Page Subscriber Email"],
          ]}
          value={channelTab}
          onChange={setChannelTab}
        />
      </div>

      {!preview ? (
        loadPreview.error ? <Problem error={loadPreview.error} className="mt-4" /> : <Loading rows={3} className="mt-4" />
      ) : (
        <div className="mt-4">
          {channelTab === "email" && (
            <Block title="Responder alert email" aside={<button type="button" className="btn btn-line btn-sm" onClick={() => copy(`${preview.email.subject}\n\n${preview.email.text}`)}><Icon d={I.copy} />Copy</button>}>
              <div className="mt-4 rounded-[10px] border border-line bg-grid p-4">
                <p className="text-[12.5px] text-muted">To: <Mono className="text-ink-2">{preview.email.to}</Mono></p>
                <p className="mt-1 text-[14.5px] font-[640] text-ink">Subject: {preview.email.subject}</p>
                <pre className="mono mt-3 border-t border-line pt-3 whitespace-pre-wrap break-words text-[13px] leading-[1.65] text-ink-2">{preview.email.text}</pre>
              </div>
            </Block>
          )}

          {channelTab === "slack" && (
            <Block title="Chat payload (Slack, Discord & Telegram)" aside={<button type="button" className="btn btn-line btn-sm" onClick={() => copy(preview.slack.text)}><Icon d={I.copy} />Copy</button>}>
              <pre className="mono mt-4 rounded-[10px] border border-line bg-grid p-4 whitespace-pre-wrap break-words text-[13px] leading-[1.65] text-ink">{preview.slack.text}</pre>
              <p className="mt-2.5 text-[12.5px] text-muted">Includes a single-click signed Acknowledge URL that halts escalation without requiring login.</p>
            </Block>
          )}

          {channelTab === "webhook" && (
            <Block title="HMAC-SHA256 Signed Webhook POST" aside={<button type="button" className="btn btn-line btn-sm" onClick={() => copy(preview.webhook.body)}><Icon d={I.copy} />Copy JSON</button>}>
              <div className="mt-4 grid gap-3">
                <div className="rounded-[10px] border border-line bg-grid p-3.5 mono text-[12px] text-ink-2 break-all">
                  {Object.entries(preview.webhook.headers).map(([k, v]) => (
                    <div key={k}><span className="text-brand">{k}:</span> {v}</div>
                  ))}
                </div>
                <pre tabIndex={0} className="mono overflow-x-auto rounded-[10px] border border-line bg-grid p-4 text-[12.5px] leading-[1.6] text-ink">{preview.webhook.body}</pre>
              </div>
            </Block>
          )}

          {channelTab === "subscriber" && (
            <Block title="Public status page subscriber email" aside="Zero internal error strings or staff names exposed">
              <div className="mt-4 rounded-[10px] border border-line bg-grid p-4">
                <p className="text-[14.5px] font-[640] text-ink">Subject: {preview.subscriber_email.subject}</p>
                <pre className="mono mt-3 border-t border-line pt-3 whitespace-pre-wrap break-words text-[13px] leading-[1.65] text-ink-2">{preview.subscriber_email.body}</pre>
              </div>
            </Block>
          )}
        </div>
      )}
    </App>
  );
}

/* ---------- Personal Account Settings ---------- */

export function Account() {
  const { me, org } = useOrg();
  const contacts = useLoad(`/v1/orgs/${org.slug}/channels`);
  const out = useAction(async () => {
    await api.post("/v1/signout");
    forgetMe();
    navigate("/signin");
  });

  return (
    <App
      active="/settings/account"
      hub="settings"
      title="Your account"
      lead={`Signed in as ${me.email}.`}
      actions={<button type="button" className="btn btn-line" onClick={() => out.run()} disabled={out.busy}>{out.busy ? "Signing out…" : "Sign out"}</button>}
    >
      <Problem error={out.error} className="mb-4" />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
        <Block title="Profile">
          <dl className="divide-y divide-line text-[14px]">
            {[["Name", me.name], ["Email", me.email], ["Session mode", me.demo ? "Read-only live demo" : "Authenticated member"]].map(([k, v]) => (
              <div key={k} className="grid grid-cols-[125px_minmax(0,1fr)] gap-3 py-2.5">
                <dt className="text-muted">{k}</dt>
                <dd className="break-all font-[550]">{v}</dd>
              </div>
            ))}
          </dl>
        </Block>

        <Block title="Your organisations">
          <ul className="divide-y divide-line text-[14px]">
            {me.orgs.map((o) => (
              <li key={o.slug} className="flex justify-between gap-3 py-2.5">
                <a href={`/o/${o.slug}`} className="font-[590] text-brand underline underline-offset-2">{o.name}</a>
                <span className="pill-badge capitalize text-ink-2">{o.role}</span>
              </li>
            ))}
          </ul>
        </Block>
      </div>

      {!me.demo && (
        <Block title={`How ${org.name} reaches you`} aside="Used when an escalation policy names you or your on-call rota" className="mt-6">
          <div className="grid gap-8 pt-3 lg:grid-cols-2">
            {contacts.data ? (
              <ChannelList
                slug={org.slug}
                items={contacts.data.channels.filter((c) => c.user_id === me.id)}
                canChange={() => true}
                onChanged={contacts.reload}
                empty="No personal contact added yet. Add Telegram, Slack, Discord, Email, or a webhook so on-call escalation can reach your phone."
              />
            ) : <Loading rows={2} />}
            <ChannelForm slug={org.slug} personal onAdded={contacts.reload} />
          </div>
        </Block>
      )}

      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
        <Block title="Your password">
          {me.demo ? (
            <p className="pt-4 text-[14px] text-muted">Password changes are disabled on the shared Kola Foods demo session. <a href="/signup" className="font-[600] text-brand underline">Create your own account</a> to manage credentials.</p>
          ) : (
            <ChangePassword />
          )}
        </Block>
        <Block title="Appearance">
          <p className="pt-4 text-[14px] text-ink-2">Choose Warm Light, Obsidian Dark, or follow your operating system preference.</p>
          <div className="mt-4"><ThemeSwitch full /></div>
        </Block>
      </div>
    </App>
  );
}

function ChangePassword() {
  const [f, setF] = useState({ current: "", password: "" });
  const [done, setDone] = useState(false);
  const save = useAction(async () => {
    setDone(false);
    await api.post("/v1/me/password", f);
    setF({ current: "", password: "" });
    setDone(true);
  });
  return (
    <form className="grid gap-4 pt-4" onSubmit={(e) => { e.preventDefault(); save.run(); }}>
      <Field label="Current password"><input className="field" type="password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} required autoComplete="current-password" /></Field>
      <Field label="New password" hint="At least 10 characters" error={save.error?.about?.("password")}><input className="field" type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required minLength={10} autoComplete="new-password" /></Field>
      <div><button className="btn btn-line" disabled={save.busy}>{save.busy ? "Saving…" : "Change password"}</button></div>
      {done && <p className="text-[13.5px] text-up rise" role="status">Changed. Every other place you were signed in has been signed out.</p>}
      {save.error && !save.error.about?.("password") && <Problem error={save.error} />}
    </form>
  );
}
