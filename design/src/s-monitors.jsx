// The Board and everything about monitors: one monitor, adding one, journeys, heartbeats, dependencies, what changed.
import { useState } from "react";
import { changes, dependencies, heartbeats, incident, kinds, monitors, regions } from "./data";
import { App, Block, Field, I, Icon, Label, Mark, Mono, RegionMap, Regions, Tabs, Toggle, Trace, Waterfall } from "./ui";

const groups = ["Checkout", "Storefront", "Payments", "Accounts", "Edge", "Internal"];

function MonitorRow({ m }) {
  return (
    <a href={m.id === "journey" ? "#journey" : "#monitor"} className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2 border-b border-line px-1 py-3 md:grid-cols-[88px_minmax(0,1.4fr)_minmax(150px,1fr)_70px_74px_56px] hover:bg-paper">
      <span className="order-2 md:order-none justify-self-end md:justify-self-start"><Mark s={m.status} word={m.status === "down" ? `Down ${m.since}` : undefined} /></span>
      <span className="order-1 md:order-none min-w-0">
        <span className="block truncate text-[15px] font-[580]">{m.name}</span>
        <span className="block truncate mono text-muted">{kinds[m.kind]} · {m.target}</span>
      </span>
      <span className="order-3 col-span-2 md:col-span-1 md:order-none"><Trace seed={m.seed} out={m.out} height={30} base={m.status === "slow" ? 900 : 220} ink={m.status === "paused" ? "#a3a8af" : "#0f1115"} /></span>
      <span className="order-4 md:order-none mono text-[13px]"><span className="md:hidden text-muted">30 days </span>{m.uptime}{m.uptime !== "—" && "%"}</span>
      <span className={`order-5 md:order-none mono text-[13px] md:text-right ${m.status === "slow" || m.status === "down" ? "text-down" : ""}`}><span className="md:hidden text-muted">p95 </span>{m.p95}{/^[\d,]+$/.test(m.p95) && " ms"}</span>
      <span className="hidden md:block mono text-[13px] text-right text-muted">{m.every}</span>
    </a>
  );
}

function NowPanel() {
  const [ack, setAck] = useState(false);
  return (
    <aside className="grid gap-8 content-start">
      <section className="sheet border-t-2 border-t-down">
        <div className="p-4 pb-3">
          <div className="flex items-center justify-between gap-3"><Label className="text-down!">Open incident · {incident.id}</Label><Mono className="text-muted">{incident.for}</Mono></div>
          <h2 className="h-sub mt-2 text-[19px]">{incident.title}</h2>
          <p className="mt-1 text-[13px] text-muted">{incident.severity} · {ack ? "acknowledged by Ada Obi just now" : "not acknowledged · calls Ada at 10:09"}</p>
        </div>
        <dl className="grid text-[13.5px]">
          {[
            ["Real?", "Confirmed from 3 regions"],
            ["Us or them?", "Likely Paystack, degraded since 10:02"],
            ["What changed?", "Deploy a1b2c3f, 6 min before"],
            ["Who is affected?", "Checkout and Payments, all regions"],
            ["Customers told?", "Update drafted, not published"],
          ].map(([k, v]) => (
            <div key={k} className="grid grid-cols-[112px_minmax(0,1fr)] gap-3 border-t border-line px-4 py-2"><dt className="text-muted">{k}</dt><dd className="font-[540]">{v}</dd></div>
          ))}
        </dl>
        <div className="flex gap-2 border-t border-line p-3">
          <button className={`btn btn-sm grow ${ack ? "btn-line" : ""}`} onClick={() => setAck(true)} disabled={ack}>{ack ? "Acknowledged" : "Acknowledge"}</button>
          <a href="#incident" className="btn btn-line btn-sm grow">Open the evidence</a>
        </div>
      </section>

      <Block title="On call now" aside={<a href="#oncall" className="underline underline-offset-2">Schedule</a>}>
        <ul className="text-[14px]">
          <li className="flex justify-between gap-3 border-b border-line py-2.5"><span><span className="font-[580]">Ada Obi</span> <span className="text-muted">primary</span></span><Mono className="text-muted">until 18:00</Mono></li>
          <li className="flex justify-between gap-3 border-b border-line py-2.5"><span><span className="font-[580]">Femi Adeyemi</span> <span className="text-muted">secondary</span></span><Mono className="text-muted">until 18:00</Mono></li>
        </ul>
      </Block>

      <Block title="Services we depend on" aside={<a href="#dependencies" className="underline underline-offset-2">All 5</a>}>
        <ul className="text-[14px]">
          {dependencies.slice(0, 4).map((d) => (
            <li key={d.name} className="flex items-center justify-between gap-3 border-b border-line py-2.5"><span className="truncate">{d.name.split(" · ")[0]}</span><Mark s={d.status} /></li>
          ))}
        </ul>
      </Block>

      <Block title="What changed today" aside={<a href="#changes" className="underline underline-offset-2">All changes</a>}>
        <ul className="text-[13.5px]">
          {changes.slice(0, 3).map((c) => (
            <li key={c.ref} className="grid grid-cols-[48px_minmax(0,1fr)] gap-3 border-b border-line py-2.5">
              <Mono className="text-muted">{c.at}</Mono>
              <span><span className="font-[560]">{c.kind}</span> · {c.what}{c.near && <span className="block text-down text-[12.5px]">6 min before the incident</span>}</span>
            </li>
          ))}
        </ul>
      </Block>
    </aside>
  );
}

export function Board() {
  const [tab, setTab] = useState("All 12");
  const shown = monitors.filter((m) => tab.startsWith("All") || (tab.startsWith("Failing") && m.status === "down") || (tab.startsWith("Slow") && m.status === "slow") || (tab.startsWith("Paused") && m.status === "paused"));
  return (
    <App active="board" section="board" title="1 incident open. 9 of 12 monitors answering well."
      lead="Checked 1,920 times in the last hour from 8 regions. The last check finished 4 seconds ago."
      actions={<><a href="#new-monitor" className="btn"><Icon d={I.plus} />New monitor</a></>}>
      <div className="flex flex-wrap gap-x-10 gap-y-10">
        <div className="min-w-0 flex-[999_1_640px]">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <Tabs items={["All 12", "Failing 2", "Slow 1", "Paused 1"]} value={tab} onChange={setTab} className="grow" />
            <input className="field max-w-[240px] min-h-[34px]! text-[13px]" placeholder="Filter by name, URL or tag" aria-label="Filter monitors" />
          </div>
          <div className="hidden md:grid grid-cols-[88px_minmax(0,1.4fr)_minmax(150px,1fr)_70px_74px_56px] gap-x-6 px-1 pt-4 pb-2 border-b border-line">
            <Label>State</Label><Label>Monitor</Label><Label>Last 24 hours</Label><Label>30 days</Label><Label className="text-right">p95</Label><Label className="text-right">Every</Label>
          </div>
          {groups.map((g) => {
            const rows = shown.filter((m) => m.group === g);
            if (!rows.length) return null;
            return (
              <div key={g}>
                <p className="pt-5 pb-1 text-[12.5px] font-[600] text-muted">{g}</p>
                {rows.map((m) => <MonitorRow key={m.id} m={m} />)}
              </div>
            );
          })}
        </div>
        <div className="min-w-0 flex-[1_1_330px] max-w-full xl:max-w-[380px]"><NowPanel /></div>
      </div>
    </App>
  );
}

/* ---------- one monitor ---------- */

export function Monitor() {
  const [span, setSpan] = useState("24 hours");
  return (
    <App active="board" section="board" sub="board">
      <div className="pt-6 pb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-0">
          <p className="text-[13px] text-muted"><a href="#board" className="underline underline-offset-2">Monitors</a> / Checkout</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1"><h1 className="h-title text-[34px]">Checkout API</h1><Mark s="down" word="Down for 6 min" /></div>
          <p className="mt-1 mono text-ink-2 break-all">GET https://api.kolafoods.ng/v2/checkout/health</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-line"><Icon d={I.play} />Check now</button>
          <button className="btn btn-line"><Icon d={I.pause} />Pause</button>
          <button className="btn btn-line">Edit</button>
          <a href="#incident" className="btn btn-red">Open incident {incident.id}</a>
        </div>
      </div>

      <dl className="flex flex-wrap border-y border-line text-[14px]">
        {[["Uptime, 30 days", "99.82%"], ["Median", "212 ms"], ["p95", "1,240 ms"], ["Checks today", "2,880"], ["Incidents, 30 days", "3"], ["Next check", "in 12 s"]].map(([k, v], i) => (
          <div key={k} className={`grow basis-[150px] px-4 py-3 ${i ? "border-l border-line" : ""}`}><dt className="text-[12.5px] text-muted">{k}</dt><dd className="mono text-[17px] mt-0.5">{v}</dd></div>
        ))}
      </dl>

      <section className="mt-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="h-sub text-[16px]">Response time</h2>
          <Tabs items={["1 hour", "24 hours", "7 days", "30 days", "90 days"]} value={span} onChange={setSpan} />
        </div>
        <Trace seed={11} out={[[0.86, 1, "down"]]} height={180} axis className="mt-4 border border-line" />
        <div className="mt-9 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
          {regions.map((r, i) => (
            <div key={r.code}>
              <div className="flex justify-between text-[13px]"><span>{r.city}</span><Mono className={["LOS", "FRA", "IAD", "LHR", "JNB", "NBO", "GRU", "SIN"].includes(r.code) ? "text-down" : ""}>503</Mono></div>
              <Trace seed={20 + i} out={[[0.86, 1, "down"]]} height={34} className="mt-1 border border-line" />
            </div>
          ))}
        </div>
      </section>

      <div className="mt-12 flex flex-wrap gap-10">
        <Block title="The last check, in full" aside="Lagos · 10:09:41 · failed" className="min-w-0 flex-[3_1_520px]">
          <div className="grid gap-6 pt-4 lg:grid-cols-2">
            <div className="min-w-0">
              <Label>Request</Label>
              <pre className="mono mt-2 whitespace-pre-wrap break-all text-[12.5px] leading-[1.6] text-ink-2">{`GET /v2/checkout/health HTTP/2
host: api.kolafoods.ng
user-agent: Beacon/1.0 (+check 7f3e)
accept: application/json`}</pre>
              <Label className="mt-5">Response</Label>
              <pre className="mono mt-2 whitespace-pre-wrap break-all text-[12.5px] leading-[1.6] text-ink-2">{`HTTP/2 503
`}<span className="text-down">{`retry-after: 30`}</span>{`
x-upstream: paystack
content-type: application/json

{"ok":false,"error":"payment provider timeout"}`}</pre>
            </div>
            <div className="min-w-0">
              <Label>Where the time went</Label>
              <Waterfall className="mt-3" total="1,204 ms" rows={[["DNS", 18], ["Connect", 42], ["TLS", 61], ["Waiting", 1061, true], ["Download", 22]]} />
              <Label className="mt-6">What it checks</Label>
              <ul className="mt-2 text-[14px]">
                {[["Status is 200", false, "got 503"], ["Body has \"ok\": true", false, "got false"], ["Answers in under 2,000 ms", true, "1,204 ms"], ["Certificate valid for 14 days or more", true, "23 days"]].map(([t, ok, got]) => (
                  <li key={t} className="flex items-center justify-between gap-3 border-b border-line py-2"><span className="flex items-center gap-2"><Icon d={ok ? I.check : I.x} className={`size-4 ${ok ? "" : "text-down"}`} />{t}</span><Mono className={ok ? "text-muted" : "text-down"}>{got}</Mono></li>
                ))}
              </ul>
            </div>
          </div>
        </Block>
        <div className="min-w-0 flex-[2_1_320px] grid gap-8 content-start">
          <Block title="Regions" aside="8 of 8 failing">
            <RegionMap fail={["LOS", "NBO", "JNB", "LHR", "FRA", "IAD", "GRU", "SIN"]} className="mt-4 border border-line" />
          </Block>
          <Block title="How it runs">
            <dl className="text-[14px]">
              {[["Every", "30 seconds, from 8 regions"], ["Opens an incident", "after 3 failures, when 2 regions agree"], ["Resolves", "after 2 passes in a row"], ["Escalation", "Checkout: Ada, then a call, then Femi"], ["Status page", "Checkout component"], ["Depends on", "Paystack, AWS eu-west-1, Google Maps"], ["Tags", "checkout · payments · tier-1"]].map(([k, v]) => (
                <div key={k} className="grid grid-cols-[140px_minmax(0,1fr)] gap-3 border-b border-line py-2"><dt className="text-muted">{k}</dt><dd>{v}</dd></div>
              ))}
            </dl>
          </Block>
        </div>
      </div>
    </App>
  );
}

/* ---------- adding a monitor ---------- */

const TYPES = [
  ["http", "Website or API", "Any URL: status, response time, headers and the body you expect."],
  ["keyword", "Page content", "A page must contain, or must not contain, certain words."],
  ["api", "Multi-step API", "Sign in, use the token, place a test order: requests in sequence."],
  ["browser", "Browser journey", "A real browser clicks through your site, step by step, with screenshots."],
  ["heartbeat", "Heartbeat", "Your scheduled job pings Beacon. A missing ping is an alert."],
  ["tcp", "Port", "A database, mail server or any service listening on a port."],
  ["ping", "Ping", "Is the machine reachable at all, and how far away."],
  ["dns", "DNS record", "The records your domain answers with, from many resolvers."],
  ["ssl", "TLS certificate", "Warns before a certificate expires or changes unexpectedly."],
  ["domain", "Domain expiry", "Warns weeks before your domain registration runs out."],
  ["dependency", "A service you depend on", "Paystack, Stripe, AWS, Cloudflare and 200 more."],
];

export function NewMonitor() {
  const [type, setType] = useState("http");
  const [tested, setTested] = useState(false);
  return (
    <App active="board" section="board" sub="board" title="New monitor" lead="Pick what to watch. You can test it before you save it.">
      <div className="flex flex-wrap gap-10">
        <fieldset className="min-w-0 flex-[1_1_300px] max-w-full lg:max-w-[360px]">
          <legend className="label mb-3">What to watch</legend>
          <div className="grid gap-px border border-line bg-line">
            {TYPES.map(([id, name, note]) => (
              <label key={id} className={`flex gap-3 bg-sheet p-3 cursor-pointer ${type === id ? "outline-2 outline-ink -outline-offset-2" : ""}`}>
                <input type="radio" name="type" className="mt-1 accent-ink" checked={type === id} onChange={() => { setType(id); setTested(false); }} />
                <span><span className="block text-[14.5px] font-[580]">{name}</span><span className="block text-[13px] text-muted">{note}</span></span>
              </label>
            ))}
          </div>
        </fieldset>

        <form className="min-w-0 flex-[999_1_520px] grid gap-8 content-start" onSubmit={(e) => e.preventDefault()}>
          {type === "heartbeat" ? (
            <Block title="Heartbeat">
              <div className="grid gap-4 pt-4 sm:grid-cols-2">
                <Field label="Name"><input className="field" defaultValue="Nightly backup" /></Field>
                <Field label="Expected" hint="Cron or plain words"><input className="field field-mono" defaultValue="0 2 * * *  (every day at 02:00)" /></Field>
                <Field label="Allow it to be late by"><select className="field"><option>30 minutes</option><option>1 hour</option></select></Field>
                <Field label="Timezone"><select className="field"><option>Africa/Lagos (WAT)</option></select></Field>
              </div>
              <p className="mt-5 text-[13px] text-muted">Add one line at the end of your job:</p>
              <pre className="mono mt-2 sheet p-3 text-[12.5px] overflow-x-auto">curl -fsS https://hb.beacon.dev/p/7f3e9a21 || true</pre>
            </Block>
          ) : (
            <Block title={TYPES.find((t) => t[0] === type)[1]}>
              <div className="grid gap-4 pt-4 sm:grid-cols-[110px_minmax(0,1fr)]">
                <Field label="Method"><select className="field"><option>GET</option><option>POST</option><option>HEAD</option></select></Field>
                <Field label={type === "dependency" ? "Service" : "URL"}><input className="field field-mono" defaultValue={type === "dependency" ? "Paystack" : "https://api.kolafoods.ng/v2/checkout/health"} /></Field>
              </div>
              <div className="grid gap-4 pt-4 sm:grid-cols-3">
                <Field label="Name"><input className="field" defaultValue="Checkout API" /></Field>
                <Field label="Check every"><select className="field" defaultValue="30 seconds"><option>30 seconds</option><option>1 minute</option><option>5 minutes</option></select></Field>
                <Field label="Give up after"><select className="field"><option>10 seconds</option><option>30 seconds</option></select></Field>
              </div>
              <details className="mt-4 border-y border-line py-3"><summary className="text-[14px] font-[560]">Headers, body and sign-in</summary><textarea className="field field-mono mt-3 min-h-24" defaultValue={"authorization: Bearer {{secrets.CHECKOUT_TOKEN}}\naccept: application/json"} /></details>
            </Block>
          )}

          <Block title="It is healthy when">
            <ul className="pt-2 text-[14px]">
              {[["Status", "is", "200"], ["Body", "JSON path $.ok equals", "true"], ["Response time", "is under", "2,000 ms"], ["Certificate", "is valid for at least", "14 days"]].map(([a, b, c]) => (
                <li key={a} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)_32px] items-center gap-2 border-b border-line py-2">
                  <span className="font-[560]">{a}</span><span className="text-ink-2">{b}</span><input className="field field-mono min-h-[32px]!" defaultValue={c} aria-label={`${a} value`} /><button type="button" className="btn btn-ghost btn-sm" aria-label={`Remove ${a}`}><Icon d={I.x} /></button>
                </li>
              ))}
            </ul>
            <button type="button" className="btn btn-ghost btn-sm mt-2"><Icon d={I.plus} />Add a rule</button>
          </Block>

          <Block title="Where it checks from" aside="More regions, fewer false alarms">
            <div className="grid gap-2 pt-4 sm:grid-cols-4">
              {regions.map((r) => <label key={r.code} className="flex items-center gap-2 text-[14px]"><input type="checkbox" defaultChecked className="accent-ink" />{r.city}<Mono className="text-muted">{r.code}</Mono></label>)}
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Open an incident after"><select className="field"><option>3 failures, confirmed by 2 regions</option><option>2 failures, confirmed by 2 regions</option></select></Field>
              <Field label="Resolve after"><select className="field"><option>2 passes in a row</option></select></Field>
            </div>
          </Block>

          <Block title="When it fails">
            <div className="grid gap-4 pt-4 sm:grid-cols-2">
              <Field label="Escalation policy"><select className="field"><option>Checkout: Ada, then a call, then Femi</option></select></Field>
              <Field label="Status page component"><select className="field"><option>Checkout</option></select></Field>
            </div>
            <Toggle label="Draft a status page update automatically" note="A person still publishes it" on />
            <Toggle label="Open a Jira ticket for Major incidents" on />
          </Block>

          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
            <button type="button" className="btn btn-line" onClick={() => setTested(true)}><Icon d={I.play} />Test it now</button>
            <button className="btn">Save and start watching</button>
            {tested && <span className="rise text-[13.5px]"><Mono className="text-down">503</Mono> from Lagos in 1,204 ms · it would fail right now</span>}
          </div>
        </form>
      </div>
    </App>
  );
}

/* ---------- a browser journey ---------- */

const STEPS = [
  ["Open the home page", "kolafoods.ng", 1.2, true],
  ["Search for “rice”", "type, press Enter", 0.9, true],
  ["Add 5 kg rice to the basket", "click “Add to basket”", 0.7, true],
  ["Pay", "click “Pay ₦12,400”", 5.1, false],
  ["See the order confirmation", "page shows “Order placed”", 0, null],
  ["Receive the order email", "test inbox", 0, null],
];

function Shot({ fail, i }) {
  return (
    <div className="aspect-[16/10] border border-line bg-sheet p-2 flex flex-col gap-1.5" aria-hidden>
      <div className="h-1.5 w-1/3 bg-line" />
      <div className="flex gap-1.5 grow">
        <div className="w-1/4 bg-grid" />
        <div className="grow grid content-start gap-1">
          <div className="h-1.5 bg-line w-4/5" /><div className="h-1.5 bg-line w-3/5" />
          {fail ? <div className="mt-1 border border-down p-1"><div className="h-1.5 w-2/3 bg-down/70" /><div className="mt-1 h-1 w-1/2 bg-down/40" /></div> : <div className="mt-1 h-4 w-1/3 bg-ink" style={{ opacity: 0.15 + i * 0.12 }} />}
        </div>
      </div>
    </div>
  );
}

export function Journey() {
  return (
    <App active="journey" section="board" sub="journey">
      <div className="pt-6 pb-6 flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="text-[13px] text-muted">Journeys · a real browser, every 5 minutes, from Lagos and Frankfurt</p>
          <div className="mt-2 flex flex-wrap items-center gap-4"><h1 className="h-title text-[34px]">Buy a product</h1><Mark s="down" word="Fails at step 4 · Pay" /></div>
        </div>
        <div className="flex flex-wrap gap-2"><button className="btn btn-line"><Icon d={I.play} />Run now</button><button className="btn btn-line">Edit steps</button><button className="btn btn-line">Record a new journey</button></div>
      </div>
      <ol className="grid gap-px border border-line bg-line sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {STEPS.map(([name, how, s, ok], i) => (
          <li key={name} className={`bg-sheet p-3 ${ok === false ? "outline-2 outline-down -outline-offset-2" : ""}`}>
            <div className="flex justify-between"><Mono className="text-muted">Step {i + 1}</Mono><Mono className={ok === false ? "text-down" : "text-muted"}>{ok === null ? "not reached" : `${s} s`}</Mono></div>
            <p className="mt-1 text-[14px] font-[580]">{name}</p>
            <p className="text-[12.5px] text-muted">{how}</p>
            <div className={`mt-3 ${ok === null ? "opacity-30" : ""}`}><Shot fail={ok === false} i={i} /></div>
          </li>
        ))}
      </ol>
      <div className="mt-10 flex flex-wrap gap-10">
        <Block title="Why step 4 failed" aside="10:05:30 · Lagos" className="min-w-0 flex-[1_1_460px]">
          <ul className="pt-3 text-[14px] grid grid-cols-[minmax(0,1fr)] gap-2">
            <li className="flex gap-2"><Icon d={I.x} className="mt-1 text-down" /><span className="min-w-0">The page waited 5.1 s for “Payment successful” and saw “We couldn't reach the payment provider”.</span></li>
            <li className="flex gap-2"><Icon d={I.x} className="mt-1 text-down" /><span className="min-w-0">The browser's network log shows <Mono>POST /v2/checkout/pay → 503</Mono> after 4,980 ms.</span></li>
            <li className="flex gap-2"><Icon d={I.check} className="mt-1" /><span className="min-w-0">Steps 1 to 3 passed, so the store, search and basket are fine.</span></li>
          </ul>
          <p className="mt-4 text-[13px] text-muted">Every run keeps its screenshots, the network log and a replay for 30 days.</p>
        </Block>
        <Block title="The steps, as code" aside="Edit here, or record in your browser" className="min-w-0 flex-[1_1_460px]">
          <pre className="mono mt-3 sheet p-4 overflow-x-auto text-[12.5px] leading-[1.7] text-ink-2">{`await page.goto("https://kolafoods.ng");
await page.getByRole("searchbox").fill("rice");
await page.keyboard.press("Enter");
await page.getByRole("button", { name: "Add to basket" }).first().click();
await page.getByRole("button", { name: /^Pay/ }).click();
await expect(page.getByText("Order placed")).toBeVisible();`}</pre>
        </Block>
      </div>
    </App>
  );
}

/* ---------- heartbeats ---------- */

export function Heartbeats() {
  return (
    <App active="heartbeats" section="board" sub="heartbeats" title="Heartbeats" lead="Your scheduled jobs check in with Beacon. When one is late or never arrives, the right person hears about it."
      actions={<button className="btn"><Icon d={I.plus} />New heartbeat</button>}>
      <div className="scroll-x border-t border-line">
        <table className="stack w-full min-w-[760px] text-[14px]">
          <thead><tr className="text-left">{["Job", "Expected", "Last check-in", "", "Allowed late"].map((h) => <th key={h} className="label py-3 pr-4 font-normal">{h}</th>)}</tr></thead>
          <tbody>
            {heartbeats.map((h) => (
              <tr key={h.name} className="border-t border-line">
                <td className="py-3 pr-4 font-[580]">{h.name}</td>
                <td className="py-3 pr-4 text-ink-2">{h.schedule}</td>
                <td className="py-3 pr-4"><Mono>{h.last}</Mono> <span className="text-[12.5px] text-muted">{h.note}</span></td>
                <td className="py-3 pr-4"><Mark s={h.status} word={h.status === "late" ? "Late 7 min" : "On time"} /></td>
                <td className="py-3 pr-4 text-ink-2">{h.grace}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-10 flex flex-wrap gap-10">
        <Block title="Check in from anything" className="min-w-0 flex-[1_1_420px]">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3 pt-3">
            {[["Shell or cron", "curl -fsS https://hb.beacon.dev/p/7f3e9a21"], ["Report a failure", "curl -fsS https://hb.beacon.dev/p/7f3e9a21/fail -d \"$(tail -n 50 backup.log)\""], ["Measure how long it took", "curl https://hb.beacon.dev/p/7f3e9a21/start  …  curl https://hb.beacon.dev/p/7f3e9a21"]].map(([k, v]) => (
              <div key={k}><p className="text-[13px] font-[560]">{k}</p><pre className="mono mt-1 sheet p-3 overflow-x-auto text-[12px]">{v}</pre></div>
            ))}
          </div>
        </Block>
        <Block title="Stock sync, the last 48 check-ins" aside="every 15 min" className="min-w-0 flex-[1_1_420px]">
          <div className="mt-4 flex gap-[3px] items-end h-16" aria-label="Check-in times">
            {Array.from({ length: 48 }, (_, i) => <span key={i} className={`grow ${i === 47 ? "bg-warn-mark" : "bg-ink"}`} style={{ height: `${30 + ((i * 37) % 50)}%` }} />)}
          </div>
          <p className="mt-3 text-[13px] text-muted">Bars show how long each run took. The last one is 7 minutes late and still running.</p>
        </Block>
      </div>
    </App>
  );
}

/* ---------- services we depend on ---------- */

export function Dependencies() {
  return (
    <App active="dependencies" section="board" sub="dependencies" title="Is it us, or them?" lead="Beacon watches the services your product depends on: their own status pages, and its own checks of them. When yours fails at the same time, the alert says so."
      actions={<button className="btn"><Icon d={I.plus} />Add a service</button>}>
      <section className="sheet border-l-0 border-r-0 rounded-none border-t-2 border-t-warn-mark p-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><Label className="text-warn!">Happening now</Label><Mono className="text-muted">matched at 10:04:13</Mono></div>
        <p className="h-sub mt-2 text-[20px]">Paystack is degraded, and your Checkout API is failing.</p>
        <p className="mt-1 text-[14px] text-ink-2">Paystack has reported “elevated error rates on transaction initialise” since 10:02. 92% of your failing checks stop at the payment step. Beacon marked Paystack as the likely cause of {incident.id}.</p>
      </section>
      <div className="mt-6 grid gap-px border border-line bg-line">
        {dependencies.map((d) => (
          <div key={d.name} className="grid gap-x-8 gap-y-2 bg-sheet p-4 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.5fr)_minmax(0,1.3fr)_90px]">
            <div><p className="text-[15px] font-[580]">{d.name}</p><p className="text-[13px] text-muted">{d.what}</p></div>
            <div><p className="text-[13px] text-muted">They say</p><p className="text-[14px]">{d.said}{d.since !== "—" && <Mono className="text-warn"> · since {d.since}</Mono>}</p></div>
            <div><p className="text-[13px] text-muted">Your monitors that use it</p><p className="text-[14px]">{d.ours}</p></div>
            <div className="md:justify-self-end"><Mark s={d.status} /></div>
          </div>
        ))}
      </div>
      <Block title="Add a service" aside="230 services with public status pages" className="mt-10">
        <div className="flex flex-wrap gap-2 pt-4">
          {["Stripe", "Flutterwave", "Monnify", "Twilio", "Africa's Talking", "Vercel", "Netlify", "Supabase", "GitHub", "Google Cloud", "Microsoft Azure", "DigitalOcean", "Shopify", "Resend", "Postmark", "OpenAI", "Anthropic", "Sentry"].map((n) => (
            <button key={n} className="btn btn-line btn-sm">{n}</button>
          ))}
          <button className="btn btn-ghost btn-sm">Any status page URL…</button>
        </div>
      </Block>
    </App>
  );
}

/* ---------- what changed ---------- */

export function Changes() {
  const [f, setF] = useState("Everything");
  return (
    <App active="changes" title="What changed" lead="Deploys, flags, DNS, certificates and the responses themselves. Beacon lines every change up against your monitors, so an incident shows what happened just before it."
      actions={<button className="btn btn-line">Connect a source</button>}>
      <Tabs items={["Everything", "Deploys", "Flags", "DNS", "Certificates", "Responses"]} value={f} onChange={setF} />
      <ol className="mt-2">
        {changes.filter((c) => f === "Everything" || c.kind.startsWith(f.slice(0, 4)) || (f === "Flags" && c.kind === "Feature flag") || (f === "Certificates" && c.kind === "Certificate") || (f === "Responses" && c.kind === "Response")).map((c) => (
          <li key={c.ref} className="grid gap-x-6 gap-y-1 border-b border-line py-4 md:grid-cols-[130px_120px_minmax(0,1fr)_minmax(0,0.9fr)]">
            <Mono className="text-muted">{c.at}</Mono>
            <span className="text-[14px] font-[580]">{c.kind}</span>
            <span className="min-w-0"><span className="block text-[14.5px]">{c.what}</span><span className="block text-[13px] text-muted">{c.who} · {c.source}</span></span>
            <span className="text-[13.5px]">{c.near ? <a href="#incident" className="text-down font-[560]">6 min later: {incident.id} opened</a> : <span className="text-muted">No monitor changed after it</span>}</span>
          </li>
        ))}
      </ol>
      <Block title="Sources" className="mt-10">
        <div className="grid gap-px border-b border-line pt-1 sm:grid-cols-2 lg:grid-cols-3">
          {[["GitHub", "Deploys from Actions and releases", true], ["Feature flags", "LaunchDarkly, Unleash, or a webhook", true], ["Beacon itself", "DNS, certificates and responses it sees change", true], ["GitLab", "Deploys from pipelines", false], ["Vercel and Netlify", "Every production deploy", false], ["Kubernetes", "Rollouts and image changes", false], ["Cloudflare", "Workers and Pages deploys", false], ["Command line", "beacon change \"rotated Paystack key\"", false], ["API", "POST /v1/changes", true]].map(([n, d, on]) => (
            <div key={n} className="flex items-start justify-between gap-4 border-t border-line py-3 pr-4"><span><span className="block text-[14px] font-[560]">{n}</span><span className="block text-[13px] text-muted">{d}</span></span><span className={`text-[13px] ${on ? "font-[560]" : "text-muted"}`}>{on ? "Connected" : "Connect"}</span></div>
          ))}
        </div>
      </Block>
    </App>
  );
}
