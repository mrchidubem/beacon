// On-Call Hub: Rotas & Shift Overrides, Multi-Step Escalation Policies, Shared Channel Helpers, and 1-Click Signed Acknowledge Page.
import { useState } from "react";
import { clock, dur, when } from "./format";
import { api, useAction, useLoad } from "./lib";
import {
  App, ask, Block, copy, Empty, Field, I, Icon, Label, Loading,
  Mark, Mono, Problem, toast, useOrg, Wordmark,
} from "./ui";

export const KIND = { email: "Email", webhook: "Signed webhook", slack: "Slack", discord: "Discord", telegram: "Telegram" };
const HELP = {
  email: "Delivered via Resend when configured on this Beacon.",
  webhook: "Beacon POSTs JSON signed with an HMAC-SHA256 secret shown once.",
  slack: "In Slack: Apps → Incoming WebHooks → Add to Slack → pick a channel → copy Webhook URL.",
  discord: "In Discord: Server settings → Integrations → Webhooks → New webhook → Copy webhook URL.",
  telegram: "Create a bot via @BotFather, message it, then read chat.id from api.telegram.org/bot<token>/getUpdates.",
};

export function ChannelForm({ slug, personal = false, onAdded }) {
  const [f, setF] = useState({ kind: personal ? "telegram" : "slack", target: "", token: "" });
  const [secret, setSecret] = useState(null);
  const add = useAction(async () => {
    const body = { kind: f.kind, target: f.target.trim(), personal, ...(f.kind === "telegram" ? { token: f.token.trim() } : {}) };
    const out = await api.post(`/v1/orgs/${slug}/channels`, body);
    setSecret(out.signing_secret ? { target: out.channel.target, value: out.signing_secret } : null);
    setF({ ...f, target: "", token: "" });
    toast(personal ? "Contact added. Send a test to check it reaches you." : "Channel added. Send a test to check it works.");
    onAdded?.();
  });
  const err = (k) => add.error?.about?.(k);
  const label = { email: "Email address", webhook: "Webhook URL", slack: "Slack webhook URL", discord: "Discord webhook URL", telegram: "Chat id" }[f.kind];
  return (
    <div>
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); add.run(); }}>
        <div className="grid gap-3 sm:grid-cols-[150px_minmax(0,1fr)]">
          <Field label="Kind"><select className="field" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label={label} error={err("target")}>
            <input className={`field ${f.kind === "email" ? "" : "field-mono"}`} type={f.kind === "email" ? "email" : "text"} value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} required autoComplete="off" spellCheck={false} placeholder={{ email: "you@company.com", webhook: "https://hooks.company.com/beacon", slack: "https://hooks.slack.com/services/…", discord: "https://discord.com/api/webhooks/…", telegram: "123456789" }[f.kind]} />
          </Field>
        </div>
        {f.kind === "telegram" && <Field label="Bot token" error={err("token")} hint="Stored AES-GCM sealed; never shown again"><input className="field field-mono" value={f.token} onChange={(e) => setF({ ...f, token: e.target.value })} required autoComplete="off" spellCheck={false} placeholder="123456:ABC…" /></Field>}
        <p className="text-[12.5px] text-muted">{HELP[f.kind]}</p>
        <div><button className="btn" disabled={add.busy}><Icon d={I.plus} />{add.busy ? "Adding…" : personal ? "Add my contact" : "Add channel"}</button></div>
        <Problem error={add.error && !err("target") && !err("token") ? add.error : null} />
      </form>
      {secret && (
        <div className="mt-4 rounded-[10px] border border-brand/35 bg-[var(--brand-tint)] p-4 rise" role="status">
          <p className="text-[14px] font-[620]">Signing secret for {secret.target}</p>
          <p className="text-[12.5px] text-muted">Shown once. Verify the beacon-signature header on every incoming webhook.</p>
          <pre tabIndex={0} className="mono mt-2 overflow-x-auto rounded-[7px] border border-line bg-sheet p-2 text-[12.5px]">{secret.value}</pre>
          <button type="button" className="btn btn-line btn-sm mt-2" onClick={() => copy(secret.value)}><Icon d={I.copy} />Copy</button>
        </div>
      )}
    </div>
  );
}

export function ChannelList({ slug, items, canChange, onChanged, empty = "None yet.", showOwner = false }) {
  const [tested, setTested] = useState({});
  const test = useAction(async (c) => {
    setTested((t) => ({ ...t, [c.id]: { busy: true } }));
    const r = await api.post(`/v1/orgs/${slug}/channels/${c.id}/test`);
    setTested((t) => ({ ...t, [c.id]: r }));
  });
  const remove = useAction(async (c) => {
    if (!(await ask({ title: `Remove ${KIND[c.kind]} ${c.target}?`, body: "It won't be alerted again. Its delivery history stays.", yes: "Remove", danger: true }))) return;
    await api.del(`/v1/orgs/${slug}/channels/${c.id}`);
    toast("Removed. Its delivery history stays.");
    onChanged?.();
  });
  if (!items.length) return <p className="pt-3 text-[14px] text-muted">{empty}</p>;
  return (
    <ul className="divide-y divide-line">
      {items.map((c) => {
        const t = tested[c.id];
        return (
          <li key={c.id} className="py-3">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <span className="min-w-0">
                <span className="block text-[14px] font-[590] text-ink break-all">{c.target}</span>
                <span className="block text-[12.5px] text-muted">{KIND[c.kind]}{showOwner && c.user_name ? ` · ${c.user_name}` : ""} · added {when(c.created_at)}</span>
              </span>
              {canChange(c) && (
                <span className="flex shrink-0 gap-2">
                  <button type="button" className="btn btn-line btn-sm" onClick={() => test.run(c)} disabled={t?.busy}>{t?.busy ? "Sending…" : "Send a test"}</button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove.run(c)}>Remove</button>
                </span>
              )}
            </div>
            {t && !t.busy && <p className="mt-1.5 text-[13px] rise" role="status">{t.ok ? <Mark s="up" word="Delivered. Check it arrived." /> : <span className="text-down">Not delivered: {t.error}</span>}</p>}
          </li>
        );
      })}
      <Problem error={test.error ?? remove.error} className="mt-2" />
    </ul>
  );
}

/* ---------- On-Call Schedules ---------- */

const SHIFTS = [[8, "8 hours"], [12, "12 hours"], [24, "1 day"], [168, "1 week"]];
const local = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };
const nineToday = () => { const d = new Date(); d.setHours(9, 0, 0, 0); return d; };

export function OnCall() {
  const { org, me, can } = useOrg();
  const list = useLoad(`/v1/orgs/${org.slug}/schedules`, { every: 60_000 });
  const members = useLoad(`/v1/orgs/${org.slug}/members`);
  const [f, setF] = useState({ name: "", participants: [], shift_hours: 168, starts_at: local(nineToday()) });
  const create = useAction(async () => {
    await api.post(`/v1/orgs/${org.slug}/schedules`, { name: f.name.trim(), participants: f.participants, shift_hours: Number(f.shift_hours), starts_at: new Date(f.starts_at).toISOString() });
    setF({ ...f, name: "", participants: [] });
    toast("Rota made.");
    list.reload();
  });
  const remove = useAction(async (s) => {
    if (!(await ask({ title: `Delete the rota “${s.name}”?`, body: "Escalation steps that use it will skip it.", yes: "Delete rota", danger: true }))) return;
    await api.del(`/v1/orgs/${org.slug}/schedules/${s.id}`);
    list.reload();
  });
  const names = list.data?.names ?? {};
  const people = members.data?.members ?? [];
  const pick = (id) => setF((x) => ({ ...x, participants: x.participants.includes(id) ? x.participants.filter((y) => y !== id) : [...x.participants, id] }));

  return (
    <App active="/oncall" hub="oncall" title="On-Call Rotas" lead="Define responder shift rotations and temporary shift overrides. Escalation policies page whoever is currently on call.">
      {list.data ? (
        <div className="flex flex-wrap gap-8">
          <div className="min-w-0 flex-[999_1_600px] grid gap-6 content-start">
            {list.data.schedules.length ? (
              list.data.schedules.map((s) => (
                <Rota key={s.id} s={s} names={names} people={people} reload={list.reload} onRemove={can("admin") ? () => remove.run(s) : null} />
              ))
            ) : (
              <Empty card icon={I.users} title="No on-call rotas yet">
                {can("admin") ? "Create your first rotation on the right so escalation policies know which responder is on shift." : "Workspace admins can create on-call rotas."}
              </Empty>
            )}
            <Problem error={remove.error} />
          </div>

          <aside className="min-w-0 flex-[1_1_320px] grid gap-6 content-start">
            <Block title="On shift right now">
              {list.data.schedules.length ? (
                <ul className="divide-y divide-line text-[14px]">
                  {list.data.schedules.map((s) => (
                    <li key={s.id} className="flex flex-wrap justify-between gap-x-3 py-2.5">
                      <span><span className="font-[610] text-ink">{names[s.now.user_id] ?? "Unassigned"}</span>{s.now.user_id === me.id && <span className="text-muted"> · you</span>}</span>
                      <span className="text-[12.5px] text-muted">{s.name} · until {when(s.now.until)}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="pt-3 text-[13.5px] text-muted">Nobody is on shift yet.</p>}
            </Block>

            {can("admin") && (
              <Block title="New rota">
                <form className="grid gap-4 pt-4" onSubmit={(e) => { e.preventDefault(); create.run(); }}>
                  <Field label="Name"><input className="field" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required maxLength={80} placeholder="Primary Platform Rota" /></Field>
                  <fieldset>
                    <legend className="text-[13px] font-[580] text-ink-2 mb-1.5">Rotation order</legend>
                    {people.map((p) => (
                      <label key={p.id} className="flex items-center gap-2 py-1 text-[14px]">
                        <input type="checkbox" checked={f.participants.includes(p.id)} onChange={() => pick(p.id)} />
                        <span>{p.name}</span>
                        {f.participants.includes(p.id) && <Mono className="text-brand">#{f.participants.indexOf(p.id) + 1}</Mono>}
                      </label>
                    ))}
                  </fieldset>
                  <Field label="Each shift lasts"><select className="field" value={f.shift_hours} onChange={(e) => setF({ ...f, shift_hours: e.target.value })}>{SHIFTS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Field>
                  <Field label="First handover"><input className="field field-mono" type="datetime-local" value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} required /></Field>
                  <div><button className="btn" disabled={create.busy || !f.participants.length}>{create.busy ? "Making…" : "Make the rota"}</button></div>
                  <Problem error={create.error} />
                </form>
              </Block>
            )}
          </aside>
        </div>
      ) : list.error ? <Problem error={list.error} /> : <Loading rows={3} />}
    </App>
  );
}

function Rota({ s, names, people, reload, onRemove }) {
  const { org, me, can } = useOrg();
  const [o, setO] = useState({ user_id: me.id, starts_at: local(new Date()), ends_at: local(Date.now() + 8 * 3_600_000), reason: "" });
  const cover = useAction(async () => {
    await api.post(`/v1/orgs/${org.slug}/schedules/${s.id}/overrides`, {
      user_id: o.user_id,
      starts_at: new Date(o.starts_at).toISOString(),
      ends_at: new Date(o.ends_at).toISOString(),
      ...(o.reason.trim() ? { reason: o.reason.trim() } : {}),
    });
    reload();
  });
  const drop = useAction(async (x) => {
    await api.del(`/v1/orgs/${org.slug}/overrides/${x.id}`);
    reload();
  });
  const future = s.overrides.filter((x) => new Date(x.ends_at) > Date.now());

  return (
    <section className="sheet p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 border-b border-line pb-3">
        <h2 className="h-sub text-[18px]">{s.name}</h2>
        <span className="flex flex-wrap items-center gap-3 text-[12.5px] text-muted">
          <span>{s.participants.length} {s.participants.length === 1 ? "person" : "people"} · shifts of {dur(s.shift_hours * 3_600_000)} · handover {clock(s.starts_at).slice(0, 5)}</span>
          {s.ics_url && (
            <button type="button" className="btn btn-line btn-sm" onClick={() => copy(s.ics_url)} title="Copy RFC 5545 .ics calendar subscription URL for Google, Apple, or Outlook Calendar">
              <Icon d={I.copy} />Calendar (.ics)
            </button>
          )}
          {onRemove && <button type="button" className="text-down underline" onClick={onRemove}>Delete</button>}
        </span>
      </div>
      <p className="mt-3 text-[14.5px]">
        <span className="font-[640] text-ink">{names[s.now.user_id] ?? "Unassigned"}</span> is on call until {when(s.now.until)}
        {s.now.override ? <span className="text-muted"> (covering)</span> : null}.
      </p>
      <ol className="mt-3 divide-y divide-line text-[13.5px]">
        {s.upcoming.slice(0, 6).map((x, i) => (
          <li key={i} className={`grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-2 ${i === 0 ? "font-[610] text-ink" : "text-ink-2"}`}>
            <span>{names[x.user_id] ?? "Unassigned"}{x.override && <span className="font-normal text-muted"> · override</span>}</span>
            <Mono className="text-muted">{when(x.from)} → {when(x.until)}</Mono>
          </li>
        ))}
      </ol>
      <div className="mt-5 grid gap-6 border-t border-line pt-5 lg:grid-cols-2">
        <div>
          <Label>Active &amp; upcoming overrides</Label>
          {future.length ? (
            <ul className="mt-2 divide-y divide-line text-[13.5px]">
              {future.map((x) => (
                <li key={x.id} className="flex flex-wrap justify-between gap-x-3 py-2">
                  <span><span className="font-[580]">{x.user_name}</span> <span className="text-muted">{when(x.starts_at)} → {when(x.ends_at)}{x.reason ? ` · ${x.reason}` : ""}</span></span>
                  {(can("admin") || x.user_id === me.id) && <button type="button" className="text-[12.5px] text-down underline" onClick={() => drop.run(x)}>Remove</button>}
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-[13.5px] text-muted">None scheduled.</p>}
          <Problem error={drop.error} className="mt-2" />
        </div>
        {can("responder") && (
          <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); cover.run(); }}>
            <Label>Cover a shift</Label>
            <Field label="Who"><select className="field" value={o.user_id} onChange={(e) => setO({ ...o, user_id: e.target.value })} disabled={!can("admin")}>{(can("admin") ? people : people.filter((p) => p.id === me.id)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="From"><input className="field field-mono" type="datetime-local" value={o.starts_at} onChange={(e) => setO({ ...o, starts_at: e.target.value })} required /></Field>
              <Field label="Until" error={cover.error?.about?.("ends_at")}><input className="field field-mono" type="datetime-local" value={o.ends_at} onChange={(e) => setO({ ...o, ends_at: e.target.value })} required /></Field>
            </div>
            <Field label="Reason (optional)"><input className="field" value={o.reason} onChange={(e) => setO({ ...o, reason: e.target.value })} maxLength={200} placeholder="Covering evening deploy" /></Field>
            <div><button className="btn btn-line" disabled={cover.busy}>{cover.busy ? "Saving…" : "Add override"}</button></div>
            <Problem error={cover.error && !cover.error.about?.("ends_at") ? cover.error : null} />
          </form>
        )}
      </div>
    </section>
  );
}

/* ---------- Escalation Policies (/settings/escalation) ---------- */

export function targetWords(t, { schedules = [], names = {}, channels = [] }) {
  if (t.type === "oncall") return `whoever is on call for ${schedules.find((s) => s.id === t.schedule_id)?.name ?? "a deleted rota"}`;
  if (t.type === "user") return names[t.user_id] ?? "someone who left";
  const c = channels.find((x) => x.id === t.channel_id);
  return c ? `${KIND[c.kind]} ${c.target}` : "a removed channel";
}
const afterWords = (m) => (m === 0 ? "At once" : `After ${dur(m * 60_000)}`);

export function Escalation() {
  const { org, can } = useOrg();
  const policies = useLoad(`/v1/orgs/${org.slug}/policies`);
  const schedules = useLoad(`/v1/orgs/${org.slug}/schedules`);
  const channels = useLoad(`/v1/orgs/${org.slug}/channels`);
  const [editing, setEditing] = useState(null);
  const remove = useAction(async (p) => {
    if (!(await ask({ title: `Delete “${p.name}”?`, body: "Monitors that use it will alert only the organisation's channels.", yes: "Delete policy", danger: true }))) return;
    await api.del(`/v1/orgs/${org.slug}/policies/${p.id}`);
    policies.reload();
  });
  const ctx = { schedules: schedules.data?.schedules ?? [], names: schedules.data?.names ?? {}, channels: (channels.data?.channels ?? []).filter((c) => !c.user_id) };

  return (
    <App
      active="/settings/escalation"
      hub="oncall"
      title="Escalation Policies"
      lead="Ordered notification steps that fire until someone acknowledges in Beacon or clicks the signed Acknowledge link in their alert."
      actions={can("admin") && !editing && <button type="button" className="btn" onClick={() => setEditing({})}><Icon d={I.plus} />New policy</button>}
    >
      {editing && <PolicyForm key={editing.id ?? "new"} p={editing} ctx={ctx} onDone={() => { setEditing(null); policies.reload(); }} />}
      {policies.data ? (
        policies.data.policies.length ? (
          <div className="grid gap-6">
            {policies.data.policies.map((p) => (
              <Block
                key={p.id}
                title={p.name}
                aside={
                  <span className="flex gap-3">
                    <span>{p.monitors.length ? `used by ${p.monitors.join(", ")}` : "used by no monitor yet"}</span>
                    {can("admin") && (
                      <>
                        <button type="button" className="text-brand underline" onClick={() => setEditing(p)}>Edit</button>
                        <button type="button" className="text-down underline" onClick={() => remove.run(p)}>Delete</button>
                      </>
                    )}
                  </span>
                }
              >
                <ol className="divide-y divide-line pt-2">
                  {p.steps.map((s, i) => (
                    <li key={i} className="grid grid-cols-[26px_minmax(0,1fr)] gap-x-4 py-3">
                      <Mono className="text-brand font-[650] pt-0.5">{i + 1}</Mono>
                      <div>
                        <p className="text-[13px] font-[620] text-ink">{afterWords(s.after_minutes)}</p>
                        <p className="text-[14px] text-ink-2">{s.targets.map((t) => targetWords(t, ctx)).join("; ")}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </Block>
            ))}
            <Problem error={remove.error} />
          </div>
        ) : !editing && <Empty card icon={I.stairs} title="No escalation policies yet">Create an escalation policy to page primary on-call at minute 0, then escalate to secondary leads if unacknowledged.</Empty>
      ) : policies.error ? <Problem error={policies.error} /> : <Loading rows={3} />}
    </App>
  );
}

function PolicyForm({ p, ctx, onDone }) {
  const { org } = useOrg();
  const [name, setName] = useState(p.name ?? "");
  const [steps, setSteps] = useState(p.steps ?? [{ after_minutes: 0, targets: [] }]);
  const options = [
    ...ctx.schedules.map((s) => [`oncall:${s.id}`, `On call for ${s.name}`]),
    ...Object.entries(ctx.names).map(([id, n]) => [`user:${id}`, n]),
    ...ctx.channels.map((c) => [`channel:${c.id}`, `${KIND[c.kind]} ${c.target}`]),
  ];
  const toTarget = (v) => { const [type, id] = v.split(":"); return type === "oncall" ? { type, schedule_id: id } : type === "user" ? { type, user_id: id } : { type, channel_id: id }; };
  const keyOf = (t) => `${t.type}:${t.schedule_id ?? t.user_id ?? t.channel_id}`;
  const setStep = (i, s) => setSteps((x) => x.map((y, j) => (j === i ? s : y)));
  const save = useAction(async () => {
    const body = { name: name.trim(), steps: steps.map((s) => ({ after_minutes: Number(s.after_minutes), targets: s.targets })) };
    if (p.id) await api.patch(`/v1/orgs/${org.slug}/policies/${p.id}`, body);
    else await api.post(`/v1/orgs/${org.slug}/policies`, body);
    toast(p.id ? "Policy saved." : "Policy made. Choose it on a monitor, under When it fails.");
    onDone();
  });

  return (
    <form className="sheet p-5 mb-8 grid gap-5" onSubmit={(e) => { e.preventDefault(); save.run(); }}>
      <Field label="Name"><input className="field" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} placeholder="Checkout Critical" /></Field>
      <ol className="grid gap-4">
        {steps.map((s, i) => (
          <li key={i} className="border-t border-line pt-4 grid gap-3">
            <div className="flex flex-wrap items-end gap-3">
              <Mono className="text-muted pb-2">Step {i + 1}</Mono>
              <Field label="Minutes after it opens" className="w-[170px]"><input className="field field-mono" type="number" min={0} max={1440} value={s.after_minutes} onChange={(e) => setStep(i, { ...s, after_minutes: e.target.value })} required /></Field>
              <Field label="Tell" className="grow basis-[240px]">
                <select className="field" value="" onChange={(e) => e.target.value && !s.targets.some((t) => keyOf(t) === e.target.value) && setStep(i, { ...s, targets: [...s.targets, toTarget(e.target.value)] })}>
                  <option value="">Add who to tell…</option>
                  {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                </select>
              </Field>
              {steps.length > 1 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSteps(steps.filter((_, j) => j !== i))}>Remove step</button>}
            </div>
            <ul className="flex flex-wrap gap-2">
              {s.targets.map((t) => (
                <li key={keyOf(t)} className="inline-flex items-center gap-2 rounded-[7px] border border-line bg-grid px-2.5 py-1 text-[13px]">
                  <span>{targetWords(t, ctx)}</span>
                  <button type="button" aria-label="Remove" onClick={() => setStep(i, { ...s, targets: s.targets.filter((x) => keyOf(x) !== keyOf(t)) })}><Icon d={I.x} className="size-3.5" /></button>
                </li>
              ))}
              {!s.targets.length && <li className="text-[13px] text-muted">Nobody selected yet.</li>}
            </ul>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-line btn-sm" onClick={() => setSteps([...steps, { after_minutes: Number(steps.at(-1)?.after_minutes ?? 0) + 10, targets: [] }])} disabled={steps.length >= 10}><Icon d={I.plus} />Add a step</button>
      </div>
      <div className="flex flex-wrap gap-2 border-t border-line pt-4">
        <button className="btn" disabled={save.busy || steps.some((s) => !s.targets.length)}>{save.busy ? "Saving…" : p.id ? "Save policy" : "Make the policy"}</button>
        <button type="button" className="btn btn-ghost" onClick={onDone}>Cancel</button>
      </div>
      <Problem error={save.error} />
    </form>
  );
}

/* ---------- 1-Click Signed Acknowledge Link Page (/a/:token) ---------- */

export function AckPage({ token }) {
  const d = useLoad(`/v1/ack/${token}`);
  const [done, setDone] = useState(null);
  const ack = useAction(async () => setDone(await api.post(`/v1/ack/${token}`)));
  const inc = d.data?.incident;
  const acked = done || inc?.acknowledged_at;
  return (
    <div className="night-island min-h-svh text-white">
      <main className="mx-auto flex min-h-svh max-w-[430px] flex-col px-5 pt-8 pb-6">
        <div className="flex items-center justify-between"><Wordmark light />{inc && <Mono className="text-slate-400">INC-{inc.number}</Mono>}</div>
        {d.error ? (
          <div className="mt-12"><h1 className="h-display text-[34px] text-white">This link doesn't work.</h1><p className="mt-3 text-slate-300">It may have been truncated or tampered with. Open the incident inside Beacon instead.</p></div>
        ) : !inc ? (
          <p className="mt-12 text-slate-400">Loading…</p>
        ) : (
          <>
            <div className="mt-10">
              <p className="text-[13px] text-slate-400">{d.data.org.name} · sent to {d.data.to}</p>
              <h1 className="h-display mt-3 text-[36px] break-words text-white">{inc.title}</h1>
              <p className="mt-3 text-[15px] text-slate-300">{inc.status === "resolved" ? "It has resolved." : acked ? "Acknowledged. Beacon has stopped escalating." : "Open, and nobody has acknowledged it yet."}</p>
            </div>
            <div className="mt-auto grid gap-2.5 pt-10">
              {inc.status === "open" && !acked && (
                <button type="button" className="btn btn-lg btn-red min-h-[54px]! text-[16px]!" onClick={() => ack.run()} disabled={ack.busy}>
                  {ack.busy ? "Acknowledging…" : "Acknowledge"}
                </button>
              )}
              {done && <p className="text-[14px] text-emerald-300 rise" role="status">Acknowledged as {done.by}.</p>}
              {ack.error && <p className="text-[13.5px] text-red-400">{ack.error.message}</p>}
              <a href={`/o/${d.data.org.slug}/incidents/${inc.number}`} className="btn btn-lg bg-white! text-slate-900! border-white!">Open the evidence</a>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
