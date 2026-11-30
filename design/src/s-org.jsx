// Reports, the team, the record of who did what, developers, billing, your account, Beacon's own health, and the emails.
import { useState } from "react";
import { audit, people, regions } from "./data";
import { App, Block, I, Icon, Label, Mark, Mono, Tabs, Toggle, Wordmark } from "./ui";

/* ---------- reports and SLAs ---------- */

export function Reports() {
  const [m, setM] = useState("October 2026");
  return (
    <App active="reports" title="Reports" lead="Uptime against what you promised, how fast incidents were answered, and the credits you owe, ready for finance."
      actions={<><button className="btn btn-line">Send monthly to finance@kolafoods.ng</button><button className="btn"><Icon d={I.down} />Download PDF</button></>}>
      <Tabs items={["October 2026", "September 2026", "Last 90 days", "This year"]} value={m} onChange={setM} />
      <div className="mt-8 flex flex-wrap gap-10">
        <Block title="Promised against delivered" aside="SLA 99.90% per component" className="min-w-0 flex-[999_1_560px]">
          <div className="scroll-x">
            <table className="stack w-full min-w-[560px] text-[14px]">
              <thead><tr className="text-left">{["Component", "Delivered", "", "Down for", "Credit owed"].map((h) => <th key={h} className="label py-3 pr-4 font-normal">{h}</th>)}</tr></thead>
              <tbody>
                {[["Storefront", 99.99, "4 min", "—"], ["Product search", 99.95, "22 min", "—"], ["Checkout", 99.82, "1 h 20 min", "10%"], ["Payments", 99.91, "40 min", "—"], ["Accounts and sign-in", 99.98, "9 min", "—"], ["Images", 100, "0", "—"]].map(([c, u, d, cr]) => (
                  <tr key={c} className="border-t border-line">
                    <td className="py-3 pr-4 font-[560]">{c}</td>
                    <td className={`py-3 pr-4 mono ${u < 99.9 ? "text-down" : ""}`}>{u.toFixed(2)}%</td>
                    <td className="py-3 pr-4 w-[34%]"><span className="relative block h-2 bg-grid"><span className={`absolute inset-y-0 left-0 ${u < 99.9 ? "bg-down" : "bg-ink"}`} style={{ width: `${Math.max(4, (u - 99.5) * 200)}%` }} /><span className="absolute -inset-y-1 w-px bg-ink-2" style={{ left: "80%" }} title="99.90% promised" /></span></td>
                    <td className="py-3 pr-4 mono text-ink-2">{d}</td>
                    <td className={`py-3 pr-4 mono ${cr !== "—" ? "text-down" : "text-muted"}`}>{cr}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[13px] text-muted">The line in each bar is the 99.90% you promised. Planned maintenance is excluded, as your contract allows. Every number links back to the checks behind it.</p>
        </Block>
        <div className="min-w-0 flex-[1_1_320px] grid gap-8 content-start">
          <Block title="Answering incidents">
            <dl className="text-[14px]">{[["Incidents", "9", "12 in September"], ["Acknowledged in", "2 min 10 s", "was 3 min 40 s"], ["Resolved in", "14 min", "was 21 min"], ["Pages at night", "6", "was 11"]].map(([k, v, w]) => <div key={k} className="grid grid-cols-[1fr_auto] gap-x-3 border-b border-line py-2.5"><dt>{k}</dt><dd className="mono text-right">{v}</dd><dd className="col-span-2 text-[12.5px] text-muted">{w}</dd></div>)}</dl>
          </Block>
          <Block title="Response time, p95 by week">
            <div className="mt-4 flex h-28 items-end gap-2" aria-label="p95 by week">
              {[310, 290, 340, 1240, 330, 300].map((v, i) => <span key={i} className={`grow ${v > 1000 ? "bg-down" : "bg-ink"}`} style={{ height: `${(v / 1240) * 100}%` }} title={`${v} ms`} />)}
            </div>
            <div className="mt-1 flex justify-between mono text-[11px] text-muted"><span>wk 40</span><span>wk 45</span></div>
          </Block>
        </div>
      </div>
    </App>
  );
}

/* ---------- team and access ---------- */

export function Team() {
  return (
    <App active="team" section="settings" sub="team" title="Team and access" lead="Who can see and change what, and how they sign in."
      actions={<button className="btn"><Icon d={I.plus} />Invite people</button>}>
      <div className="scroll-x">
        <table className="stack w-full min-w-[720px] text-[14px]">
          <thead><tr className="text-left">{["Person", "Role", "Two-step sign-in", "On call", "Last active"].map((h) => <th key={h} className="label py-3 pr-4 font-normal">{h}</th>)}</tr></thead>
          <tbody>
            {people.map((p, i) => (
              <tr key={p.id} className="border-t border-line">
                <td className="py-3 pr-4"><span className="font-[580]">{p.name}</span><span className="block text-[13px] text-muted">{p.title}</span></td>
                <td className="py-3 pr-4"><select className="field min-h-[32px]! w-auto py-1!" defaultValue={p.role} aria-label={`Role of ${p.name}`}><option>Owner</option><option>Admin</option><option>Responder</option><option>Viewer</option></select></td>
                <td className="py-3 pr-4">{i === 4 ? <Mark s="slow" word="Not set up · 2 days left" /> : <span className="text-ink-2">{i % 2 ? "Authenticator app" : "Passkey"}</span>}</td>
                <td className="py-3 pr-4 text-ink-2">{p.oncall ?? (i === 4 ? "—" : "in the rota")}</td>
                <td className="py-3 pr-4"><Mono className="text-muted">{["now", "09:58", "09:30", "yesterday", "5 Nov"][i]}</Mono></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-10 grid gap-10 lg:grid-cols-2">
        <Block title="Roles">
          <dl className="text-[14px]">{[["Owner", "Everything, including billing and deleting the organisation"], ["Admin", "Monitors, people, channels, status pages"], ["Responder", "Acknowledge, resolve, post updates, edit monitors they own"], ["Viewer", "See everything, change nothing"]].map(([r, d]) => <div key={r} className="grid grid-cols-[100px_minmax(0,1fr)] gap-3 border-b border-line py-2.5"><dt className="font-[580]">{r}</dt><dd className="text-ink-2">{d}</dd></div>)}</dl>
        </Block>
        <Block title="Signing in">
          <Toggle label="Everyone must use two-step sign-in" note="Passkeys or an authenticator app; SMS is not allowed" on />
          <Toggle label="Single sign-on with SAML" note="Okta, Microsoft Entra ID, Google Workspace" />
          <Toggle label="Add and remove people automatically (SCIM)" />
          <Toggle label="Sign people out after 12 hours" on />
        </Block>
      </div>
    </App>
  );
}

/* ---------- audit log ---------- */

export function Audit() {
  return (
    <App active="audit" section="settings" sub="audit" title="Audit log" lead="Every change anyone made, kept for a year, sealed like the incident timelines."
      actions={<button className="btn btn-line"><Icon d={I.down} />Export CSV</button>}>
      <ol className="border-t border-line">
        {audit.map((a, i) => (
          <li key={i} className="grid gap-x-6 gap-y-0.5 border-b border-line py-3 md:grid-cols-[150px_150px_minmax(0,1fr)_minmax(0,0.6fr)]">
            <Mono className="text-muted">{a.at}</Mono><span className="text-[14px] font-[580]">{a.who}</span><span className="text-[14px]">{a.what}</span><Mono className="text-muted">{a.where}</Mono>
          </li>
        ))}
      </ol>
    </App>
  );
}

/* ---------- API and developers ---------- */

export function Developers() {
  const [t, setT] = useState("API");
  return (
    <App active="developers" section="settings" sub="developers" title="API and developers" lead="Everything in Beacon has an API, so your monitors can live next to your code."
      actions={<button className="btn"><Icon d={I.plus} />New API key</button>}>
      <Block title="API keys">
        <ul>
          {[["ci-deploys", "bk_live_7f3e…", "write: changes", "2 min ago"], ["terraform", "bk_live_19ab…", "write: monitors, status pages", "yesterday"], ["grafana", "bk_live_c044…", "read: everything", "5 min ago"]].map(([n, p, s, u]) => (
            <li key={n} className="grid gap-x-6 gap-y-0.5 border-b border-line py-3 sm:grid-cols-[minmax(0,1fr)_150px_minmax(0,1.2fr)_120px_80px]">
              <span className="font-[580] text-[14px]">{n}</span><Mono className="text-ink-2">{p}</Mono><span className="text-[13.5px] text-ink-2">{s}</span><span className="text-[13px] text-muted">used {u}</span><button className="btn btn-ghost btn-sm justify-self-start sm:justify-self-end">Revoke</button>
            </li>
          ))}
        </ul>
      </Block>
      <Tabs items={["API", "Terraform", "Command line", "Events we send"]} value={t} onChange={setT} className="mt-10" />
      <pre className="mono mt-4 sheet p-4 overflow-x-auto text-[12.5px] leading-[1.7] text-ink-2">{{
        API: `curl https://api.beacon.dev/v1/monitors \\
  -H "authorization: Bearer $BEACON_KEY" \\
  -d '{ "name": "Checkout API", "url": "https://api.kolafoods.ng/v2/checkout/health",
        "every": "30s", "regions": ["LOS", "FRA", "IAD"], "confirm": 2 }'`,
        Terraform: `resource "beacon_monitor" "checkout" {
  name    = "Checkout API"
  url     = "https://api.kolafoods.ng/v2/checkout/health"
  every   = "30s"
  regions = ["LOS", "NBO", "FRA", "IAD"]
  escalation_policy = beacon_policy.checkout.id
}`,
        "Command line": `$ beacon monitors
  Checkout API      down 6m   99.82%   p95 1,240 ms
  Storefront        up        99.99%   p95   310 ms
$ beacon change "rotated Paystack secret key"
$ beacon ack INC-418`,
        "Events we send": `incident.opened      incident.acknowledged   incident.resolved
incident.updated     monitor.down            monitor.up
heartbeat.late       certificate.expiring    dependency.degraded
change.recorded      status.published        maintenance.started`,
      }[t]}</pre>
      <p className="mt-3 text-[13px] text-muted">The full reference, with every route and a try-it button, is at api.beacon.dev/docs.</p>
    </App>
  );
}

/* ---------- plan and billing ---------- */

export function Billing() {
  return (
    <App active="billing" section="settings" sub="billing" title="Plan and billing" lead="Business plan, billed monthly in naira. Change or cancel any time.">
      <div className="flex flex-wrap gap-10">
        <Block title="This month's use" aside="resets 1 Dec" className="min-w-0 flex-[999_1_520px]">
          {[["Monitors", 12, 300], ["Checks run", 2.1, 5, "M"], ["Browser journey runs", 1840, 8640], ["SMS sent", 412, 1000], ["Voice calls", 7, 100]].map(([k, v, max, unit = ""]) => (
            <div key={k} className="grid gap-1 border-b border-line py-3">
              <div className="flex justify-between text-[14px]"><span>{k}</span><Mono>{v.toLocaleString("en-US")}{unit} of {max.toLocaleString("en-US")}{unit}</Mono></div>
              <span className="block h-1.5 bg-grid"><span className="block h-full bg-ink" style={{ width: `${(v / max) * 100}%` }} /></span>
            </div>
          ))}
        </Block>
        <div className="min-w-0 flex-[1_1_320px] grid gap-8 content-start">
          <Block title="Paying">
            <p className="pt-3 text-[14px]">Card <Mono>•••• 4081</Mono> through Paystack</p>
            <p className="text-[13px] text-muted">or pay by bank transfer, invoice in NGN or USD</p>
            <div className="mt-3 flex gap-2"><button className="btn btn-line btn-sm">Change card</button><button className="btn btn-line btn-sm">Change plan</button></div>
          </Block>
          <Block title="Invoices">
            <ul className="text-[14px]">{["November 2026", "October 2026", "September 2026"].map((m, i) => <li key={m} className="flex justify-between gap-3 border-b border-line py-2.5"><span>{m}</span><span className="text-[13px] text-muted">{i ? "Paid" : "Due 1 Dec"} · <a href="#billing" className="underline">PDF</a></span></li>)}</ul>
          </Block>
        </div>
      </div>
    </App>
  );
}

/* ---------- your account ---------- */

export function Account() {
  return (
    <App active="account" section="settings" sub="account" title="Your account" lead="How Beacon reaches you, and how hard it tries.">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-2">
        <Block title="How to reach you">
          <ul>{[["Beacon app", "iPhone 15 · Pixel 8"], ["SMS", "+234 803 ••• 4417"], ["Voice call", "+234 803 ••• 4417"], ["WhatsApp", "+234 803 ••• 4417"], ["Email", "ada@kolafoods.ng"]].map(([k, v]) => <li key={k} className="flex items-center justify-between gap-3 border-b border-line py-3"><span><span className="block text-[14.5px] font-[560]">{k}</span><span className="block mono text-muted">{v}</span></span><button className="btn btn-ghost btn-sm">Send a test</button></li>)}</ul>
        </Block>
        <Block title="When you're paged">
          <dl className="text-[14px]">{[["Major", "Push and SMS at once, a call after 2 min"], ["Minor", "Push only"], ["Heartbeat late", "Push only, office hours"], ["Quiet hours", "22:00–07:00 for Minor, unless on call"]].map(([k, v]) => <div key={k} className="grid grid-cols-[120px_minmax(0,1fr)] gap-3 border-b border-line py-2.5"><dt className="font-[560]">{k}</dt><dd className="text-ink-2">{v}</dd></div>)}</dl>
          <Toggle label="Bypass Do Not Disturb for Major pages" note="On your phone, through the Beacon app" on />
        </Block>
        <Block title="Signing in">
          <ul className="text-[14px]">{[["Passkey", "this laptop, iPhone 15"], ["Authenticator app", "set up 2 Jan"], ["Password", "changed 14 Oct"]].map(([k, v]) => <li key={k} className="flex justify-between gap-3 border-b border-line py-2.5"><span className="font-[560]">{k}</span><span className="text-muted">{v}</span></li>)}</ul>
        </Block>
        <Block title="Where you're signed in">
          <ul className="text-[14px]">{[["Chrome on Windows · Lagos", "now"], ["Beacon app · iPhone 15", "10:10"], ["Safari on macOS · Abuja", "3 Nov"]].map(([k, v]) => <li key={k} className="flex justify-between gap-3 border-b border-line py-2.5"><span>{k}</span><span className="flex gap-3 text-muted">{v}<button className="underline">Sign out</button></span></li>)}</ul>
        </Block>
      </div>
    </App>
  );
}

/* ---------- who watches the watcher ---------- */

export function Watcher() {
  return (
    <div className="min-h-svh bg-paper">
      <header className="border-b border-line bg-sheet"><div className="wrap flex h-14 items-center justify-between"><a href="#home"><Wordmark /></a><span className="text-[13.5px] text-muted">Beacon's own status</span></div></header>
      <main className="wrap max-w-[980px]! pb-20">
        <h1 className="h-title mt-10 text-[34px]">Who watches the watcher</h1>
        <p className="mt-2 max-w-[640px] text-[15px] text-ink-2">Beacon is checked from outside by a separate system on a different cloud. If Beacon ever stops checking, that system texts every on-call person we serve. These numbers are live.</p>
        <dl className="mt-8 grid border border-line bg-sheet sm:grid-cols-3">
          {[["Checks running on time", "99.997%", "p95 lateness 0.4 s"], ["Alert sent after confirmation", "1.1 s median", "p95 2.3 s"], ["Duplicate alerts, all customers, 30 days", "0", "17,204 retries absorbed"]].map(([k, v, d], i) => (
            <div key={k} className={`p-4 ${i ? "border-t sm:border-t-0 sm:border-l border-line" : ""}`}><dt className="text-[13px] text-muted">{k}</dt><dd className="h-sub mt-1 text-[24px]">{v}</dd><dd className="mono text-muted">{d}</dd></div>
          ))}
        </dl>
        <Block title="Checking regions" className="mt-10">
          <ul className="grid sm:grid-cols-2">{regions.map((r) => <li key={r.code} className="flex justify-between gap-3 border-b border-line py-2.5 pr-6 text-[14px]"><span>{r.city} <Mono className="text-muted">{r.code}</Mono></span><Mark s="up" word="Checking" /></li>)}</ul>
        </Block>
      </main>
    </div>
  );
}

/* ---------- the emails Beacon sends ---------- */

function Message({ from, subject, children }) {
  return (
    <article className="sheet">
      <div className="border-b border-line p-4 text-[13px]"><p><span className="text-muted">From</span> {from}</p><p className="mt-0.5 font-[600] text-[14.5px]">{subject}</p></div>
      <div className="p-5 text-[14px] leading-[1.6]">{children}</div>
    </article>
  );
}

export function Emails() {
  return (
    <App active="channels" section="settings" sub="channels" title="What Beacon sends" lead="Every message says what happened, what Beacon knows, and one thing to do next.">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-2">
        <Message from="Beacon <alerts@beacon.dev>" subject="Down · Checkout API · confirmed from 3 regions">
          <p className="h-sub text-[20px] text-down">Checkout API is down</p>
          <p className="mt-2">503 from Lagos, Frankfurt and Virginia since 10:03 WAT.</p>
          <dl className="mt-3 border-t border-line text-[13.5px]">{[["Likely cause", "Paystack, degraded since 10:02"], ["Changed before", "Deploy a1b2c3f, 6 min earlier"], ["Affected", "Checkout, Payments"]].map(([k, v]) => <div key={k} className="grid grid-cols-[120px_1fr] border-b border-line py-1.5"><dt className="text-muted">{k}</dt><dd>{v}</dd></div>)}</dl>
          <a href="#incident" className="btn mt-4">Acknowledge</a>
        </Message>
        <Message from="Beacon <alerts@beacon.dev>" subject="Back up · Checkout API · down for 49 min">
          <p className="h-sub text-[20px]">Checkout API is back</p>
          <p className="mt-2">Passing from every region since 10:52 WAT. It was down for 49 minutes.</p>
          <p className="mt-3 text-[13.5px] text-muted">The incident is resolved. Beacon has started the postmortem with the timeline filled in.</p>
          <a href="#postmortem" className="btn btn-line mt-4">Write the postmortem</a>
        </Message>
        <Message from="Kola Foods status <status@kolafoods.ng>" subject="Investigating · Failed payments at checkout">
          <p>We're investigating failed payments at checkout. Orders can't be paid for right now; browsing and baskets work normally. Next update by 10:40.</p>
          <a href="#status-incident" className="mt-4 inline-block underline underline-offset-2">See the status page</a>
          <p className="mt-4 text-[12.5px] text-muted">You subscribed at status.kolafoods.ng. Unsubscribe in one click.</p>
        </Message>
        <Message from="Beacon <reports@beacon.dev>" subject="Your week at Kola Foods: 99.96% up, 2 incidents">
          <dl className="text-[13.5px]">{[["Uptime", "99.96%"], ["Incidents", "2, both answered in under 3 min"], ["Slowest", "Product search, p95 1,870 ms"], ["Certificate", "kolafoods.ng renews in 23 days"], ["Night pages", "Femi 2, Ada 0"]].map(([k, v]) => <div key={k} className="grid grid-cols-[110px_1fr] border-b border-line py-1.5"><dt className="text-muted">{k}</dt><dd>{v}</dd></div>)}</dl>
          <a href="#reports" className="btn btn-line mt-4">Open the report</a>
        </Message>
      </div>
    </App>
  );
}

export function NotFound() {
  return (
    <div className="min-h-svh bg-paper flex flex-col">
      <header className="border-b border-line bg-sheet"><div className="wrap flex h-14 items-center"><a href="#home"><Wordmark /></a></div></header>
      <main className="wrap grow flex flex-col justify-center py-20">
        <Label>404 · nothing here</Label>
        <h1 className="h-display mt-3 text-[56px]">This page isn't answering.</h1>
        <p className="mt-3 text-[15px] text-ink-2">We checked from 8 regions. It isn't there in any of them.</p>
        <div className="mt-6 flex gap-2"><a href="#board" className="btn">Go to the board</a><a href="#home" className="btn btn-line">Beacon home</a></div>
      </main>
    </div>
  );
}

