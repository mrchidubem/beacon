// Beacon's real database and queues, live and read-only, shown inside the World Book's Tools window (Beacon tab)
// for platform admins.
import { useEffect, useState } from "react";
import { api } from "./lib";
import { I, Icon, Label, Loading, Mono, useOrg } from "./ui";
import { peek } from "./s-book";

/** "check 7.14", opening that check in the preview window, so you stay on this page. */
const CheckLink = ({ id }) => <button type="button" onClick={() => peek({ part: `w${id.split(".")[0]}`, id: `c${id.replace(".", "-")}` })} className="underline underline-offset-2 hover:text-ink">check {id}</button>;

/** What the main tables are for, in a sentence, and the world of the book each belongs to. */
const ABOUT = {
  orgs: ["Each organisation (company) using Beacon.", "7.7"],
  users: ["Every person with a Beacon account. Passwords are stored only as argon2 hashes.", "7.19"],
  org_members: ["Who belongs to which organisation, and their role.", "7.18"],
  sessions: ["Who is signed in. Only a hash of each session's token is kept.", "7.19"],
  monitors: ["Every website, API, heartbeat, certificate or domain being watched.", "7.14"],
  monitor_regions: ["When each monitor is next due in each region; the checkers claim from here.", "7.10"],
  check_results: ["One row per check: when, from where, ok or not, how fast, the error.", "7.8"],
  uptime_days: ["Results older than 30 days, rolled up to one row per monitor per day.", "7.28"],
  incidents: ["Each outage: opened, acknowledged, resolved.", "7.9"],
  outbox: ["A queue: events to announce (an incident opened or resolved), written with the incident itself.", "15.7"],
  deliveries: ["A queue: each alert to each channel, with its state, attempts and next try.", "15.16"],
  alert_channels: ["Where alerts go: email, Slack, Discord, Telegram, webhooks. Secrets are encrypted.", "7.19"],
  seal_log: ["The sealed history: each entry chained to the one before by its hash.", "7.14"],
  subscribers: ["People following a status page by email.", "7.14"],
  subscriber_mail: ["A queue: emails waiting to go to subscribers, under a daily limit.", "15.9"],
  schema_migrations: ["Which migration files have been applied, in order.", "7.5"],
  api_keys: ["Keys for CI and scripts, stored only as hashes.", "7.19"],
};

export function Database({ data, initial }) {
  const { org } = useOrg();
  const [pick, setPick] = useState(initial ?? "monitors");
  const [rows, setRows] = useState(null);
  const t = data.tables.find((x) => x.name === pick) ?? data.tables[0];
  useEffect(() => {
    if (!t) return;
    setRows(null);
    api.get(`/v1/book-inside/${t.name}?org=${org.slug}`).then(setRows, (e) => setRows({ rows: [], note: e.message }));
  }, [t?.name, org.slug]);
  if (!t) return <p className="text-muted">No tables.</p>;
  const cols = (t.columns ?? []).map((c) => c.name);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
      <ul className="sheet max-h-[40vh] overflow-y-auto p-1.5 lg:max-h-[70vh]" aria-label="Tables">
        {data.tables.map((x) => (
          <li key={x.name}><button onClick={() => setPick(x.name)} className={`flex w-full items-baseline justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-[13px] ${x.name === t.name ? "bg-white/[0.08] font-[600] text-ink" : "text-ink-2 hover:bg-white/[0.04]"}`}><Mono>{x.name}</Mono><span className="mono text-[11px] text-muted">{x.rows.toLocaleString("en-GB")}</span></button></li>
        ))}
      </ul>
      <div className="min-w-0">
        <h2 className="h-sub text-[20px]"><Mono>{t.name}</Mono></h2>
        <p className="mt-1 text-[14px] text-ink-2">{ABOUT[t.name]?.[0] ?? "One of Beacon's tables."} <span className="text-muted">About {t.rows.toLocaleString("en-GB")} {t.rows === 1 ? "row" : "rows"}.</span>{ABOUT[t.name] && <span className="text-muted"> In the book: <CheckLink id={ABOUT[t.name][1]} />.</span>}</p>
        <Label className="mt-5">Columns</Label>
        <div className="scroll-x mt-2"><table className="w-full min-w-[460px] text-[13px]"><thead><tr className="text-left text-muted">{["Name", "Type", "Can be empty"].map((h) => <th key={h} className="label py-2 pr-4 font-normal">{h}</th>)}</tr></thead>
          <tbody>{(t.columns ?? []).map((c) => <tr key={c.name} className="border-t border-line"><td className="py-1.5 pr-4"><Mono>{c.name}</Mono>{c.secret && <span className="ml-2 text-[11px] text-warn">secret · never shown</span>}</td><td className="py-1.5 pr-4 text-ink-2">{c.type}</td><td className="py-1.5 pr-4 text-muted">{c.nullable ? "yes" : "no"}</td></tr>)}</tbody></table></div>
        {t.indexes?.length > 0 && <><Label className="mt-5">Indexes (how lookups stay fast)</Label><ul className="mt-2 grid gap-1">{t.indexes.map((i) => <li key={i} className="min-w-0"><pre className="wb-pre whitespace-pre-wrap break-all">{i}</pre></li>)}</ul></>}
        <Label className="mt-5">Newest rows from {org.name}</Label>
        {!rows ? <Loading /> : rows.note ? <p className="mt-2 text-[13.5px] text-muted">{rows.note}</p> : !rows.rows.length ? <p className="mt-2 text-[13.5px] text-muted">No rows yet for {org.name}.</p> : (
          <div className="scroll-x mt-2 rounded-[10px] border border-line"><table className="text-[12px]"><thead><tr>{cols.map((c) => <th key={c} className="label whitespace-nowrap px-3 py-2 text-left font-normal">{c}</th>)}</tr></thead>
            <tbody>{rows.rows.map((r, i) => <tr key={i} className="border-t border-line">{cols.map((c) => <td key={c} className="mono max-w-[260px] truncate whitespace-nowrap px-3 py-1.5 text-ink-2" title={typeof r[c] === "object" ? JSON.stringify(r[c]) : String(r[c] ?? "")}>{r[c] == null ? <span className="text-muted">null</span> : typeof r[c] === "object" ? JSON.stringify(r[c]) : String(r[c])}</td>)}</tr>)}</tbody></table></div>
        )}
      </div>
    </div>
  );
}

const QUEUES = [
  ["outbox", "Events to announce. A row is written in the same transaction as the incident; “sent” means it has been turned into deliveries.", "15.7"],
  ["deliveries", "Each alert to each channel. Pending ones are sent within a minute; failed ones say why in the Delivery log.", "15.16"],
  ["subscriber_mail", "Emails to status page subscribers, at most 50 a day across every page.", "15.9"],
];

export function Queues({ data, reload }) {
  const { base } = useOrg();
  const count = (q, s) => data.queues.find((x) => x.queue === q && x.status === s)?.n ?? 0;
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[14px] text-ink-2">Beacon's queues are tables in its database (not Redis), claimed with <Mono>for update skip locked</Mono>. Counts as of <Mono>{new Date(data.at).toLocaleTimeString("en-GB")}</Mono>.</p>
        <button className="btn btn-line btn-sm" onClick={reload}><Icon d={I.play} />Refresh</button>
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        {QUEUES.map(([q, about, check]) => (
          <section key={q} className="sheet p-4">
            <h3 className="mono text-[15px] font-[650] text-ink">{q}</h3>
            <p className="mt-1 text-[13px] text-ink-2">{about}</p>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
              {[["pending", "Waiting"], ["sent", "Done"], ["failed", "Failed"]].map(([s, w]) => (
                <div key={s} className="rounded-[10px] border border-line py-2"><dt className="text-[11px] text-muted">{w}</dt><dd className={`mono text-[20px] font-[650] ${s === "failed" && count(q, s) ? "text-down" : "text-ink"}`}>{q === "outbox" && s === "failed" ? "–" : count(q, s)}</dd></div>
              ))}
            </dl>
            <p className="mt-2 text-[12px] text-muted">In the book: <CheckLink id={check} />.</p>
          </section>
        ))}
      </div>
      <p className="mt-4 text-[13px] text-muted">Every attempt, with its reason: <a href={`${base}/settings/deliveries`} target="_blank" rel="noreferrer" className="underline underline-offset-2">Delivery log</a> (opens in a new tab).</p>
    </div>
  );
}
