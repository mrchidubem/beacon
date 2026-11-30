// The tool window: whatever a step of the World Book talks about opens here, over the page, with its real result.
// The code (with a plain-English line by line), a command (where to type it, what you'll see), a request to Beacon
// (sent for real), a table (its columns and rows) or a queue (its live counts). Open it with openTool({ kind, … }).
import { useEffect, useMemo, useRef, useState } from "react";
import { useLoad } from "./lib";
import { I, Icon, Label, Loading, Mono, Problem, useOrg } from "./ui";
import { Database, Queues } from "./s-inside";

export const openTool = (detail) => dispatchEvent(new CustomEvent("book:tool", { detail }));

const copyText = async (t) => { try { await navigator.clipboard.writeText(t); return true; } catch { return false; } };

/** The code with the lines around it, the snippet marked, and plain English beside the lines that matter. */
function CodeView({ x }) {
  const lines = x.ctx ?? x.code.split("\n");
  const first = x.ctxFrom ?? x.from;
  const notes = x.explain ?? [];
  return (
    <div>
      <p className="mono text-[12.5px] text-muted break-all">{x.projectName} · {x.file} · lines {x.from}–{x.to}</p>
      {x.plain && <p className="mt-2 text-[14.5px] leading-[1.6] text-ink-2">{x.plain}</p>}
      <div className="mt-3 overflow-x-auto rounded-[12px] border border-line">
        <table className="w-full text-[12.5px]">
          <tbody>
            {lines.map((l, i) => {
              const n = first + i;
              const inside = n >= x.from && n <= x.to;
              const note = notes.find(([has]) => l.includes(has));
              return (
                <tr key={i} className={inside ? "bg-[#ffb35c]/[0.07]" : ""}>
                  <td className="mono w-12 select-none border-r border-line px-2 py-0.5 text-right align-top text-muted">{n}</td>
                  <td className="mono whitespace-pre px-3 py-0.5 align-top text-ink">{l || " "}</td>
                  <td className="min-w-[220px] max-w-[360px] whitespace-normal border-l border-line px-3 py-0.5 align-top text-[12.5px] leading-[1.5] text-ink-2">{note?.[1] ?? ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[12px] text-muted">The marked lines are the ones the book is talking about; the right-hand column says what each important line does, in plain English.</p>
    </div>
  );
}

/** A command: where to type it, a copy button, what right and wrong look like; a request to Beacon runs right here. */
function CommandView({ t }) {
  const [copied, setCopied] = useState(false);
  const curl = /curl\s+(?:-\w+\s+)*(https:\/\/beacon-core\.josephbeacon\.workers\.dev(\/[^\s'"]*)?)/.exec(t.type ?? "");
  return (
    <div className="grid gap-4">
      {t.what && <div><Label>What it is</Label><p className="mt-1 text-[14.5px] text-ink-2">{t.what}</p></div>}
      {t.where && <div><Label>Where you type it</Label><p className="mt-1 text-[14.5px] text-ink-2">{t.where}</p></div>}
      <div>
        <div className="flex items-center justify-between gap-2"><Label>You type</Label><button className="btn btn-line btn-sm" onClick={async () => setCopied(await copyText(t.type))}><Icon d={I.copy} />{copied ? "Copied" : "Copy"}</button></div>
        <pre className="wb-pre mt-1 whitespace-pre-wrap">{t.type}</pre>
      </div>
      {t.good && <div><Label>Right looks like</Label><pre className="wb-pre mt-1 whitespace-pre-wrap">{t.good}</pre></div>}
      {t.bad && <div><Label>Wrong looks like</Label><pre className="wb-pre mt-1 whitespace-pre-wrap">{t.bad}</pre></div>}
      {curl && <button className="btn justify-self-start" onClick={() => openTool({ kind: "request", method: "GET", path: curl[2] || "/", auto: true })}><Icon d={I.play} />Run it here and see the answer</button>}
      <p className="text-[12.5px] text-muted">A web page isn't allowed to open your computer's own command window, so copy the command and paste it where it says.{curl ? " This one is a request to Beacon, so it can also run right here." : ""}</p>
    </div>
  );
}

/** A real request from this page to Beacon, with your session, and everything that came back: what `curl -i` shows. */
export function RequestPanel({ method: m0 = "GET", path: p0 = "/v1/me", body: b0 = "", auto = false }) {
  const { org } = useOrg();
  const [method, setMethod] = useState(m0);
  const [path, setPath] = useState(p0);
  const [body, setBody] = useState(b0);
  const [got, setGot] = useState(null);
  const examples = useMemo(() => [["GET", "/v1/me"], ["GET", `/v1/orgs/${org.slug}/monitors`], ["GET", `/status/${org.slug}/summary.json`], ["GET", "/health"], ["GET", "/v1/this-does-not-exist"]], [org.slug]);
  const send = async () => {
    const t0 = performance.now();
    try {
      const r = await fetch(path, { method, credentials: "same-origin", headers: { accept: "application/json", "x-beacon": "1", ...(body && method !== "GET" ? { "content-type": "application/json" } : {}) }, body: body && method !== "GET" ? body : undefined });
      const text = await r.text();
      let pretty = text;
      try { pretty = JSON.stringify(JSON.parse(text), null, 2); } catch { /* not JSON */ }
      setGot({ status: r.status, statusText: r.statusText, ms: Math.round(performance.now() - t0), headers: [...r.headers], body: pretty.slice(0, 20000) });
    } catch (e) {
      setGot({ status: 0, ms: Math.round(performance.now() - t0), headers: [], body: String(e.message) });
    }
  };
  useEffect(() => { if (auto) send(); }, []);
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-1">{examples.map(([m, p]) => <button key={p} className="btn btn-ghost btn-sm mono text-[11.5px]" onClick={() => { setMethod(m); setPath(p); }}>{m} {p}</button>)}</div>
      <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-2">
        <select className="field" value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Method">{["GET", "POST", "PUT", "PATCH", "DELETE"].map((x) => <option key={x}>{x}</option>)}</select>
        <input className="field field-mono" value={path} onChange={(e) => setPath(e.target.value)} aria-label="Path" spellCheck={false} />
      </div>
      {method !== "GET" && <textarea className="field field-mono min-h-[70px] text-[12.5px]" placeholder='{"name": "…"}' value={body} onChange={(e) => setBody(e.target.value)} aria-label="Body" />}
      <div className="flex items-center gap-3"><button className="btn btn-sm" onClick={send} disabled={!path.startsWith("/")}><Icon d={I.send} />Send</button><span className="text-[12px] text-muted">Only Beacon's own addresses, as you. Changes are real.</span></div>
      {got && (
        <pre className="wb-pre" role="log" aria-label="Answer">
          <span className={got.status >= 400 || !got.status ? "text-down" : "text-up"}>{`HTTP ${got.status} ${got.statusText ?? ""} · ${got.ms} ms`}</span>{"\n"}
          {got.headers.map(([k, v]) => <span key={k} className="text-muted">{`${k}: ${v}\n`}</span>)}{"\n"}{got.body}
        </pre>
      )}
    </div>
  );
}

function InsideView({ kind, table }) {
  const d = useLoad("/v1/book-inside", { every: kind === "queue" ? 30_000 : 0 });
  if (!d.data) return d.error ? <Problem error={d.error} /> : <Loading />;
  return kind === "queue" ? <Queues data={d.data} reload={d.reload} /> : <Database data={d.data} initial={table} />;
}

/* ---------- the other things a world talks about ---------- */

const P = ({ children }) => <p className="text-[14.5px] leading-[1.65] text-ink-2">{children}</p>;
const Cmd = ({ children }) => {
  const [done, setDone] = useState(false);
  return <div className="flex items-start gap-2"><pre className="wb-pre min-w-0 flex-1 whitespace-pre-wrap">{children}</pre><button className="btn btn-line btn-sm shrink-0" onClick={async () => setDone(await copyText(children))}>{done ? "Copied" : "Copy"}</button></div>;
};

/** Redis: Beacon has none; how Ajo and Kyrier use theirs, Kyrier's key file, and how to look at the keys yourself. */
function RedisView({ only }) {
  return (
    <div className="grid gap-4">
      <P><b className="text-ink">Beacon</b> has no Redis. Its sessions, counters and queues live in PostgreSQL (open “The database” or “The queues”).</P>
      <P><b className="text-ink">Ajo</b> uses Redis from its Node door: rate-limit counters named <Mono>api:ip:…</Mono> (expire after a minute) and BullMQ's job queues. On Cloudflare it uses Cloudflare Queues instead.</P>
      <P><b className="text-ink">Kyrier</b> uses Upstash Redis over HTTPS: sign-up steps, one-time codes, OAuth handshakes, lockouts and idempotency locks. Every key and its expiry is named in one file: <Mono>kyrier-auth-service/src/modules/auth/stores/keys.ts</Mono>.</P>
      <div><Label>See Kyrier's keys (Upstash)</Label><ol className="mt-1 grid gap-1 text-[14px] text-ink-2"><li>1. Open console.upstash.com and sign in with Kyrier's team account.</li><li>2. Click the Redis database, then <b>Data Browser</b>: every key, its value and its time left. Read only: deleting a key signs people out.</li></ol></div>
      <div><Label>See Ajo's keys on your laptop</Label><P>The address is <Mono>REDIS_URL</Mono> in <Mono>my-world/ajo/apps/api/.env</Mono> (open it yourself; don't paste it anywhere). Then in Git Bash:</P><Cmd>{`redis-cli -u "<REDIS_URL>" --scan --pattern 'api:*' | head\nredis-cli -u "<REDIS_URL>" ttl <one-key-from-above>`}</Cmd><P>Right looks like: a list of <Mono>api:ip:…</Mono> keys, and a number of seconds left (−1 means it never expires: a bug, World 14, 14.8).</P></div>
    </div>
  );
}

/** Caching: the three places a copy can come from, and a live look at Beacon's own headers. */
function CacheView() {
  const { org } = useOrg();
  return (
    <div className="grid gap-4">
      <P>A copy of an answer can come from three places, and each one can make you see old data:</P>
      <ol className="grid gap-1 text-[14px] text-ink-2"><li><b className="text-ink">1. The browser's cache</b>, told by the <Mono>cache-control</Mono> header. Beacon's public status data says <Mono>public, max-age=30</Mono>; the World Book says <Mono>private, max-age=300</Mono>.</li><li><b className="text-ink">2. Beacon's 10-second shared copy</b> of the public status data, in each Worker's memory, for anonymous readers only (signed-in people always get it fresh).</li><li><b className="text-ink">3. Hyperdrive's query cache</b>: switched off for Beacon, because cached reads showed results a minute old.</li></ol>
      <P>Kyrier caches in Redis (open “Redis”); Ajo caches nothing between requests.</P>
      <Label>See the real headers now</Label>
      <RequestPanel method="GET" path={`/status/${org.slug}/summary.json`} auto />
    </div>
  );
}

/** Beacon's real configuration: what it's called, where it runs, what it's connected to. Secrets by name only. */
function SettingsView() {
  const d = useLoad("/v1/book/settings.json");
  if (!d.data) return d.error ? <Problem error={d.error} /> : <Loading />;
  return (
    <div className="grid gap-6">
      {d.data.map((w) => (
        <section key={w.file}>
          <h3 className="mono text-[15px] font-[650] text-ink">{w.name} <span className="font-[400] text-muted">· {w.file}</span></h3>
          <dl className="mt-2 grid gap-1 text-[13.5px]">
            {[["Account", w.account], ["Starts at", w.main], ["Runtime behaviour", w.compatibility.join(", ")], ["Timers", w.crons.join(", ") || "none"], ["Code runs first for", w.workerFirst.join("  ") || "everything"]].map(([k, v]) => <div key={k} className="grid grid-cols-[170px_minmax(0,1fr)] gap-3 border-b border-line py-1.5"><dt className="text-muted">{k}</dt><dd className="mono break-all">{v}</dd></div>)}
          </dl>
          <Label className="mt-3">Connections (bindings)</Label>
          <ul className="mt-1 grid gap-1 text-[13.5px]">{w.bindings.map(([n, what, to]) => <li key={n} className="grid grid-cols-[170px_minmax(0,1fr)] gap-3"><Mono>{n}</Mono><span className="text-ink-2">{what}{to ? <> → <Mono>{to}</Mono></> : null}</span></li>)}</ul>
          <Label className="mt-3">Plain settings (vars)</Label>
          <ul className="mt-1 grid gap-1 text-[13.5px]">{Object.entries(w.vars).map(([k, v]) => <li key={k} className="grid grid-cols-[170px_minmax(0,1fr)] gap-3"><Mono>{k}</Mono><Mono className="break-all text-ink-2">{String(v)}</Mono></li>)}</ul>
          <Label className="mt-3">Secrets (names only; values live in Cloudflare and can't be read back)</Label>
          <p className="mt-1 mono text-[13.5px] text-ink-2">{w.secrets.join("  ")}</p>
        </section>
      ))}
    </div>
  );
}

/** The regional checkers, live: which regions report, from which city, how many checks this hour. */
function CheckersView() {
  const d = useLoad("/v1/regions", { every: 15_000 });
  if (!d.data) return d.error ? <Problem error={d.error} /> : <Loading />;
  return (
    <div className="grid gap-3">
      <P>Each region is one Durable Object on Cloudflare, woken by its own alarm every 30 seconds. It claims the checks due in its region, runs them, and reports the city it really ran in. Refreshes every 15 seconds.</P>
      <table className="w-full text-[13.5px]"><thead><tr className="text-left text-muted">{["Region", "Runs in", "Last report", "Checks this hour"].map((h) => <th key={h} className="label py-2 font-normal">{h}</th>)}</tr></thead>
        <tbody>{d.data.regions.map((r) => <tr key={r.region} className="border-t border-line"><td className="py-1.5"><Mono>{r.region}</Mono></td><td><Mono>{r.colo}</Mono></td><td className="text-ink-2">{new Date(r.last_at).toLocaleTimeString("en-GB")}</td><td><Mono>{r.checks_last_hour}</Mono></td></tr>)}</tbody></table>
      <P>Their own health page (another address, so it opens in a new tab): <a className="underline" href="https://beacon-probe.josephbeacon.workers.dev/health" target="_blank" rel="noreferrer">beacon-probe…/health</a></P>
    </div>
  );
}

/** Check any address from Beacon itself: the status, how long, and each step of the connection where it can see them. */
function NetworkView() {
  const { org, can } = useOrg();
  const [url, setUrl] = useState("https://example.com");
  const [got, setGot] = useState(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const r = await fetch(`/v1/orgs/${org.slug}/monitors/test`, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", "x-beacon": "1" }, body: JSON.stringify({ name: "test", url, regions: ["AFR"] }) });
      setGot(await r.json());
    } catch (e) { setGot({ error: e.message }); } finally { setBusy(false); }
  };
  const t = got?.result?.timings;
  return (
    <div className="grid gap-3">
      <P>Beacon checks the address the way a monitor would: it looks up the name, refuses private addresses, connects, and times every step it can see (on Cloudflare, only the total).</P>
      <div className="flex flex-wrap gap-2"><input className="field field-mono min-w-0 flex-1" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Address" /><button className="btn" onClick={run} disabled={busy || !can("admin")}>{busy ? "Checking…" : "Check it"}</button></div>
      {!can("admin") && <p className="text-[12.5px] text-muted">Only admins can run a check.</p>}
      {got && (got.result ? (
        <pre className="wb-pre whitespace-pre-wrap">{`${got.result.ok ? "passed" : "failed"} · status ${got.result.statusCode ?? "none"} · ${got.result.latencyMs} ms${got.result.error ? `\n${got.result.error}` : ""}${t ? `\nDNS ${t.dns} ms · connect ${t.connect} ms · TLS ${t.tls} ms · waiting ${t.wait} ms · download ${t.download} ms` : "\n(each step's time isn't visible on Cloudflare; the Node door shows them)"}`}</pre>
      ) : <pre className="wb-pre whitespace-pre-wrap">{JSON.stringify(got, null, 2)}</pre>)}
      <P>Try <Mono>http://10.0.0.5</Mono>: Beacon refuses it, because it's a private address (World 21, 21.19).</P>
    </div>
  );
}

/** What this page keeps in your browser right now, and what it can't see. */
function StorageView() {
  const keys = (() => { try { return Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)]); } catch { return null; } })();
  return (
    <div className="grid gap-3">
      <Label>localStorage (kept on this computer until removed)</Label>
      {keys == null ? <P>This browser refuses storage (a private window, or blocked).</P> : !keys.length ? <P>Nothing stored.</P> : <ul className="grid gap-1">{keys.map(([k, v]) => <li key={k} className="grid grid-cols-[200px_minmax(0,1fr)] gap-3 text-[13.5px]"><Mono>{k}</Mono><Mono className="break-all text-ink-2">{String(v).slice(0, 200)}</Mono></li>)}</ul>}
      <Label>Cookies</Label>
      <P>Beacon's sign-in cookie (<Mono>beacon_session</Mono>) is HttpOnly: this page's own code can't read it, which is the point (World 10, 10.15). To see it: press F12 → Application → Cookies → this address.</P>
    </div>
  );
}

function LogsView() {
  return (
    <div className="grid gap-3">
      <P>Beacon's live log is on Cloudflare: every request, its outcome, and the lines Beacon writes (slow or failed requests with their reference number, browser errors, unexpected errors with their stack). A page can't open Cloudflare's log for you, so watch it from Git Bash:</P>
      <P><b className="text-ink">Where you type it:</b> Git Bash, in <Mono>C:/Users/dubicventures/my-world/beacon/apps/api</Mono>.</P>
      <Cmd>{`XDG_CONFIG_HOME="$HOME/.cf-beacon" npx wrangler tail beacon-core --format pretty`}</Cmd>
      <P>Right looks like: <Mono>GET https://beacon-core…/status/kola-foods/summary.json - Ok</Mono>. Wrong looks like: <Mono>(error) …</Mono> with the reason. Or in the browser: dash.cloudflare.com → Mrchidubem9@gmail.com's Account → Workers &amp; Pages → beacon-core → Logs.</P>
    </div>
  );
}

/* ---------- the same tools for Universal, Ajo and Kyrier ---------- */

const AJO = "https://ajo.josephokafor.workers.dev";
const KYRIER_SITE = "https://kyrier-website.kyrier-dev.workers.dev";

/** A request to any public address, sent by Beacon (a page can't call other addresses itself), private ones refused. */
function FetchPanel({ url: u0, presets = [] }) {
  const [method, setMethod] = useState("GET");
  const [url, setUrl] = useState(u0);
  const [got, setGot] = useState(null);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      const r = await fetch("/v1/book-fetch", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", "x-beacon": "1" }, body: JSON.stringify({ method, url }) });
      const j = await r.json();
      let body = j.body ?? "";
      try { body = JSON.stringify(JSON.parse(body), null, 2); } catch { /* not JSON */ }
      setGot({ ...j, body });
    } catch (e) { setGot({ status: 0, headers: {}, body: e.message }); } finally { setBusy(false); }
  };
  useEffect(() => { send(); }, []);
  return (
    <div className="grid gap-2">
      {presets.length > 0 && <div className="flex flex-wrap gap-1">{presets.map(([label, u]) => <button key={u} className="btn btn-ghost btn-sm mono text-[11.5px]" onClick={() => setUrl(u)}>{label}</button>)}</div>}
      <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-2">
        <select className="field" value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Method">{["GET", "HEAD", "POST"].map((x) => <option key={x}>{x}</option>)}</select>
        <input className="field field-mono" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Address" spellCheck={false} />
      </div>
      <div className="flex items-center gap-3"><button className="btn btn-sm" onClick={send} disabled={busy}><Icon d={I.send} />{busy ? "Sending…" : "Send"}</button><span className="text-[12px] text-muted">Sent by Beacon from Cloudflare; private and internal addresses are refused.</span></div>
      {got && <pre className="wb-pre" role="log"><span className={got.status >= 400 || !got.status ? "text-down" : "text-up"}>{`HTTP ${got.status} · ${got.ms ?? "?"} ms`}</span>{"\n"}{Object.entries(got.headers ?? {}).map(([k, v]) => <span key={k} className="text-muted">{`${k}: ${v}\n`}</span>)}{"\n"}{got.body}</pre>}
    </div>
  );
}

/** Tables read from a project's own schema files: names and columns, never rows. */
function SchemaView({ tables, note }) {
  const [pick, setPick] = useState(tables[0]?.name);
  const t = tables.find((x) => x.name === pick) ?? tables[0];
  if (!t) return <P>No tables found.</P>;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
      <ul className="sheet max-h-[40vh] overflow-y-auto p-1.5 lg:max-h-[60vh]">{tables.map((x) => <li key={x.name}><button onClick={() => setPick(x.name)} className={`w-full rounded-[8px] px-2.5 py-1.5 text-left text-[13px] ${x.name === t.name ? "bg-white/[0.08] font-[600] text-ink" : "text-ink-2"}`}><Mono>{x.name}</Mono></button></li>)}</ul>
      <div className="min-w-0">
        <h3 className="mono text-[16px] font-[650] text-ink">{t.name}</h3>
        <p className="mt-1 text-[12.5px] text-muted">From <Mono>{t.file}</Mono>. {note}</p>
        <table className="mt-3 w-full text-[13px]"><thead><tr className="text-left text-muted"><th className="label py-1.5 font-normal">Column</th><th className="label font-normal">Type and rules</th></tr></thead>
          <tbody>{t.columns.map(([n, ty]) => <tr key={n} className="border-t border-line"><td className="py-1.5 pr-4"><Mono>{n}</Mono></td><td className="text-ink-2">{ty}</td></tr>)}</tbody></table>
      </div>
    </div>
  );
}

function UniversalDatabase() {
  return (
    <div className="grid gap-3">
      <P>Every relational database (PostgreSQL, MySQL, SQL Server, SQLite) holds <b>tables</b> of <b>rows</b>; each column has a type and rules; <b>indexes</b> make lookups fast; a <b>transaction</b> makes several changes all or nothing (World 7). To look inside any PostgreSQL yourself:</P>
      <P><b className="text-ink">Where you type it:</b> Git Bash (or any terminal), with the database's address.</P>
      <Cmd>{`psql "<database address>"\n\\dt                      -- list the tables\n\\d monitors               -- one table's columns and indexes\nselect * from monitors limit 5;`}</Cmd>
      <P>Without psql: Supabase's <b>Table Editor</b>, or any database app (TablePlus, DBeaver, pgAdmin) with the same address.</P>
    </div>
  );
}

function UniversalQueue() {
  return (
    <div className="grid gap-3">
      <P>A queue holds work to do later, outside the request: add a job, a worker takes it, retries it if it fails, and gives up after a limit (World 15). The same idea in the common tools:</P>
      <Cmd>{`// BullMQ (Node + Redis)\nawait queue.add("email", { userId }, { jobId: \`email-\${userId}\`, attempts: 5 });\n\n-- PostgreSQL as a queue (Beacon's way)\nselect id from jobs where status = 'pending' order by id limit 10 for update skip locked;\n\n# Cloudflare Queues (Ajo on Workers)\nawait env.JOBS.send({ queue: "email", payload });`}</Cmd>
    </div>
  );
}

function AjoQueues({ queues }) {
  return (
    <div className="grid gap-3">
      <P><b className="text-ink">Ajo's queues:</b> {queues.map((q) => <Mono key={q}>{q} </Mono>)}</P>
      <P>On Node they're BullMQ queues in Redis: jobs Ajo adds get 5 tries, waiting 2 s, 4 s, 8 s… between them, finished ones kept a day; its scheduled jobs get 3 tries from 5 s, kept an hour; failed ones of both kept a week. On Cloudflare they're one Cloudflare Queue, <Mono>ajo-jobs</Mono>, delivered in batches of up to 10, retried up to 5 times.</P>
      <Label>See it live</Label>
      <ol className="grid gap-1 text-[14px] text-ink-2"><li>1. dash.cloudflare.com → your personal account (55944c4c…) → Storage &amp; databases → Queues → <b>ajo-jobs</b>: messages sent, delivered, retried.</li><li>2. On a laptop with Ajo running on Node: <Mono>redis-cli -u "&lt;REDIS_URL&gt;" keys 'bull:*' | head</Mono> lists BullMQ's keys.</li></ol>
      <P>A payment webhook is stored in Ajo's database first, then queued; if the queue is down, a sweep picks it up later (World 15, 15.7).</P>
    </div>
  );
}

function RawFile({ name, text }) {
  return <div className="grid gap-2"><p className="mono text-[12.5px] text-muted">{name} · checked: no secret values in it</p><pre className="wb-pre max-h-[60vh] overflow-auto whitespace-pre-wrap">{text}</pre></div>;
}

function LogsFor({ project }) {
  const rows = {
    universal: ["Every program writes lines while it runs: requests, warnings, errors with their stack. On a server they go to standard output (`docker logs <name>`, `journalctl -u <service>`); on Cloudflare to its log (`wrangler tail`); in a browser to the Console (F12).", ""],
    beacon: ["Git Bash, in `C:/Users/dubicventures/my-world/beacon/apps/api`:", 'XDG_CONFIG_HOME="$HOME/.cf-beacon" npx wrangler tail beacon-core --format pretty'],
    ajo: ["Git Bash, in `C:/Users/dubicventures/my-world/ajo/apps/api` (your personal account). Unexpected errors also go to Sentry, with the request id.", 'XDG_CONFIG_HOME="$HOME/.cf-personal" npx wrangler tail ajo --format pretty'],
    kyrier: ["Git Bash, in `kyrier-backend/kyrier-auth-service`, signed in to Kyrier's own Cloudflare account (not yours). Its logger writes JSON lines.", "npx wrangler tail kyrier-edge --format pretty"],
  }[project];
  return <div className="grid gap-3"><P>{rows[0]}</P>{rows[1] && <Cmd>{rows[1]}</Cmd>}</div>;
}

/* ---------- the practice labs: fresh, yours to change, never a real product ---------- */

/** The database lab: a real PostgreSQL in the browser, opened on Practice, Beacon, Ajo or Kyrier. */
function LabFrame({ project }) {
  const p = project === "universal" ? "practice" : project;
  return <iframe key={p} title="Practice database" src={`/lab.html?p=${p}`} className="h-[78vh] w-full rounded-[12px] border border-line bg-paper" />;
}

/** Keys a project really uses, to practise with. */
const REDIS_START = {
  universal: [["SET", "greeting", "hello"], ["SET", "visits", "0"], ["INCR", "visits"], ["SET", "code:1234", "ok", "EX", "60"]],
  beacon: [["SET", "status:kola-foods", '{"status":"operational"}', "EX", "10"]],
  ajo: [["INCR", "api:ip:102.89.34.117"], ["EXPIRE", "api:ip:102.89.34.117", "60"], ["SET", "invite-card:ip:41.58.12.9", "3", "EX", "3600"]],
  kyrier: [["SET", "signup:session:7f3a", '{"step":"verify-otp"}', "EX", "900"], ["SET", "otp:7f3a", "482913", "EX", "600"], ["SET", "idem:checkout-42", '{"state":"processing"}', "NX", "EX", "30"], ["SET", "lockout:ada@example.com", "1", "EX", "300"]],
};

/** A small Redis that lives in this page: the commands you'd type in redis-cli, the answers Redis gives. */
function RedisLab({ project }) {
  const [store] = useState(() => new Map());
  const [lines, setLines] = useState([]);
  const [cmd, setCmd] = useState("");
  const [, tick] = useState(0);
  const alive = (k) => { const e = store.get(k); if (e && e.exp && e.exp <= Date.now()) { store.delete(k); return null; } return e ?? null; };
  const exec = (parts) => {
    const [c0, k, ...rest] = parts;
    const c = (c0 ?? "").toUpperCase();
    const ttlArg = () => { const i = rest.findIndex((x) => /^EX$/i.test(x)); return i >= 0 ? Date.now() + Number(rest[i + 1]) * 1000 : null; };
    switch (c) {
      case "SET": { if (rest.some((x) => /^NX$/i.test(x)) && alive(k)) return "(nil)"; store.set(k, { v: rest[0] ?? "", exp: ttlArg() }); return "OK"; }
      case "GET": return alive(k) ? `"${alive(k).v}"` : "(nil)";
      case "DEL": return `(integer) ${store.delete(k) ? 1 : 0}`;
      case "INCR": { const e = alive(k); const n = Number(e?.v ?? 0); if (!Number.isInteger(n)) return "(error) ERR value is not an integer"; store.set(k, { v: String(n + 1), exp: e?.exp ?? null }); return `(integer) ${n + 1}`; }
      case "EXPIRE": { const e = alive(k); if (!e) return "(integer) 0"; e.exp = Date.now() + Number(rest[0]) * 1000; return "(integer) 1"; }
      case "TTL": { const e = alive(k); if (!e) return "(integer) -2"; return `(integer) ${e.exp ? Math.ceil((e.exp - Date.now()) / 1000) : -1}`; }
      case "EXISTS": return `(integer) ${alive(k) ? 1 : 0}`;
      case "KEYS": case "SCAN": { const pat = new RegExp(`^${(c === "SCAN" ? rest[1] : k ?? "*").replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`); return [...store.keys()].filter((x) => alive(x) && pat.test(x)).map((x, i) => `${i + 1}) "${x}"`).join("\n") || "(empty array)"; }
      case "FLUSHALL": store.clear(); return "OK";
      default: return `(error) This practice Redis knows SET (with EX and NX), GET, DEL, INCR, EXPIRE, TTL, EXISTS, KEYS, SCAN and FLUSHALL.`;
    }
  };
  const split = (s) => [...s.matchAll(/'([^']*)'|"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);
  const runLine = (s) => { const answer = exec(split(s)); setLines((l) => [...l, [s, answer]]); };
  const started = useRef(false);
  useEffect(() => { if (!started.current) { started.current = true; for (const p of REDIS_START[project] ?? []) runLine(p.map((x) => (/\s|[{"]/.test(x) ? `'${x}'` : x)).join(" ")); } const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t); }, []);
  const keys = [...store.keys()].filter((k) => alive(k));
  return (
    <div className="grid gap-3">
      <P>A practice Redis in this page: type a command and press Enter, exactly as in <Mono>redis-cli</Mono>. Keys with an expiry count down live. {project === "universal" ? "" : `It starts with keys shaped like ${project === "beacon" ? "the ones Beacon would use if it had Redis" : `${project === "ajo" ? "Ajo's" : "Kyrier's"} real keys`}.`}</P>
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_260px]">
        <div className="rounded-[12px] border border-line bg-black/30 p-3">
          <pre className="mono max-h-[40vh] overflow-auto whitespace-pre-wrap text-[12.5px]">{lines.map(([q, a], i) => <span key={i}><span className="text-muted">redis&gt; </span>{q}{"\n"}<span className={a.startsWith("(error)") ? "text-down" : "text-ink"}>{a}</span>{"\n"}</span>)}</pre>
          <div className="mt-2 flex gap-2"><span className="mono pt-1.5 text-[12.5px] text-muted">redis&gt;</span><input autoFocus className="field field-mono flex-1 py-1 text-[12.5px]" value={cmd} onChange={(e) => setCmd(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && cmd.trim()) { runLine(cmd.trim()); setCmd(""); } }} placeholder="GET greeting" aria-label="Redis command" /></div>
        </div>
        <div className="rounded-[12px] border border-line p-3"><Label>Keys now</Label><ul className="mt-1 grid gap-1 text-[12px]">{keys.map((k) => { const e = alive(k); return <li key={k} className="mono flex justify-between gap-2"><span className="truncate">{k}</span><span className="text-muted">{e?.exp ? `${Math.ceil((e.exp - Date.now()) / 1000)} s` : "no expiry"}</span></li>; })}{!keys.length && <li className="text-muted">none</li>}</ul></div>
      </div>
    </div>
  );
}

/** A practice queue: add jobs, let a worker take them, make one fail, and watch it retry with growing waits and give up. */
function QueueLab({ project }) {
  const names = { universal: ["send-email", "resize-image"], beacon: ["deliver alert", "send subscriber email"], ajo: ["paystack-events", "email", "payouts"], kyrier: ["send-email"] }[project] ?? ["job"];
  const [jobs, setJobs] = useState([]);
  const [failNext, setFailNext] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [log, setLog] = useState([]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, []);
  const say = (s) => setLog((l) => [`${new Date().toLocaleTimeString("en-GB")} ${s}`, ...l].slice(0, 40));
  const add = (name) => { const id = jobs.length + 1; setJobs((j) => [...j, { id, name, status: "waiting", attempts: 0, due: Date.now() }]); say(`added job #${id} (${name})`); };
  const work = () => {
    const due = jobs.find((j) => j.status === "waiting" && j.due <= Date.now());
    if (!due) return say("worker: nothing is due yet");
    const attempts = due.attempts + 1;
    if (failNext) {
      const wait = 2 ** attempts;
      const gaveUp = attempts >= 5;
      setJobs((j) => j.map((x) => (x.id === due.id ? { ...x, attempts, status: gaveUp ? "failed" : "waiting", due: Date.now() + wait * 1000, error: "provider answered 503" } : x)));
      say(gaveUp ? `job #${due.id} failed 5 times: given up, kept with its reason` : `job #${due.id} failed (try ${attempts}); next try in ${wait} s`);
    } else {
      setJobs((j) => j.map((x) => (x.id === due.id ? { ...x, attempts, status: "done" } : x)));
      say(`job #${due.id} done on try ${attempts}`);
    }
  };
  return (
    <div className="grid gap-3">
      <P>A practice queue. Add jobs, press <b>Run the worker</b> to take the next due one. Switch on “the next tries fail” to see a job retried with waits that double (2, 4, 8, 16 s) and given up after 5 tries, {project === "ajo" ? "the same rule Ajo's BullMQ uses for the jobs it adds (its scheduled jobs get 3 tries from 5 s; Cloudflare Queues retries up to 5 times)" : project === "beacon" ? "the shape of Beacon's own delivery retries" : "a common rule; each real queue sets its own numbers"}.</P>
      <div className="flex flex-wrap items-center gap-2">
        {names.map((n) => <button key={n} className="btn btn-line btn-sm" onClick={() => add(n)}><Icon d={I.plus} />Add “{n}”</button>)}
        <button className="btn btn-sm" onClick={work}><Icon d={I.play} />Run the worker</button>
        <label className="flex items-center gap-2 text-[13px] text-ink-2"><input type="checkbox" checked={failNext} onChange={(e) => setFailNext(e.target.checked)} />the next tries fail</label>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <table className="w-full text-[12.5px]"><thead><tr className="text-left text-muted">{["Job", "State", "Tries", "Next try"].map((h) => <th key={h} className="label py-1 font-normal">{h}</th>)}</tr></thead>
          <tbody>{jobs.map((j) => <tr key={j.id} className="border-t border-line"><td className="py-1">#{j.id} {j.name}</td><td className={j.status === "failed" ? "text-down" : j.status === "done" ? "text-up" : "text-ink"}>{j.status}</td><td className="mono">{j.attempts}</td><td className="mono text-muted">{j.status === "waiting" ? (j.due <= now ? "now" : `${Math.ceil((j.due - now) / 1000)} s`) : "—"}</td></tr>)}</tbody></table>
        <pre className="wb-pre max-h-[30vh] overflow-auto whitespace-pre-wrap text-[12px]">{log.join("\n") || "Nothing yet."}</pre>
      </div>
    </div>
  );
}

/** Which version of a tool to show: Universal, Beacon, Ajo or Kyrier. */
function ForProject({ kind, project, data }) {
  const p = data;
  if (kind === "request") return project === "beacon" ? <RequestPanel /> : project === "ajo" ? <FetchPanel url={`${AJO}/health/ready`} presets={[["health/ready", `${AJO}/health/ready`], ["health/live", `${AJO}/health/live`], ["openapi.json", `${AJO}/openapi.json`], ["home", AJO]]} /> : project === "kyrier" ? <><P>Kyrier's API only answers its own frontend (it needs the frontend's key), so from here you can reach its public website:</P><FetchPanel url={KYRIER_SITE} /></> : <FetchPanel url="https://example.com" presets={[["example.com", "https://example.com"], ["a 404", "https://example.com/nothing-here"], ["a private address", "http://10.0.0.5/"]]} />;
  if (kind === "table") return <LabFrame project={project} />;
  if (kind === "table-real") return project === "beacon" ? <InsideView kind="table" /> : project === "universal" ? <UniversalDatabase /> : !p ? <Loading /> : <SchemaView tables={p[project].tables} note={project === "ajo" ? "Ajo's live database isn't Beacon's to read, so this shows its tables as its migrations create them, without rows." : "Kyrier's live database isn't Beacon's to read, so this shows its tables as its Drizzle schema defines them, without rows."} />;
  if (kind === "queue") return <div className="grid gap-6"><QueueLab key={project} project={project} /><div className="border-t border-line pt-4"><Label>{project === "universal" ? "How queues work" : `${project[0].toUpperCase()}${project.slice(1)}'s real queues`}</Label><div className="mt-2"><ForProject kind="queue-real" project={project} data={data} /></div></div></div>;
  if (kind === "queue-real") return project === "beacon" ? <InsideView kind="queue" /> : project === "universal" ? <UniversalQueue /> : project === "ajo" ? (p ? <AjoQueues queues={p.ajo.queues} /> : <Loading />) : <P>Kyrier's auth service has no queue: its emails are sent while the request waits, with retries inside the send. Expect a queue (Cloudflare Queues or BullMQ) the day sending moves out of the request (World 15).</P>;
  if (kind === "redis") return <div className="grid gap-6"><RedisLab key={project} project={project} /><div className="border-t border-line pt-4"><Label>{project === "universal" ? "How Redis works" : "The real setup"}</Label><div className="mt-2"><ForProject kind="redis-real" project={project} data={data} /></div></div></div>;
  if (kind === "redis-real") return project === "universal" ? <div className="grid gap-3"><P>Redis keeps small values under exact keys, in memory, often with an expiry: sessions, counters, locks, caches (World 14). The basic commands:</P><Cmd>{`SET key value EX 60   # store for 60 seconds\nGET key\nTTL key               # seconds left (-1 never, -2 gone)\nINCR counter          # atomic +1\nSCAN 0 MATCH 'api:*'  # look around safely`}</Cmd></div> : <RedisView only={project} />;
  if (kind === "cache") return project === "beacon" ? <CacheView /> : project === "ajo" ? <div className="grid gap-3"><P>Ajo keeps nothing between requests in a cache; what a browser may keep is said by each answer's <Mono>cache-control</Mono> header. See Ajo's own:</P><FetchPanel url={`${AJO}/health/live`} /></div> : project === "kyrier" ? <P>Kyrier's “cache” is Upstash Redis: one-time codes, sign-up steps, idempotency answers (a repeated request gets the stored answer instead of running twice), each with its own expiry (World 14). Open Redis → Kyrier.</P> : <P>A cache keeps a copy so the next answer is faster: in the browser (<Mono>cache-control</Mono>), at the edge (a CDN), in memory (a Map), or in Redis. The cost is always the same: the copy can be old. Decide how old is acceptable, and who may see it (World 11, 11.16; World 17, 17.7).</P>;
  if (kind === "settings") return project === "beacon" ? <SettingsView /> : project === "universal" ? <P>Settings a program reads when it starts: where the database is, which email service, which features are on. Plain ones can live in a file; secrets never do (World 2). On Cloudflare they're in the wrangler file and in secrets; on a server, in environment variables.</P> : !p ? <Loading /> : <RawFile name={p[project].settingsFile} text={p[project].settings} />;
  if (kind === "logs") return <LogsFor project={project} />;
  if (kind === "checkers") return project === "beacon" ? <CheckersView /> : <P>{project === "universal" ? "A checker is a program that visits an address on a schedule, from somewhere else, and reports what it saw: the only way to know a site is down when nobody is looking." : `${project === "ajo" ? "Ajo" : "Kyrier"} has no checkers of its own. Beacon could watch it from outside (it can't today: Workers on one Cloudflare account can't fetch each other's addresses, which is why Beacon's demo watches example.com).`}</P>;
  return null;
}

const SWITCHABLE = new Set(["request", "table", "queue", "redis", "cache", "settings", "logs", "checkers"]);

const TITLES = { code: "The code", command: "The command", request: "Make a request", table: "The database", queue: "The queues", where: "Where to find it", redis: "Redis", cache: "Caching", settings: "The settings", checkers: "The regional checkers", network: "A network check", storage: "Your browser's storage", logs: "The live log" };

/** Every tool, from one menu, at any time. */
export function ToolsMenu() {
  const [open, setOpen] = useState(false);
  const items = [["table", "The database"], ["queue", "The queues"], ["redis", "Redis"], ["cache", "Caching"], ["request", "Make a request"], ["network", "A network check"], ["checkers", "The regional checkers"], ["settings", "The settings"], ["logs", "The live log"], ["storage", "Your browser's storage"]];
  return (
    <div className="fixed bottom-[76px] right-5 z-30 md:bottom-5 md:right-[150px] xl:right-[440px]">
      {open && <ul className="sheet absolute bottom-12 right-0 w-[230px] p-1.5 shadow-2xl">{items.map(([kind, name]) => <li key={kind}><button className="w-full rounded-[8px] px-3 py-1.5 text-left text-[13.5px] hover:bg-white/[0.06]" onClick={() => { setOpen(false); openTool({ kind }); }}>{name}</button></li>)}</ul>}
      <button className="btn btn-line bg-sheet text-ink shadow-lg" onClick={() => setOpen((o) => !o)} aria-expanded={open}><Icon d={I.grid} />Tools</button>
    </div>
  );
}

const PROJECTS = [["universal", "Universal"], ["beacon", "Beacon"], ["ajo", "Ajo"], ["kyrier", "Kyrier"]];

/** The window itself: one at a time, over the page; Esc or the cross closes it. Tools that differ by project carry a
 *  switch for Universal, Beacon, Ajo and Kyrier, starting on the project whose button opened it. */
export function ToolWindow() {
  const [t, setT] = useState(null);
  const [project, setProject] = useState("universal");
  const projects = useLoad(t && SWITCHABLE.has(t.kind) ? "/v1/book/projects.json" : null);
  useEffect(() => {
    const on = (e) => { setT(e.detail); setProject(e.detail.project ?? (e.detail.kind === "table" || e.detail.kind === "redis" || e.detail.kind === "queue" ? "universal" : "beacon")); };
    addEventListener("book:tool", on);
    return () => removeEventListener("book:tool", on);
  }, []);
  useEffect(() => {
    if (!t) return;
    const key = (e) => { if (e.key === "Escape") setT(null); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [t]);
  if (!t) return null;
  const switchable = SWITCHABLE.has(t.kind);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/55 px-3 py-6 backdrop-blur-[2px] md:py-10" onClick={() => setT(null)}>
      <div role="dialog" aria-modal="true" aria-label={TITLES[t.kind]} className="sheet rise w-full max-w-[1100px] p-5 md:p-7" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
          <span className="text-[13px] font-[650] text-ink">{TITLES[t.kind]}{t.title ? <span className="font-[450] text-muted"> · {t.title}</span> : null}</span>
          <div className="flex items-center gap-2">
            {switchable && <div role="tablist" aria-label="For" className="flex rounded-[10px] border border-line p-0.5 text-[12.5px]">{PROJECTS.map(([k, name]) => <button key={k} role="tab" aria-selected={project === k} onClick={() => setProject(k)} className={`rounded-[8px] px-2.5 py-1 ${project === k ? "bg-white/[0.09] font-[650] text-ink" : "text-muted hover:text-ink"}`}>{name}</button>)}</div>}
            <button className="btn btn-ghost btn-sm" onClick={() => setT(null)} aria-label="Close"><Icon d={I.x} /></button>
          </div>
        </div>
        {t.kind === "code" ? <CodeView x={t.x} />
          : t.kind === "command" ? <CommandView t={t.tool} />
          : t.kind === "request" && t.path ? <RequestPanel key={t.path} method={t.method} path={t.path} body={t.body} auto={t.auto} />
          : switchable ? <ForProject key={`${t.kind}-${project}`} kind={t.kind} project={project} data={projects.data} />
          : t.kind === "network" ? <NetworkView />
          : t.kind === "storage" ? <StorageView />
          : <div className="grid gap-2 text-[14.5px] leading-[1.65] text-ink-2">{(t.steps ?? []).map((s, i) => <p key={i}><Mono className="text-muted">{i + 1}.</Mono> {s}</p>)}</div>}
      </div>
    </div>
  );
}
