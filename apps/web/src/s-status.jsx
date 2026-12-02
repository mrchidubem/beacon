// Public status pages (/s/:slug), cryptographically verifiable history (/s/:slug/history), subscriber confirmation,
// and in-app Status Page & Badges management.
import { useEffect, useState } from "react";
import { clock, pct, when } from "./format";
import { api, useAction, useLoad } from "./lib";
import { publicWords, shortHash, verify } from "./seal";
import {
  App, ask, Block, copy, Empty, I, Icon, Label, Loading, Mark, Mono,
  Problem, Seal, ThemeToggle, toast, useOrg, Wordmark,
} from "./ui";

const titleOf = (entries, n) => {
  const openedTitle = entries.find((e) => e.kind === "incident.opened" && e.body?.incident === n)?.body?.title;
  if (openedTitle) return openedTitle;
  const first = entries.find((e) => e.kind === "status.published" && e.body?.incident === n)?.body?.body;
  return first ? (first.length > 120 ? `${first.slice(0, 118)}…` : first) : `Incident ${n}`;
};

const isoDay = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;

function ninety(days = []) {
  const by = new Map(days.map((d) => [String(d.day).slice(0, 10), Number(d.uptime)]));
  const today = new Date();
  return Array.from({ length: 90 }, (_, i) => {
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - (89 - i)));
    const day = isoDay(d);
    return { day, uptime: by.has(day) ? by.get(day) : null };
  });
}
const average = (days = []) => (days.length ? days.reduce((s, d) => s + Number(d.uptime), 0) / days.length : null);

function Days({ days, small = false }) {
  return (
    <div className={`flex ${small ? "gap-px h-5" : "gap-[2px] h-7"}`} role="img" aria-label="Uptime by day, last 90 days">
      {ninety(days).map((d) => (
        <span
          key={d.day}
          title={`${d.day}: ${d.uptime == null ? "no checks" : `${d.uptime.toFixed(2)}% up`}`}
          className={`grow rounded-[2px] ${d.uptime == null ? "bg-line" : d.uptime < 95 ? "bg-down" : d.uptime < 99.9 ? "bg-warn-mark" : "bg-up"}`}
        />
      ))}
    </div>
  );
}

/* ---------- Public Status Page Chrome ---------- */

function StatusTop({ title, slug, sealed }) {
  return (
    <header className="shell-bar sticky top-0 z-30 border-b border-line">
      <div className="mx-auto flex h-16 max-w-[880px] items-center justify-between gap-4 px-4 md:px-6">
        <a href={`/s/${slug}`} className="h-sub min-w-0 truncate text-[18.5px] text-ink">
          {title} <span className="font-[460] text-muted">status</span>
        </a>
        <div className="flex items-center gap-2.5">
          {sealed && (
            <a href={`/s/${slug}/history`} className="hidden sm:inline-flex">
              <Seal n={sealed.seq} hash={shortHash(sealed.hash)} />
            </a>
          )}
          <ThemeToggle className="size-8!" />
        </div>
      </div>
    </header>
  );
}

function StatusFoot({ slug }) {
  return (
    <footer className="mx-auto mt-14 max-w-[880px] border-t border-line px-4 py-7 md:px-6 flex flex-wrap items-center justify-between gap-3 text-[13px] text-muted">
      <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <a href={`/s/${slug}/history`} className="font-[560] text-ink-2 underline underline-offset-2 hover:text-ink">Verify cryptographic history</a>
        <a href={`/status/${slug}/rss.xml`} className="hover:text-ink underline underline-offset-2">RSS</a>
        <a href={`/status/${slug}/atom.xml`} className="hover:text-ink underline underline-offset-2">Atom</a>
        <span>Times in your local time zone</span>
      </span>
      <a href="/" className="flex items-center gap-2 hover:text-ink">Watched by <Wordmark className="scale-90 origin-right" /></a>
    </footer>
  );
}

const Gone = ({ what = "status page" }) => (
  <div className="min-h-svh bg-paper grid place-items-center px-4">
    <div className="sheet max-w-[420px] p-7 text-center">
      <Label>404</Label>
      <h1 className="h-title mt-2 text-[28px]">There's no {what} here.</h1>
      <a href="/" className="btn btn-line mt-6">Beacon home</a>
    </div>
  </div>
);

export function StatusPage({ slug }) {
  const s = useLoad(`/status/${slug}/summary.json`, { every: 60_000 });
  const seal = useLoad(`/status/${slug}/seal.json`);
  useEffect(() => {
    if (s.data) document.title = `${s.data.title} status`;
  }, [s.data]);
  if (s.error?.status === 404) return <Gone />;
  if (!s.data) {
    return (
      <div className="min-h-svh bg-paper">
        <StatusTop title={slug} slug={slug} />
        <div className="mx-auto max-w-[880px] px-4 pt-8 md:px-6">{s.error ? <Problem error={s.error} /> : <Loading rows={4} />}</div>
      </div>
    );
  }
  const { title, components, open_incidents: open, sealed, maintenance = [] } = s.data;
  const down = components.filter((c) => c.status === "down");
  const entries = seal.data?.entries ?? [];
  const past = entries
    .filter((e) => e.kind === "incident.resolved")
    .reverse()
    .slice(0, 8)
    .map((r) => ({ r, o: entries.find((e) => e.kind === "incident.opened" && e.body.incident === r.body.incident) }));

  return (
    <div className="min-h-svh bg-paper">
      <StatusTop title={title} slug={slug} sealed={sealed} />
      <main className="mx-auto max-w-[880px] px-4 md:px-6">
        {down.length || open.length ? (
          <section className="mt-8 overflow-hidden rounded-[12px] border border-down/35 bg-sheet">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#c92a2a] px-4 py-3 text-white">
              <h1 className="flex items-center gap-2 text-[15px] font-[640]">
                <span className="size-2 rounded-full bg-white pulse" aria-hidden />
                {down.length ? `${down.map((c) => c.name).join(", ")} ${down.length > 1 ? "are" : "is"} down` : "We're looking into a problem"}
              </h1>
              {open[0] && <Mono className="text-white/90">since {clock(open[0].opened_at).slice(0, 5)}</Mono>}
            </div>
            {open.map((i) => (
              <div key={i.number} className="border-t border-line p-4 first:border-t-0">
                <p className="text-[15px] leading-[1.6] text-ink">{i.latest_update ?? "We know about this and we're looking into it. Updates will appear here."}</p>
                <p className="mt-2 text-[13px] text-muted">
                  {i.latest_update ? "Latest update" : "Detected automatically"} ·{" "}
                  <a href={`/s/${slug}/incidents/${i.number}`} className="font-[580] text-brand underline underline-offset-2">Full timeline</a>
                </p>
              </div>
            ))}
          </section>
        ) : (
          <section className="mt-8 flex items-center justify-between gap-3 rounded-[12px] border border-up/30 bg-up/10 px-5 py-4">
            <div className="flex items-center gap-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-up text-white"><Icon d={I.check} className="size-4" /></span>
              <h1 className="text-[16px] font-[650] text-ink">Everything is working</h1>
            </div>
            <span className="mono hidden text-[12px] text-up sm:inline">All systems operational</span>
          </section>
        )}

        {maintenance.map((w) => (
          <section key={w.starts_at + w.title} className={`mt-4 rounded-[12px] border px-5 py-4 ${w.active ? "border-warn-mark/45 bg-warn-mark/10" : "border-line bg-sheet"}`}>
            <p className="flex flex-wrap items-center justify-between gap-2 text-[14.5px] font-[640] text-ink">
              <span>{w.active ? "Maintenance in progress" : "Planned maintenance"}: {w.title}</span>
              <Mono className="text-muted">{when(w.starts_at)} → {when(w.ends_at)}</Mono>
            </p>
            {w.notice && <p className="mt-1.5 text-[14px] text-ink-2">{w.notice}</p>}
          </section>
        ))}

        <section className="mt-10">
          <div className="flex items-end justify-between gap-4 border-b border-line pb-2.5">
            <h2 className="h-sub text-[16.5px]">Every part of {title}</h2>
            <span className="mono text-[12px] text-muted">90-day availability</span>
          </div>
          {components.length ? (
            <ul className="sheet mt-3 divide-y divide-line">
              {components.map((c) => {
                const avg = average(c.days);
                return (
                  <li key={c.name} className="px-5 py-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className="min-w-0 break-words text-[15px] font-[580] text-ink">{c.name}</span>
                      <span className="flex shrink-0 items-center gap-3.5">
                        <Mono className="hidden text-muted sm:inline">{avg == null ? "no checks yet" : `${pct(avg)} uptime`}</Mono>
                        <Mark s={c.status === "down" ? "down" : "up"} word={c.status === "down" ? "Down" : "Working"} />
                      </span>
                    </div>
                    <div className="mt-2.5"><Days days={c.days} /></div>
                  </li>
                );
              })}
            </ul>
          ) : <Empty icon={I.screen} title="Nothing is shown here yet" className="mt-3 py-8" />}
          <div className="mt-2 flex justify-between mono text-[11px] text-muted"><span>90 days ago</span><span>today</span></div>
        </section>

        {past.length > 0 && (
          <section className="mt-10">
            <div className="flex items-end justify-between gap-4 border-b border-line pb-2.5">
              <h2 className="h-sub text-[16.5px]">Past incidents</h2>
              <a href={`/s/${slug}/history`} className="text-[12.5px] font-[560] text-brand hover:underline">Full sealed log →</a>
            </div>
            <div className="sheet mt-3 divide-y divide-line px-5">
              {past.map(({ r, o }) => (
                <a key={r.seq} href={`/s/${slug}/incidents/${r.body.incident}`} className="grid gap-1 py-3.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-baseline sm:gap-4 transition-colors hover:text-brand">
                  <span className="min-w-0 text-[14px] font-[560] leading-[1.5] text-ink hover:underline">
                    <Mono className="mr-2 text-[11.5px] font-[600] text-muted">INC-{r.body.incident}</Mono>
                    {titleOf(entries, r.body.incident)}
                  </span>
                  <Mono className="shrink-0 text-[12px] text-muted">{when(o?.at ?? r.at)} · {r.body.minutes} min · resolved</Mono>
                </a>
              ))}
            </div>
          </section>
        )}

        {s.data.subscribe && <Subscribe slug={slug} title={title} />}

        {sealed && (
          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-line bg-sheet px-4 py-3 text-[13px] text-ink-2">
            <span className="flex items-center gap-2">
              <Icon d={I.seal} className="size-4 shrink-0 text-up" />
              <span>This status history is SHA-256 hash-chained — <a href={`/s/${slug}/history`} className="font-[600] text-brand underline underline-offset-2">verify every entry in your browser</a>.</span>
            </span>
            <Mono className="text-muted">#{sealed.seq}</Mono>
          </div>
        )}
      </main>
      <StatusFoot slug={slug} />
    </div>
  );
}

function Subscribe({ slug, title }) {
  const [email, setEmail] = useState("");
  const [done, setDone] = useState(null);
  const go = useAction(async () => setDone((await api.post(`/status/${slug}/subscribe`, { email: email.trim() })).note));
  return (
    <section className="mt-12 sheet p-5" id="updates">
      <h2 className="h-sub text-[16.5px]">Get updates by email</h2>
      {done ? <p className="mt-2 text-[14.5px] leading-[1.55] rise" role="status">{done}</p> : (
        <>
          <p className="mt-1 text-[14px] text-ink-2">Receive a notice when {title} posts about an incident or schedules maintenance, and when it resolves. One click to unsubscribe.</p>
          <form className="mt-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); go.run(); }}>
            <input className="field min-w-0 flex-[1_1_240px]" type="email" required autoComplete="email" aria-label="Your email address" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            <button className="btn" disabled={go.busy}>{go.busy ? "Sending…" : "Subscribe"}</button>
          </form>
          <Problem error={go.error} className="mt-2" />
        </>
      )}
    </section>
  );
}

function SubscriptionStep({ slug, token, kind }) {
  const s = useLoad(`/status/${slug}/summary.json`);
  const [done, setDone] = useState(null);
  const go = useAction(async () => setDone(await api.post(`/status/${slug}/${kind}`, { token })));
  if (s.error?.status === 404) return <Gone />;
  const title = s.data?.title ?? "";
  const confirm = kind === "confirm";
  return (
    <div className="min-h-svh bg-paper">
      <StatusTop title={title} slug={slug} />
      <main className="mx-auto max-w-[560px] px-4 md:px-6">
        <section className="mt-12 sheet p-6">
          <Label>{confirm ? "Email updates" : "Unsubscribe"}</Label>
          {done ? (
            <>
              <h1 className="h-title mt-2 text-[26px]">{confirm ? "You're subscribed." : "You're unsubscribed."}</h1>
              <p className="mt-2 text-[15px] text-ink-2">{confirm ? `Updates from ${done.title} go to ${done.email}. Every email carries a one-click stop link.` : `Your address has been removed from ${done.title}'s updates.`}</p>
              <a href={`/s/${slug}`} className="btn btn-line mt-5">Back to the status page</a>
            </>
          ) : (
            <>
              <h1 className="h-title mt-2 text-[26px]">{confirm ? `Get updates from ${title || "this page"}?` : `Stop updates from ${title || "this page"}?`}</h1>
              <p className="mt-2 text-[15px] text-ink-2">{confirm ? "Incident updates, planned maintenance, and resolution notices." : "Your email address is permanently deleted from the subscriber list."}</p>
              <button className="btn mt-5" onClick={() => go.run()} disabled={go.busy}>{go.busy ? "One moment…" : confirm ? "Confirm my subscription" : "Unsubscribe"}</button>
              <Problem error={go.error} className="mt-3" />
            </>
          )}
        </section>
      </main>
      <StatusFoot slug={slug} />
    </div>
  );
}
export const SubscribeConfirm = ({ slug, token }) => <SubscriptionStep slug={slug} token={token} kind="confirm" />;
export const Unsubscribe = ({ slug, token }) => <SubscriptionStep slug={slug} token={token} kind="unsubscribe" />;

/* ---------- Public Cryptographic History Verification ---------- */

export function StatusHistory({ slug, n }) {
  const s = useLoad(`/status/${slug}/summary.json`);
  const seal = useLoad(`/status/${slug}/seal.json`);
  const [state, setState] = useState(null);
  if (s.error?.status === 404 || seal.error?.status === 404) return <Gone />;
  if (!s.data || !seal.data) {
    return (
      <div className="min-h-svh bg-paper">
        <StatusTop title={slug} slug={slug} />
        <div className="mx-auto max-w-[880px] px-4 pt-8 md:px-6">{s.error || seal.error ? <Problem error={s.error ?? seal.error} /> : <Loading rows={4} />}</div>
      </div>
    );
  }
  const entries = seal.data.entries;
  const num = n ? Number(n) : null;
  const mine = num ? entries.filter((e) => e.body?.incident === num) : entries;
  const opened = mine.find((e) => e.kind === "incident.opened");
  const resolved = mine.find((e) => e.kind === "incident.resolved");
  if (num && !opened) return <Gone what="incident" />;
  const run = async () => {
    setState({ n: 0 });
    const out = await verify(entries, (k) => setState({ n: k }));
    setState({ n: out.checked, done: out });
  };
  const head = entries.at(-1);
  return (
    <div className="min-h-svh bg-paper">
      <StatusTop title={s.data.title} slug={slug} sealed={head} />
      <main className="mx-auto max-w-[880px] px-4 md:px-6">
        <p className="mt-8 text-[13px] text-muted">
          <a href={`/s/${slug}`} className="font-[560] text-ink-2 underline underline-offset-2">{s.data.title} status</a> / {num ? `Incident ${num}` : "History"}
        </p>
        <h1 className="h-title mt-2 break-words text-[28px] md:text-[34px]">{num ? titleOf(entries, num) : "Everything this page has said"}</h1>
        {num && (
          <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px] text-ink-2">
            <Mark s={resolved ? "resolved" : "open"} word={resolved ? "Resolved" : "Investigating"} />
            <span>started {when(opened.at)}{resolved ? ` · resolved after ${resolved.body.minutes} min` : ""}</span>
          </p>
        )}

        {num && (() => {
          const pm = [...mine].reverse().find((e) => e.kind === "postmortem.published");
          return pm ? (
            <section className="sheet mt-8 p-6">
              <Label>Postmortem · {when(pm.at)}</Label>
              <h2 className="h-sub mt-3 text-[17.5px]">What happened</h2>
              <p className="mt-2 whitespace-pre-line text-[15px] leading-[1.65] text-ink-2">{pm.body.summary}</p>
              {pm.body.cause && (
                <>
                  <h2 className="h-sub mt-5 text-[17.5px]">Why it happened</h2>
                  <p className="mt-2 whitespace-pre-line text-[15px] leading-[1.65] text-ink-2">{pm.body.cause}</p>
                </>
              )}
            </section>
          ) : null;
        })()}

        <ol className="sheet mt-8 divide-y divide-line px-5">
          {[...mine].reverse().map((e) => (
            <li key={e.seq} className="grid gap-1 py-4 sm:grid-cols-[160px_minmax(0,1fr)]">
              <div>
                <p className="text-[13.5px] font-[630] text-ink">
                  {e.kind === "status.published" ? "Update" : e.kind === "incident.opened" ? "Detected" : e.kind === "incident.resolved" ? "Resolved" : e.kind === "incident.acknowledged" ? "Acknowledged" : "Recorded"}
                </p>
                <Mono className="text-muted">{when(e.at)}</Mono>
              </div>
              <p className="break-words text-[14.5px] leading-[1.6] text-ink-2">{publicWords(e)}</p>
            </li>
          ))}
        </ol>

        <section className="mt-8 sheet p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Label className="text-brand!">Cryptographic Integrity Check</Label>
            {head && <Seal n={head.seq} hash={shortHash(head.hash)} />}
          </div>
          <p className="mt-2.5 text-[14.5px] leading-[1.6] text-ink-2">
            Every entry on this page hashes the entry before it all the way back to entry #1. Recompute the entire SHA-256 chain inside your browser now without trusting {s.data.title} or Beacon.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <button className="btn" onClick={run} disabled={state && !state.done}>
              {state?.done ? "Check again" : state ? "Checking…" : "Verify in my browser"}
            </button>
            {state && (
              <div className="min-w-[240px] grow">
                <div className="h-2 overflow-hidden rounded-full bg-raise">
                  <div className={`h-full transition-[width] ${state.done && !state.done.ok ? "bg-down" : "bg-up"}`} style={{ width: `${(state.n / Math.max(1, entries.length)) * 100}%` }} />
                </div>
                <p className="mt-1.5 text-[13.5px]" role="status">
                  {state.done ? (
                    state.done.ok ? (
                      <><span className="font-[640] text-up">All {entries.length.toLocaleString("en-US")} entries match.</span> Nothing has been altered since it was written.</>
                    ) : (
                      <span className="font-[640] text-down">Entry {state.done.brokenAt} doesn't match. This history was altered after writing.</span>
                    )
                  ) : (
                    <Mono className="text-muted">checked {state.n.toLocaleString("en-US")} of {entries.length.toLocaleString("en-US")}</Mono>
                  )}
                </p>
              </div>
            )}
          </div>
          <p className="mt-4 text-[12.5px] text-muted">Raw JSON chain: <a href={`/status/${slug}/seal.json`} className="font-[560] text-brand underline break-all">/status/{slug}/seal.json</a></p>
        </section>
      </main>
      <StatusFoot slug={slug} />
    </div>
  );
}

/* ---------- In-App Status Page Management ---------- */

export function StatusPages() {
  const { org, can } = useOrg();
  const s = useLoad(`/status/${org.slug}/summary.json`, { every: 60_000 });
  const mons = useLoad(`/v1/orgs/${org.slug}/monitors`);
  const url = `${location.origin}/s/${org.slug}`;
  const comps = new Map();
  for (const m of mons.data?.monitors ?? []) if (!m.paused) comps.set(m.component ?? m.name, [...(comps.get(m.component ?? m.name) ?? []), m.name]);

  return (
    <App
      active="/status-pages"
      hub="status"
      title="Public Status Page"
      lead="The live trust page your customers check — fed automatically by your monitors and published updates, with a SHA-256 sealed timeline."
      actions={
        <>
          <a href={`/o/${org.slug}/embeds`} className="btn btn-line">Badges &amp; JSON</a>
          <a href={`/s/${org.slug}`} target="_blank" rel="noreferrer" className="btn"><Icon d={I.out} />Open public page</a>
        </>
      }
    >
      <div className="flex flex-wrap gap-8">
        <div className="min-w-0 flex-[999_1_520px] grid gap-6 content-start">
          <Block title="Public URL" aside="Cached at the edge · 30s">
            <div className="flex flex-wrap items-center gap-3 pt-4">
              <Mono className="break-all rounded-[7px] border border-line bg-grid px-3 py-1.5 text-[13px]">{url}</Mono>
              <button type="button" className="btn btn-line btn-sm" onClick={() => copy(url)}><Icon d={I.copy} />Copy URL</button>
            </div>
            <p className="mt-2.5 text-[13px] text-muted">Anyone with this address can view component availability and verify your incident seal.</p>
          </Block>

          <Block title="Components shown" aside="Grouped via each monitor's “Show it as” field">
            {mons.data ? (
              comps.size ? (
                <ul className="divide-y divide-line pt-1">
                  {[...comps].map(([c, list]) => (
                    <li key={c} className="grid gap-x-4 gap-y-1 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
                      <span className="text-[14px] font-[610] text-ink">{c}</span>
                      <span className="text-[13.5px] text-ink-2">{list.join(", ")}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="pt-3 text-[14px] text-muted">No active monitors yet, so no components are listed on your public page.</p>
            ) : <Loading rows={2} className="pt-3" />}
          </Block>

          {can("admin") && <Subscribers />}
        </div>

        <aside className="min-w-0 flex-[1_1_300px] max-w-full lg:max-w-[350px]">
          <Label>Live Customer Preview</Label>
          {s.data ? (
            <div className="mt-2.5 sheet p-4 text-[12.5px]">
              <div className="flex items-center justify-between">
                <p className="font-[640] text-ink">{s.data.title} status</p>
                {s.data.sealed && <Mono className="text-[11px] text-up">Sealed #{s.data.sealed.seq}</Mono>}
              </div>
              {s.data.status === "operational" ? (
                <p className="mt-3 rounded-[7px] bg-up/12 px-3 py-2 font-[630] text-up ring-1 ring-inset ring-up/25">Everything is working</p>
              ) : (
                <p className="mt-3 rounded-[7px] bg-down/12 px-3 py-2 font-[630] text-down ring-1 ring-inset ring-down/30">
                  {s.data.components.filter((c) => c.status === "down").map((c) => c.name).join(", ") || "A problem"} down
                </p>
              )}
              <div className="mt-3 divide-y divide-line">
                {s.data.components.slice(0, 6).map((c) => (
                  <div key={c.name} className="py-2.5">
                    <div className="flex justify-between gap-2">
                      <span className="truncate font-[560]">{c.name}</span>
                      <Mark s={c.status === "down" ? "down" : "up"} className="text-[11px]!" />
                    </div>
                    <div className="mt-1.5"><Days small days={c.days} /></div>
                  </div>
                ))}
              </div>
            </div>
          ) : s.error ? <Problem error={s.error} className="mt-3" /> : <Loading rows={2} className="mt-3" />}
        </aside>
      </div>
    </App>
  );
}

function Subscribers() {
  const { org } = useOrg();
  const s = useLoad(`/v1/orgs/${org.slug}/subscribers`);
  const remove = useAction(async (x) => {
    if (!(await ask({ title: `Remove ${x.email}?`, body: "They stop getting updates at once. They can subscribe again from the status page.", yes: "Remove", danger: true }))) return;
    await api.del(`/v1/orgs/${org.slug}/subscribers/${x.id}`);
    toast(`${x.email} removed.`);
    s.reload();
  });
  const d = s.data;
  return (
    <Block title="Email subscribers" aside={d ? `${d.confirmed} confirmed${d.subscribers.length > d.confirmed ? ` · ${d.subscribers.length - d.confirmed} pending` : ""}` : null}>
      {d ? (
        <>
          <p className="pt-3 text-[13.5px] text-ink-2">
            {d.can_send ? "Visitors subscribe on your public status page. They receive published updates, planned maintenance, and resolution notices — never internal diagnostic details." : "Email isn't configured on this Beacon instance yet."}
          </p>
          {d.subscribers.length > 0 && (
            <ul className="mt-3 divide-y divide-line">
              {d.subscribers.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="min-w-0 break-all text-[14px]">{x.email}</span>
                  <span className="flex items-center gap-3">
                    <span className="text-[12.5px] text-muted">{x.confirmed_at ? `since ${when(x.confirmed_at)}` : "awaiting confirmation"}</span>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove.run(x)} aria-label={`Remove ${x.email}`}><Icon d={I.x} /></button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-[12.5px] text-muted">
            Sent in last 24h: {d.sent_24h}{d.waiting ? ` · ${d.waiting} queued` : ""}{d.failed ? ` · ${d.failed} failed` : ""}. Shared daily subscriber cap: {d.daily_cap}/day.
          </p>
          <Problem error={remove.error} className="mt-2" />
        </>
      ) : s.error ? <Problem error={s.error} className="mt-3" /> : <Loading rows={2} className="pt-3" />}
    </Block>
  );
}

/* ---------- Badges, JSON Feed & Embeddable Widget ---------- */

export function Embeds() {
  const { org } = useOrg();
  const summaryUrl = `${location.origin}/status/${org.slug}/summary.json`;
  const sealUrl = `${location.origin}/status/${org.slug}/seal.json`;
  const badgeUrl = `${location.origin}/status/${org.slug}/badge.svg`;
  const mdBadge = `[![status](${badgeUrl})](${location.origin}/s/${org.slug})`;
  const jsWidget = `<script type="module">
  const r = await fetch("${summaryUrl}").then(x => x.json());
  const el = document.getElementById("beacon-status");
  if (el) el.textContent = r.status === "operational" ? "● All systems operational" : "▲ Service disruption — see status";
</script>
<a id="beacon-status" href="${location.origin}/s/${org.slug}" target="_blank" rel="noopener">Checking status…</a>`;

  return (
    <App active="/embeds" hub="status" title="Badges & JSON Feeds" lead="Embed live status badges, JSON endpoints, and lightweight status pills directly inside your docs, README, or web app.">
      <div className="grid gap-6">
        <Block title="Live SVG status badge" aside={<button type="button" className="btn btn-line btn-sm" onClick={() => copy(mdBadge)}><Icon d={I.copy} />Copy Markdown</button>}>
          <div className="pt-4"><img src={`/status/${org.slug}/badge.svg`} alt="status badge" height="20" /></div>
          <pre tabIndex={0} className="mono mt-4 overflow-x-auto rounded-[8px] border border-line bg-grid p-3 text-[12.5px]">{mdBadge}</pre>
          <p className="mt-2 text-[13px] text-muted">Updates automatically with a 60-second edge cache.</p>
        </Block>

        <Block title="Drop-in footer status pill" aside={<button type="button" className="btn btn-line btn-sm" onClick={() => copy(jsWidget)}><Icon d={I.copy} />Copy HTML</button>}>
          <pre tabIndex={0} className="mono mt-4 overflow-x-auto rounded-[8px] border border-line bg-grid p-3 text-[12px] leading-[1.6]">{jsWidget}</pre>
          <p className="mt-2 text-[13px] text-muted">Zero third-party bundle: reads your public summary JSON directly.</p>
        </Block>

        <Block title="Public JSON endpoints" aside={<button type="button" className="btn btn-line btn-sm" onClick={() => copy(summaryUrl)}><Icon d={I.copy} />Copy endpoint</button>}>
          <pre tabIndex={0} className="mono mt-4 overflow-x-auto rounded-[8px] border border-line bg-grid p-3 text-[12px] leading-[1.6]">{`GET ${summaryUrl}
GET ${sealUrl}

{
  "title": "${org.name}",
  "status": "operational" | "major_outage",
  "components": [{ "name": "Checkout", "status": "up" | "down", "days": [...] }],
  "open_incidents": [...],
  "sealed": { "seq": 42, "hash": "…" }
}`}</pre>
          <p className="mt-2 text-[13px] text-muted">CORS-friendly read-only JSON cached for 30 seconds.</p>
        </Block>

        <Block
          title="RSS, Atom & Slack Channel Subscription"
          aside={<button type="button" className="btn btn-line btn-sm" onClick={() => copy(`/feed subscribe ${location.origin}/status/${org.slug}/rss.xml`)}><Icon d={I.copy} />Copy Slack command</button>}
        >
          <pre tabIndex={0} className="mono mt-4 overflow-x-auto rounded-[8px] border border-line bg-grid p-3 text-[12px] leading-[1.6]">{`# Subscribe any Slack channel directly to tamper-evident status updates:
/feed subscribe ${location.origin}/status/${org.slug}/rss.xml

# Standard XML syndication feeds:
RSS 2.0:  ${location.origin}/status/${org.slug}/rss.xml
Atom 1.0: ${location.origin}/status/${org.slug}/atom.xml`}</pre>
          <p className="mt-2 text-[13px] text-muted">Every RSS and Atom item carries its SHA-256 sequence number and seal hash prefix.</p>
        </Block>
      </div>
    </App>
  );
}
