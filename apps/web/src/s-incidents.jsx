// Incidents Hub (All Incidents, Incident Evidence & 5-Answers File, Phone Pager View) and On-Call Channels & Delivery Log.
import { useState } from "react";
import { draftUpdate, fiveAnswers, kindWord } from "./answers";
import { clock, dur, latestByRegion, regionName, since, when } from "./format";
import { api, csv, download, useAction, useLoad } from "./lib";
import {
  App, Block, Empty, I, Icon, Label, Loading, Mark, Mono, Problem,
  RegionMap, Seal, Stats, Tabs, toast, useOrg, Wordmark,
} from "./ui";
import { sealWords, shortHash } from "./seal";
import { ChannelForm, ChannelList, KIND } from "./s-oncall";
import { Replay } from "./s-replay";

const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};
const lasted = (i) => (i.resolved_at ? new Date(i.resolved_at) : new Date()) - new Date(i.opened_at);

/* ---------- Incidents List ---------- */

export function Incidents() {
  const { base, incidents, incidentsReady } = useOrg();
  const [t, setT] = useState("all");
  const month = incidents.filter((i) => new Date(i.opened_at) > Date.now() - 30 * 86_400_000);
  const acked = median(month.filter((i) => i.acknowledged_at).map((i) => new Date(i.acknowledged_at) - new Date(i.opened_at)));
  const resolved = median(month.filter((i) => i.resolved_at).map(lasted));
  const longest = month.length ? Math.max(...month.map(lasted)) : null;
  const shown = incidents.filter((i) => t === "all" || i.status === t);
  const exportCsv = () =>
    download(
      "incidents.csv",
      csv([
        ["number", "title", "status", "opened_at", "acknowledged_at", "resolved_at", "regions", "likely_cause"],
        ...incidents.map((i) => [i.number, i.title, i.status, i.opened_at, i.acknowledged_at, i.resolved_at, (i.regions ?? []).join(" "), i.cause?.name]),
      ]),
    );

  return (
    <App
      active="/incidents"
      hub="incidents"
      title="Incidents"
      lead="Every confirmed outage, response time, and root-cause attribution. Beacon opens incidents automatically once quorum is met."
      actions={incidents.length > 0 && <button type="button" className="btn btn-line" onClick={exportCsv}><Icon d={I.down} />Export CSV</button>}
    >
      <Stats
        items={[
          ["Last 30 days", `${month.length} incident${month.length === 1 ? "" : "s"}`],
          ["Acknowledged in", acked == null ? "—" : `${dur(acked)} median`],
          ["Resolved in", resolved == null ? "—" : `${dur(resolved)} median`],
          ["Longest", longest == null ? "—" : dur(longest)],
        ]}
      />
      <Tabs items={[["all", `All (${incidents.length})`], ["open", `Open (${incidents.filter((i) => i.status === "open").length})`], ["resolved", `Resolved (${incidents.filter((i) => i.status === "resolved").length})`]]} value={t} onChange={setT} className="mt-6" />

      {!incidentsReady ? (
        <Loading rows={4} className="mt-4" />
      ) : shown.length ? (
        <div className="scroll-x sheet mt-4 px-5 py-2">
          <table className="stack w-full min-w-[820px] text-[14px]">
            <thead>
              <tr className="text-left">
                {["State", "Incident", "Opened", "Answered in", "Lasted", "Likely cause"].map((h) => (
                  <th key={h} className="label py-3 pr-4 font-normal">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((x) => (
                <tr key={x.id} className="border-t border-line hover:bg-raise/50">
                  <td data-label="State" className="py-3 pr-4"><Mark s={x.status} /></td>
                  <td data-label="Incident" className="py-3 pr-4">
                    <a href={`${base}/incidents/${x.number}`} className="font-[610] text-ink hover:text-brand hover:underline">{x.title}</a>
                    <Mono className="block text-muted">INC-{x.number} · {x.monitor_name}</Mono>
                  </td>
                  <td data-label="Opened" className="py-3 pr-4 text-ink-2">{when(x.opened_at)}</td>
                  <td data-label="Answered in" className="py-3 pr-4"><Mono>{x.acknowledged_at ? dur(new Date(x.acknowledged_at) - new Date(x.opened_at)) : "—"}</Mono></td>
                  <td data-label="Lasted" className="py-3 pr-4"><Mono>{dur(lasted(x))}{x.status === "open" ? " so far" : ""}</Mono></td>
                  <td data-label="Likely cause" className="py-3 pr-4 text-ink-2">{x.cause?.name ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty card className="mt-4" icon={I.alert} title={t === "all" ? "No incidents yet" : `No ${t} incidents`}>
          {t === "all" ? "When a monitor's failure is confirmed across regions, Beacon opens an incident here and notifies your channels." : null}
        </Empty>
      )}
    </App>
  );
}

/* ---------- Single Incident Evidence File ---------- */

function timelineOf(d) {
  const sealed = d.timeline.map((e) => ({ at: e.at, who: "Beacon", what: sealWords(e), kind: e.kind, seq: e.seq }));
  const sent = d.deliveries
    .filter((x) => x.sent_at || x.status === "failed")
    .map((x) => ({
      at: x.sent_at ?? d.incident.opened_at,
      who: "Beacon",
      what:
        x.status === "failed"
          ? `Alert to ${x.person ?? x.target} by ${KIND[x.kind] ?? x.kind} not delivered${x.attempt ? ` after ${x.attempt} attempt${x.attempt > 1 ? "s" : ""}` : ""}`
          : `Alert sent once to ${x.person ?? x.target} by ${KIND[x.kind] ?? x.kind} (${x.event})`,
      kind: x.status === "failed" ? "fail" : "alert",
    }));
  return [...sealed, ...sent].sort((a, b) => new Date(a.at) - new Date(b.at));
}

export function Incident({ n }) {
  const { org, base, can, reloadIncidents } = useOrg();
  const d = useLoad(`/v1/orgs/${org.slug}/incidents/${n}`, { every: 15_000 });
  const mon = useLoad(d.data ? `/v1/orgs/${org.slug}/monitors/${d.data.incident.monitor_id}` : null, { every: 30_000 });
  const [text, setText] = useState(null);
  const [replay, setReplay] = useState(false);
  const ack = useAction(async () => {
    await api.post(`/v1/orgs/${org.slug}/incidents/${n}/ack`);
    toast("Acknowledged. Escalation has stopped.");
    d.reload();
    reloadIncidents();
  });
  const publish = useAction(async () => {
    await api.post(`/v1/orgs/${org.slug}/incidents/${n}/updates`, { body: (text ?? draftUpdate(d.data.incident)).trim() });
    setText("");
    toast("Published to your status page.");
    d.reload();
  });

  if (!d.data) {
    return (
      <App active="/incidents">
        {d.error?.status === 404 ? (
          <div className="py-16">
            <Label>404</Label>
            <h1 className="h-title mt-2 text-[30px]">There's no incident {n}.</h1>
            <a href={`${base}/incidents`} className="btn mt-6">All incidents</a>
          </div>
        ) : d.error ? (
          <Problem error={d.error} className="pt-8" />
        ) : (
          <Loading rows={4} />
        )}
      </App>
    );
  }

  const { incident: inc, updates, deliveries, timeline } = d.data;
  const isOpen = inc.status === "open";
  const ackedBy = timeline.find((e) => e.kind === "incident.acknowledged")?.body?.by;
  const opened = timeline.find((e) => e.kind === "incident.opened");
  const answers = fiveAnswers(inc, updates);
  const lines = timelineOf(d.data);
  const head = timeline.at(-1);
  const colos = Object.fromEntries(latestByRegion(mon.data?.results ?? []).map((r) => [r.region, r.colo]));
  const draft = text ?? (updates.length ? "" : draftUpdate(inc));

  return (
    <App active="/incidents" title={null}>
      {replay && <Replay slug={org.slug} data={d.data} onClose={() => setReplay(false)} />}

      <div className="pt-6 pb-5 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-0">
          <p className="text-[12.5px] font-[550] text-muted">
            <span className="hidden lg:inline"><a href={`${base}/incidents`} className="text-ink-2 underline underline-offset-2">Incidents</a> / </span>
            <span className="mono">INC-{inc.number}</span>
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3.5 gap-y-1.5">
            <h1 className="h-title text-[25px] md:text-[30px]">{inc.title}</h1>
            <Mark s={inc.status} word={isOpen ? `Open ${since(inc.opened_at)}` : `Resolved after ${dur(lasted(inc))}`} />
          </div>
          <p className="mt-1.5 text-[13.5px] text-ink-2">
            Opened {when(inc.opened_at)} ·{" "}
            {inc.acknowledged_at
              ? `acknowledged${ackedBy ? ` by ${ackedBy}` : ""} ${dur(new Date(inc.acknowledged_at) - new Date(inc.opened_at))} in`
              : isOpen ? "not acknowledged yet" : "never acknowledged"}
            {inc.resolved_at ? ` · resolved ${when(inc.resolved_at)}` : ""}
          </p>
        </div>

        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          {isOpen && can("responder") && (
            <button type="button" className={`btn col-span-2 sm:col-span-1 ${inc.acknowledged_at ? "btn-line" : ""}`} onClick={() => ack.run()} disabled={!!inc.acknowledged_at || ack.busy}>
              {inc.acknowledged_at ? <><Icon d={I.check} />Acknowledged</> : ack.busy ? "Acknowledging…" : "Acknowledge"}
            </button>
          )}
          <button type="button" className="btn btn-line" onClick={() => setReplay(true)}><Icon d={I.play} />Replay</button>
          {inc.status === "resolved" && <a href={`${base}/incidents/${inc.number}/postmortem`} className="btn btn-line">Postmortem</a>}
          <a href={`${base}/monitors/${inc.monitor_id}`} className="btn btn-line">Monitor</a>
          <a href={`${base}/incidents/${inc.number}/page`} className="btn btn-line">Pager view</a>
        </div>
      </div>

      <Problem error={ack.error} className="mb-4" />
      {isOpen && <p className="mb-4 text-[13.5px] text-muted">Beacon resolves it automatically after 2 passing checks in a row.</p>}

      {/* Five Outage Answers */}
      <dl className="sheet grid overflow-hidden sm:grid-cols-2 lg:grid-cols-5">
        {answers.map(([q, a, detail], i) => (
          <div key={q} className={`p-4 border-line ${i ? "border-t sm:border-t-0 lg:border-l" : ""} ${i === 2 ? "sm:border-t lg:border-t-0" : ""} ${i === 3 ? "sm:border-l-0 lg:border-l" : ""} ${i === 4 ? "sm:border-t sm:col-span-2 lg:col-span-1 lg:border-t-0" : ""} ${i % 2 && i < 4 ? "sm:border-l" : ""}`}>
            <dt className="label">{q}</dt>
            <dd className={`h-sub mt-2 text-[17px] ${i === 4 && !updates.length && isOpen ? "text-down" : "text-ink"}`}>{a}</dd>
            <dd className="mt-1 text-[13px] text-ink-2 break-words">{detail}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-8 flex flex-wrap gap-8">
        <div className="min-w-0 flex-[999_1_560px] grid gap-6 content-start">
          <Block title="Tell your customers" aside={updates.length ? `${updates.length} published · last ${when(updates.at(-1).posted_at)}` : "Drafted from facts · nothing sent until published"}>
            {updates.length > 0 && (
              <ol className="divide-y divide-line pt-3">
                {updates.map((u, i) => (
                  <li key={i} className="grid gap-1 py-3 sm:grid-cols-[115px_minmax(0,1fr)]">
                    <Mono className="text-muted">{when(u.posted_at)}</Mono>
                    <p className="text-[14.5px] text-ink">“{u.body}”</p>
                  </li>
                ))}
              </ol>
            )}
            {can("responder") ? (
              <form className="pt-4" onSubmit={(e) => { e.preventDefault(); publish.run(); }}>
                <textarea className="field min-h-28 text-[14.5px] leading-[1.55]" value={draft} onChange={(e) => setText(e.target.value)} aria-label="Status update" placeholder={updates.length ? (isOpen ? "The next update…" : "A closing note, if you want one…") : ""} maxLength={4000} />
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-[13px] text-muted">Published to your public status page and sealed into SHA-256 history. <a href={`/s/${org.slug}`} target="_blank" rel="noreferrer" className="text-brand underline">Open page</a></p>
                  <button className="btn" disabled={publish.busy || !draft.trim()}>{publish.busy ? "Publishing…" : "Publish update"}</button>
                </div>
                <Problem error={publish.error} className="mt-2" />
              </form>
            ) : !updates.length && <p className="pt-4 text-[14px] text-muted">Nothing published yet. Responders and admins can publish updates.</p>}
          </Block>

          <Block title="Timeline" aside={head && <Seal n={head.seq} hash={shortHash(head.hash)} />}>
            <ol className="pt-2">
              {lines.map((e, i) => (
                <li key={i} className="grid grid-cols-[72px_14px_minmax(0,1fr)] gap-3 py-2.5">
                  <Mono className="text-muted pt-0.5">{clock(e.at)}</Mono>
                  <span aria-hidden className={`mt-1.5 size-2 rounded-full ${e.kind === "incident.opened" || e.kind === "fail" ? "bg-down" : e.kind === "alert" ? "bg-line-2" : "bg-brand"}`} />
                  <span className="text-[14px] min-w-0 break-words"><span className="font-[600] text-ink">{e.who}</span> <span className="text-ink-2">{e.what}</span></span>
                </li>
              ))}
            </ol>
            <p className="mt-3 border-t border-line pt-3 text-[13px] text-muted">
              Every sealed line hashes the one before it. <a href={`${base}/settings/audit`} className="font-[560] text-brand underline">Verify the full audit chain</a>
            </p>
          </Block>
        </div>

        <div className="min-w-0 flex-[1_1_340px] grid gap-6 content-start">
          <Block title="The failing check" aside={clock(inc.opened_at)}>
            <p className="mt-3 mono text-[12.5px] text-ink-2 break-all">{inc.monitor_url}</p>
            <p className="mt-2 text-[14px] text-down break-words">{opened?.body?.error ?? inc.title}</p>
            <a href={`${base}/monitors/${inc.monitor_id}`} className="mt-3 inline-flex items-center gap-1 text-[13.5px] font-[580] text-brand underline underline-offset-2">Inspect monitor evidence</a>
          </Block>

          <Block title="Where" aside={`${inc.regions.length} region${inc.regions.length === 1 ? "" : "s"} agreed`}>
            <RegionMap items={inc.regions.map((r) => ({ region: r, colo: colos[r] ?? null, bad: true }))} className="mt-4" />
            <p className="mt-2 text-[13px] text-ink-2">{inc.regions.map((r) => `${regionName(r)}${colos[r] ? ` (ran in ${colos[r]})` : ""}`).join(", ")}</p>
          </Block>

          <Block title="What changed before">
            {inc.changed?.length ? (
              <ul className="divide-y divide-line text-[14px]">
                {inc.changed.map((c, i) => (
                  <li key={i} className="py-2.5">
                    <p>{c.ref && <Mono className="mr-1 text-brand">{c.ref}</Mono>}{c.description}</p>
                    <p className="text-[12.5px] text-muted">{kindWord(c.kind)}{c.actor ? ` · ${c.actor}` : ""} · {dur(new Date(inc.opened_at) - new Date(c.at))} before</p>
                  </li>
                ))}
              </ul>
            ) : <p className="pt-3 text-[13.5px] text-muted">No change recorded in the 30 minutes prior. <a href={`${base}/changes`} className="text-brand underline">Record changes</a></p>}
          </Block>

          <Block title="Escalation" aside={inc.policy_name}>
            {inc.policy_steps ? (
              <ol className="divide-y divide-line pt-1 text-[14px]">
                {inc.policy_steps.map((s, i) => {
                  const fired = timeline.find((e) => e.kind === "incident.escalated" && e.body?.step === i + 1);
                  const due = new Date(new Date(inc.opened_at).getTime() + s.after_minutes * 60_000);
                  const stopped = inc.acknowledged_at ? "acknowledged first" : inc.status === "resolved" ? "resolved first" : null;
                  return (
                    <li key={i} className="grid grid-cols-[18px_minmax(0,1fr)] gap-3 py-2.5">
                      <span aria-hidden className={`mt-1.5 size-2 rounded-full ${fired ? "bg-up" : "border border-line-2"}`} />
                      <span className="min-w-0">
                        Step {i + 1}:{" "}
                        {fired ? (
                          <>told {fired.body.to?.length ? fired.body.to.join(", ") : "nobody (no contact set up)"} <Mono className="text-muted">{clock(fired.at)}</Mono></>
                        ) : stopped ? (
                          <span className="text-muted">not needed, {stopped}</span>
                        ) : (
                          <span className="text-muted">at {clock(due).slice(0, 5)} unless acknowledged</span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ol>
            ) : <p className="pt-3 text-[13.5px] text-muted">No escalation policy attached. <a href={`${base}/monitors/${inc.monitor_id}/edit`} className="text-brand underline">Choose one</a></p>}
          </Block>

          <Block title="Alerts" aside={<a href={`${base}/settings/deliveries`} className="font-[560] text-brand hover:underline">Delivery log</a>}>
            {deliveries.length ? (
              <ul className="divide-y divide-line text-[13.5px]">
                {deliveries.map((x, i) => (
                  <li key={i} className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 py-2.5">
                    <span className="min-w-0 break-all"><span className="font-[580]">{x.person ?? x.target}</span> <span className="text-muted">{KIND[x.kind] ?? x.kind} · {x.event}</span></span>
                    <Mark s={x.status === "sent" ? "up" : x.status === "failed" ? "down" : "waiting"} word={x.status === "sent" ? "Sent" : x.status === "failed" ? "Not delivered" : "Retrying"} />
                  </li>
                ))}
              </ul>
            ) : <p className="pt-3 text-[13.5px] text-muted">No alert channels configured. <a href={`${base}/settings/channels`} className="text-brand underline">Add one</a></p>}
          </Block>
        </div>
      </div>
    </App>
  );
}

/* ---------- Dedicated Phone Pager View ---------- */

export function PageAlert({ n }) {
  const { org, base, can, reloadIncidents } = useOrg();
  const d = useLoad(`/v1/orgs/${org.slug}/incidents/${n}`, { every: 15_000 });
  const ack = useAction(async () => {
    await api.post(`/v1/orgs/${org.slug}/incidents/${n}/ack`);
    d.reload();
    reloadIncidents();
  });
  const inc = d.data?.incident;
  return (
    <div className="night-island min-h-svh text-white">
      <main className="mx-auto flex min-h-svh max-w-[430px] flex-col px-5 pt-8 pb-6">
        <div className="flex items-center justify-between"><a href={base}><Wordmark light /></a><Mono className="text-slate-400">INC-{n}</Mono></div>
        {!inc ? (
          <div className="mt-10">{d.error ? <p className="text-red-400">{d.error.message}</p> : <p className="text-slate-400">Loading…</p>}</div>
        ) : (
          <>
            <div className="mt-10">
              <p className="flex items-center gap-2 text-[13px] font-[620] text-red-400">
                <span className="size-2 rounded-full bg-red-500 pulse" aria-hidden />
                {inc.status === "resolved" ? `Resolved after ${dur(lasted(inc))}` : inc.acknowledged_at ? `Acknowledged · open ${since(inc.opened_at)}` : `Open ${since(inc.opened_at)} · not acknowledged`}
              </p>
              <h1 className="h-display mt-3 text-[36px] break-words text-white">{inc.title}</h1>
              <p className="mt-3 text-[15px] text-slate-300">
                {inc.regions.length > 1 ? `Confirmed from ${inc.regions.map(regionName).join(", ")}.` : `Seen from ${regionName(inc.regions[0] ?? "")}.`} Since {clock(inc.opened_at).slice(0, 5)}.
              </p>
            </div>
            <dl className="mt-8 border-t border-slate-800 text-[14px]">
              {fiveAnswers(inc, d.data.updates).slice(1).map(([k, v]) => (
                <div key={k} className="grid grid-cols-[118px_minmax(0,1fr)] gap-3 border-b border-slate-800 py-2.5">
                  <dt className="text-slate-400">{k}</dt>
                  <dd className="text-slate-100">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-auto grid gap-2.5 pt-10">
              {inc.status === "open" && !inc.acknowledged_at && can("responder") && (
                <button type="button" className="btn btn-lg btn-red min-h-[54px]! text-[16px]!" onClick={() => ack.run()} disabled={ack.busy}>
                  {ack.busy ? "Acknowledging…" : "Acknowledge"}
                </button>
              )}
              {ack.error && <p className="text-[13.5px] text-red-400">{ack.error.message}</p>}
              <a href={`${base}/incidents/${n}`} className="btn btn-lg bg-white! text-slate-900! border-white!">Open the evidence</a>
              {inc.status === "open" && <a href={`${base}/incidents/${n}`} className="btn btn-lg bg-transparent! text-white! border-slate-700!">Publish a customer update</a>}
            </div>
          </>
        )}
      </main>
    </div>
  );
}

/* ---------- Alert Channels (/settings/channels) ---------- */

export function Channels() {
  const { org, base, can, me } = useOrg();
  const list = useLoad(`/v1/orgs/${org.slug}/channels`);
  const all = list.data?.channels ?? [];
  return (
    <App
      active="/settings/channels"
      hub="oncall"
      title="Alert Channels"
      lead="Where Beacon dispatches confirmed incident notifications. Every delivery is deduplicated via transactional outbox and carries a signed 1-click Acknowledge link."
      actions={
        <>
          <a href={`${base}/settings/emails`} className="btn btn-line">Preview payloads</a>
          <a href={`${base}/settings/deliveries`} className="btn btn-line">Delivery log</a>
        </>
      }
    >
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
        <Block title="Organisation channels" aside="Notified on every incident">
          {list.data ? (
            <ChannelList
              slug={org.slug}
              items={all.filter((c) => !c.user_id)}
              canChange={() => can("admin")}
              onChanged={list.reload}
              empty="No organisation channels yet. Add Slack, Discord, Telegram, Email, or a signed webhook."
            />
          ) : list.error ? <Problem error={list.error} className="pt-3" /> : <Loading rows={2} className="pt-3" />}
          {can("admin") && <div className="mt-6 border-t border-line pt-5"><ChannelForm slug={org.slug} onAdded={list.reload} /></div>}
        </Block>

        <div className="grid gap-6 content-start">
          <Block title="Responder personal contacts" aside={<a href={`${base}/settings/account`} className="font-[560] text-brand hover:underline">Manage yours</a>}>
            {list.data && (
              <ChannelList
                slug={org.slug}
                items={all.filter((c) => c.user_id)}
                canChange={(c) => can("admin") || c.user_id === me.id}
                onChanged={list.reload}
                showOwner
                empty="No personal responder contacts added yet. Escalation policies page responders via their personal contacts."
              />
            )}
            <p className="mt-3 text-[13px] text-muted">Personal contacts only fire when an escalation step targets that responder (or their active on-call shift), plus recovery of that incident.</p>
          </Block>

          <Block title="Supported integrations" aside="5 live protocols">
            <ul className="divide-y divide-line pt-1 text-[13.5px]">
              {[
                ["Slack Incoming Webhooks", "Formatted alert blocks with 1-tap Acknowledge & Evidence links"],
                ["Discord Webhooks", "Instant channel notifications with incident attribution"],
                ["Telegram Bot API", "Direct phone push notifications via @BotFather token"],
                ["Transactional Email", "Plain-text high-deliverability alerts via Resend"],
                ["HMAC-SHA256 Webhooks", "Signed JSON payloads with idempotency header beacon-delivery"],
              ].map(([name, desc]) => (
                <li key={name} className="py-2.5">
                  <span className="block font-[600] text-ink">{name}</span>
                  <span className="text-[12.5px] text-muted">{desc}</span>
                </li>
              ))}
            </ul>
          </Block>
        </div>
      </div>
    </App>
  );
}

/* ---------- Delivery Log (/settings/deliveries) ---------- */

export function Deliveries() {
  const { org, base } = useOrg();
  const list = useLoad(`/v1/orgs/${org.slug}/deliveries`, { every: 20_000 });
  const rows = list.data?.deliveries ?? [];
  const week = rows.filter((d) => !d.sent_at || new Date(d.sent_at) > Date.now() - 7 * 86_400_000);
  const sent = week.filter((d) => d.status === "sent");

  return (
    <App active="/settings/deliveries" hub="oncall" title="Delivery Log" lead="Every alert attempt across every channel, with retry count and exact upstream response.">
      <Stats
        items={[
          ["Sent this week", sent.length],
          ["First-try success", sent.length ? `${Math.round((100 * sent.filter((d) => d.attempt === 1).length) / sent.length)}%` : "—"],
          ["Retried & delivered", sent.filter((d) => d.attempt > 1).length],
          ["Retrying now", week.filter((d) => d.status === "pending").length],
          ["Failed", week.filter((d) => d.status === "failed").length],
        ]}
      />
      {list.data ? (
        rows.length ? (
          <div className="scroll-x sheet mt-6 px-5 py-2">
            <table className="stack w-full min-w-[860px] text-[13.5px]">
              <thead>
                <tr className="text-left">
                  {["Sent", "Recipient", "Channel", "Event", "Attempts", "Status", "Details"].map((h) => (
                    <th key={h} className="label py-3 pr-4 font-normal">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => (
                  <tr key={d.id} className="border-t border-line">
                    <td data-label="Sent" className="py-3 pr-4"><Mono className="text-muted">{d.sent_at ? when(d.sent_at) : "—"}</Mono></td>
                    <td data-label="Recipient" className="py-3 pr-4 font-[580] break-all">{d.person ?? d.target}</td>
                    <td data-label="Channel" className="py-3 pr-4 text-ink-2">{KIND[d.kind] ?? d.kind}</td>
                    <td data-label="Event" className="py-3 pr-4"><Mono>{d.event}</Mono> <a href={`${base}/incidents/${d.incident}`} className="text-[12.5px] font-[580] text-brand underline">INC-{d.incident}</a></td>
                    <td data-label="Attempts" className="py-3 pr-4"><Mono>{d.attempt}</Mono></td>
                    <td data-label="Status" className="py-3 pr-4"><Mark s={d.status === "sent" ? "up" : d.status === "failed" ? "down" : "waiting"} word={d.status === "sent" ? "Delivered" : d.status === "failed" ? "Not delivered" : "Retrying"} /></td>
                    <td data-label="Details" data-wide="true" className="py-3 pr-4 text-ink-2 break-words">{d.last_error ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty card className="mt-6" icon={I.send} title="No alerts sent yet">Every alert Beacon dispatches and its delivery confirmation will appear here.</Empty>
      ) : list.error ? <Problem error={list.error} className="mt-4" /> : <Loading rows={3} className="mt-6" />}

      <Block title="Verifying webhook signatures" className="mt-8">
        <pre tabIndex={0} className="mono mt-3 overflow-x-auto rounded-[8px] border border-line bg-grid p-4 text-[12px] leading-[1.7] text-ink-2">{`beacon-signature: t=1794070453,v1=5f0c…a91e
beacon-delivery:  dlv_1042          # identical across retries: deduplicate by this ID

expected = hmac_sha256(secret, t + "." + body)   # reject if timestamp t is > 5 minutes old`}</pre>
      </Block>
    </App>
  );
}
