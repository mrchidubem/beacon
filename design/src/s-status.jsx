// What customers see: the status page editor, the public page, a public incident with its sealed history, and embeds.
import { useEffect, useState } from "react";
import { components, incident } from "./data";
import { App, Block, Field, I, Icon, Label, Mark, Mono, Seal, Tabs, Toggle, Wordmark } from "./ui";

/* ---------- 90 days of uptime, one mark per day ---------- */

function Days({ seed = 1, bad = [], warn = [], today = null, small = false }) {
  return (
    <div className={`flex ${small ? "gap-px h-5" : "gap-[2px] h-8"}`} aria-hidden>
      {Array.from({ length: 90 }, (_, i) => {
        const b = bad.includes(i) || (today === "down" && i === 89);
        const w = warn.includes(i) || (today === "slow" && i === 89);
        return <span key={i} className={`grow ${b ? "bg-down" : w ? "bg-warn-mark" : "bg-up"} ${i === 89 ? "opacity-100" : "opacity-85"}`} style={{ opacity: !b && !w ? 0.78 + ((i * seed) % 7) / 40 : 1 }} />;
      })}
    </div>
  );
}

const HIST = {
  Storefront: { bad: [86], warn: [], up: "99.99" },
  "Product search": { bad: [], warn: [88, 61], up: "99.95" },
  Checkout: { bad: [86], warn: [40], up: "99.82" },
  Payments: { bad: [], warn: [12], up: "99.91" },
  "Accounts and sign-in": { bad: [], warn: [84], up: "99.98" },
  Images: { bad: [], warn: [79], up: "100.00" },
  "Order emails": { bad: [], warn: [], up: "100.00" },
};

/* ---------- the public status page ---------- */

function StatusTop() {
  return (
    <header className="border-b border-line bg-sheet">
      <div className="mx-auto flex h-16 max-w-[880px] items-center justify-between gap-4 px-4 md:px-6">
        <span className="h-sub text-[19px]">Kola Foods <span className="font-[450] text-muted">status</span></span>
        <div className="flex items-center gap-2"><a href="https://kolafoods.ng" className="hidden sm:inline text-[13.5px] text-ink-2 underline underline-offset-2">kolafoods.ng</a><button className="btn btn-sm"><Icon d={I.bell} />Get updates</button></div>
      </div>
    </header>
  );
}

function StatusFoot() {
  return (
    <footer className="mx-auto mt-14 max-w-[880px] border-t border-line px-4 py-6 md:px-6 flex flex-wrap items-center justify-between gap-3 text-[13px] text-muted">
      <span className="flex flex-wrap items-center gap-x-4 gap-y-1"><a href="#status-incident" className="underline underline-offset-2">Verify this history</a><span>RSS</span><span>Times in WAT</span><span>English · Français · Hausa</span></span>
      <span className="flex items-center gap-2">Watched by <Wordmark className="scale-90 origin-right" /></span>
    </footer>
  );
}

export function StatusPage() {
  return (
    <div className="min-h-svh bg-paper">
      <StatusTop />
      <main className="mx-auto max-w-[880px] px-4 md:px-6">
        <section className="mt-8 border border-down bg-sheet">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-down px-4 py-2.5 text-white">
            <span className="flex items-center gap-2 text-[15px] font-[600]"><span className="size-2 bg-white pulse" aria-hidden />Checkout is down</span>
            <Mono className="text-white/85">since 10:03 WAT</Mono>
          </div>
          <div className="p-4">
            <p className="text-[15.5px] leading-[1.55]">We're investigating failed payments at checkout. Orders can't be paid for right now; browsing and baskets work normally. Our payment provider is reporting problems, and we're working on it. Next update by 10:40.</p>
            <p className="mt-2 text-[13px] text-muted">Investigating · posted 10:11 WAT · <a href="#status-incident" className="underline underline-offset-2">Full timeline</a></p>
          </div>
        </section>

        <section className="mt-6 border border-line bg-sheet px-4 py-3 text-[14px]">
          <span className="font-[600]">Planned maintenance</span> <span className="text-ink-2">Sat 14 Nov, 02:00–03:00 WAT. Checkout, payments and sign-in may be unavailable for up to an hour.</span>
        </section>

        <section className="mt-10">
          <div className="flex items-end justify-between gap-4 border-b border-line pb-2"><h2 className="h-sub text-[17px]">Every part of Kola Foods</h2><span className="text-[13px] text-muted">last 90 days</span></div>
          <ul>
            {components.map((c) => (
              <li key={c.name} className="border-b border-line py-4">
                <div className="flex items-center justify-between gap-3"><span className="text-[15px] font-[560]">{c.name}</span><span className="flex items-center gap-4"><Mono className="text-muted hidden sm:inline">{HIST[c.name].up}% uptime</Mono><Mark s={c.status} word={c.status === "down" ? "Down" : c.status === "slow" ? "Slow" : "Working"} /></span></div>
                <div className="mt-2.5"><Days seed={c.name.length} bad={HIST[c.name].bad} warn={HIST[c.name].warn} today={c.status} /></div>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex justify-between mono text-[11px] text-muted"><span>9 Aug</span><span>today</span></div>
        </section>

        <section className="mt-12">
          <h2 className="h-sub border-b border-line pb-2 text-[17px]">Earlier this month</h2>
          {[["Product search slow", "Today, 09:48–10:06", "Resolved"], ["Storefront down", "3 Nov, 14:02–14:06", "Resolved"], ["Sign-in slow in Lagos", "1 Nov, 08:30–08:56", "Resolved"]].map(([t, w, s]) => (
            <a key={t} href="#status-incident" className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line py-3"><span className="text-[15px] font-[560] hover:underline">{t}</span><span className="text-[13px] text-muted">{w} · {s}</span></a>
          ))}
        </section>
        <p className="mt-6 flex items-center gap-2 text-[13px] text-muted"><Icon d={I.seal} className="size-4 text-ink" />This page's history is sealed: every update since January is chained, and anyone can check that none was changed.</p>
      </main>
      <StatusFoot />
    </div>
  );
}

/* ---------- one public incident, and the check anyone can run ---------- */

export function StatusIncident() {
  const [n, setN] = useState(0);
  const total = incident.seal.n;
  const running = n > 0 && n < total;
  useEffect(() => {
    if (!running) return;
    const t = setTimeout(() => setN((v) => Math.min(total, v + 211)), 16);
    return () => clearTimeout(t);
  }, [n, running, total]);
  return (
    <div className="min-h-svh bg-paper">
      <StatusTop />
      <main className="mx-auto max-w-[880px] px-4 md:px-6">
        <p className="mt-8 text-[13px] text-muted"><a href="#status" className="underline underline-offset-2">Kola Foods status</a> / Incident</p>
        <h1 className="h-title mt-2 text-[30px] md:text-[34px]">Failed payments at checkout</h1>
        <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px] text-ink-2"><Mark s="open" word="Investigating" /><span>Checkout and Payments · started 10:03 WAT</span></p>

        <ol className="mt-8 border-t border-line">
          {[["Investigating", "10:11 WAT", "We're investigating failed payments at checkout. Orders can't be paid for right now; browsing and baskets work normally. Our payment provider is reporting problems, and we're working on it. Next update by 10:40."], ["Detected", "10:04 WAT", "Our monitoring confirmed checkout failures from 3 regions and alerted the engineer on call."]].map(([s, t, p]) => (
            <li key={t} className="grid gap-1 border-b border-line py-5 sm:grid-cols-[150px_minmax(0,1fr)]">
              <div><p className="text-[14px] font-[600]">{s}</p><Mono className="text-muted">{t}</Mono></div>
              <p className="text-[15.5px] leading-[1.6]">{p}</p>
            </li>
          ))}
        </ol>

        <section className="mt-10 sheet p-5">
          <div className="flex flex-wrap items-center justify-between gap-3"><Label>Check this history yourself</Label><Seal /></div>
          <p className="mt-3 text-[15px] leading-[1.55]">Every update on this page is chained to the one before it, back to the first one in January. Your browser can check the whole chain now, without trusting Kola Foods or Beacon.</p>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <button className="btn" onClick={() => setN(1)} disabled={running}>{n === total ? "Check again" : running ? "Checking…" : "Verify in my browser"}</button>
            {n > 0 && (
              <div className="min-w-[240px] grow">
                <div className="h-1.5 bg-grid"><div className="h-full bg-ink" style={{ width: `${(n / total) * 100}%` }} /></div>
                <p className="mt-1.5 text-[13.5px]" role="status">{n === total ? <><span className="font-[600]">All {total.toLocaleString("en-US")} entries match.</span> Nothing has been changed since it was written.</> : <Mono className="text-muted">checked {n.toLocaleString("en-US")} of {total.toLocaleString("en-US")}</Mono>}</p>
              </div>
            )}
          </div>
        </section>
      </main>
      <StatusFoot />
    </div>
  );
}

/* ---------- the status page editor ---------- */

export function StatusPages() {
  const [t, setT] = useState("Components");
  return (
    <App active="status-pages" title="Status pages" lead="Pages your customers, staff or partners can check, all fed by the same monitors."
      actions={<><a href="#status" className="btn btn-line"><Icon d={I.out} />Open the public page</a><button className="btn"><Icon d={I.plus} />New page</button></>}>
      <div className="grid gap-px border border-line bg-line sm:grid-cols-3">
        {[["Public", "status.kolafoods.ng", "1,204 subscribers", true], ["Staff", "Private · sign in with Google", "all of Kola Foods", false], ["Partners", "Private · password", "3 delivery partners", false]].map(([n, d, s, on]) => (
          <a key={n} href="#status" className={`bg-sheet p-4 ${on ? "outline-2 outline-ink -outline-offset-2" : ""}`}><p className="text-[15px] font-[600]">{n}</p><p className="mono text-ink-2">{d}</p><p className="text-[13px] text-muted">{s}</p></a>
        ))}
      </div>
      <Tabs items={["Components", "Look", "Domain", "Who can see it", "Subscribers", "Languages"]} value={t} onChange={setT} className="mt-8" />
      <div className="mt-6 flex flex-wrap gap-10">
        <div className="min-w-0 flex-[999_1_520px]">
          {t === "Components" && (
            <ul>
              {[["Storefront", "Storefront"], ["Product search", "Product search"], ["Checkout", "Checkout API, Buy a product"], ["Payments", "Paystack webhook receiver, Paystack"], ["Accounts and sign-in", "Sign-in"], ["Images", "Images CDN"], ["Order emails", "Order email server"]].map(([c, m]) => (
                <li key={c} className="grid gap-x-4 gap-y-1 border-b border-line py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto]">
                  <span className="text-[14.5px] font-[580]">{c}</span><span className="text-[13.5px] text-ink-2">{m}</span><span className="flex gap-3 text-[13px] text-muted"><label className="flex items-center gap-1.5"><input type="checkbox" defaultChecked className="accent-ink" />uptime</label><label className="flex items-center gap-1.5"><input type="checkbox" className="accent-ink" />response time</label></span>
                </li>
              ))}
            </ul>
          )}
          {t === "Domain" && (
            <div className="grid gap-4 max-w-[560px]">
              <Field label="Your address"><input className="field field-mono" defaultValue="status.kolafoods.ng" /></Field>
              <p className="text-[14px]">Add this record where you manage kolafoods.ng:</p>
              <pre className="mono sheet p-3 text-[12.5px] overflow-x-auto">CNAME  status  pages.beacon.dev</pre>
              <Mark s="up" word="Found · certificate issued 2 Jan" />
            </div>
          )}
          {t === "Who can see it" && (
            <div className="max-w-[560px]">
              <Toggle label="Anyone with the link" on />
              <Toggle label="Only people who sign in with Google Workspace or Microsoft" />
              <Toggle label="A shared password" />
              <Toggle label="Only from these IP addresses" />
              <Toggle label="Hide it from search engines" />
            </div>
          )}
          {t === "Subscribers" && (
            <dl className="max-w-[560px]">{[["Email", "1,104"], ["SMS", "78"], ["Webhook", "12"], ["RSS readers", "about 40"], ["Slack channels", "10"]].map(([k, v]) => <div key={k} className="flex justify-between border-b border-line py-2.5 text-[14px]"><dt>{k}</dt><dd className="mono">{v}</dd></div>)}</dl>
          )}
          {(t === "Look" || t === "Languages") && (
            <div className="grid gap-4 max-w-[560px]">
              {t === "Look" ? <><Field label="Name shown"><input className="field" defaultValue="Kola Foods" /></Field><Field label="Logo"><input type="file" className="field" /></Field><Field label="Accent colour"><input className="field field-mono" defaultValue="#0f1115" /></Field><Toggle label="Show 90 days of uptime" on /><Toggle label="Show the verify link" note="Lets anyone check the sealed history" on /></> : <><Toggle label="English" on /><Toggle label="Français" on /><Toggle label="Hausa" on /><Toggle label="Yorùbá" /><Toggle label="Igbo" /><p className="text-[13px] text-muted">Beacon translates each update; a person approves it before it shows.</p></>}
            </div>
          )}
        </div>
        <aside className="min-w-0 flex-[1_1_300px] max-w-full lg:max-w-[340px]">
          <Label>Preview, as a customer sees it now</Label>
          <div className="mt-3 sheet p-3 text-[12px]">
            <p className="font-[600]">Kola Foods status</p>
            <p className="mt-2 bg-down px-2 py-1 text-white font-[600]">Checkout is down</p>
            {components.slice(0, 5).map((c) => <div key={c.name} className="mt-2"><div className="flex justify-between"><span>{c.name}</span><Mark s={c.status} className="text-[11px]!" /></div><div className="mt-1"><Days small seed={c.name.length} bad={HIST[c.name].bad} warn={HIST[c.name].warn} today={c.status} /></div></div>)}
          </div>
        </aside>
      </div>
    </App>
  );
}

/* ---------- badges, banners and embeds ---------- */

export function Embeds() {
  return (
    <App active="status-pages" title="Badges and banners" lead="Put your live status where people already look: your README, your help centre, your own checkout.">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-2">
        <Block title="Badges">
          <div className="flex flex-wrap gap-3 pt-4">
            {[["status", "Checkout down", "bg-down"], ["uptime", "99.98% · 90 days", "bg-up"], ["response", "p95 310 ms", "bg-ink"]].map(([a, b, c]) => <span key={a} className="inline-flex text-[12px] font-[560]"><span className="bg-ink-2 px-2 py-1 text-white">{a}</span><span className={`${c} px-2 py-1 text-white`}>{b}</span></span>)}
          </div>
          <pre className="mono mt-4 sheet p-3 overflow-x-auto text-[12px]">![status](https://status.kolafoods.ng/badge/checkout.svg)</pre>
        </Block>
        <Block title="A notice on your own site, only during incidents">
          <div className="mt-4 border border-line bg-sheet">
            <div className="flex items-center gap-2 bg-ink px-3 py-2 text-[13px] text-white"><span className="size-2 bg-down pulse" aria-hidden />Payments are failing right now. Browsing works. <a href="#status" className="underline ml-auto">Status</a></div>
            <div className="p-3 grid gap-1.5" aria-hidden><div className="h-2 w-1/3 bg-line" /><div className="h-2 w-2/3 bg-grid" /><div className="h-2 w-1/2 bg-grid" /></div>
          </div>
          <pre className="mono mt-4 sheet p-3 overflow-x-auto text-[12px]">{`<script src="https://status.kolafoods.ng/notice.js" defer></script>`}</pre>
          <p className="mt-2 text-[13px] text-muted">Shows only while a component you choose is down; 3 KB; never blocks your page.</p>
        </Block>
        <Block title="A widget for your help centre">
          <div className="mt-4 sheet p-4 max-w-[340px]">
            <p className="text-[14px] font-[600]">Kola Foods status</p>
            {components.slice(0, 4).map((c) => <div key={c.name} className="mt-2 flex justify-between text-[13px]"><span>{c.name}</span><Mark s={c.status} className="text-[12px]!" /></div>)}
          </div>
        </Block>
        <Block title="The status, as data">
          <pre className="mono mt-4 sheet p-3 overflow-x-auto text-[12px] leading-[1.6]">{`GET https://status.kolafoods.ng/api/v1/summary.json

{ "status": "major_outage",
  "components": [{ "name": "Checkout", "status": "major_outage" }, …],
  "sealed": { "entry": 4812, "hash": "9f3a61e0…0c21" } }`}</pre>
        </Block>
      </div>
    </App>
  );
}
