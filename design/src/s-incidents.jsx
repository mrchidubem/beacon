// Incidents and the people who answer them: the evidence file, postmortems, on-call, escalation, channels, deliveries, maintenance.
import { useState } from "react";
import { channels, deliveries, incident, incidents } from "./data";
import { App, Block, Field, I, Icon, Label, Mark, Mono, RegionMap, Seal, Tabs, Toggle, Waterfall } from "./ui";

/* ---------- all incidents ---------- */

export function Incidents() {
  const [t, setT] = useState("All");
  return (
    <App active="incidents" title="Incidents" lead="Every incident, how fast it was answered, and what caused it."
      actions={<><button className="btn btn-line">Export</button><button className="btn"><Icon d={I.plus} />Declare an incident</button></>}>
      <dl className="flex flex-wrap border-y border-line text-[14px]">
        {[["Last 30 days", "6 incidents"], ["Acknowledged in", "2 min 24 s median"], ["Resolved in", "12 min median"], ["Longest", "26 min"], ["Duplicate alerts sent", "0"]].map(([k, v], i) => (
          <div key={k} className={`grow basis-[170px] px-4 py-3 ${i ? "border-l border-line" : ""}`}><dt className="text-[12.5px] text-muted">{k}</dt><dd className="mono text-[16px] mt-0.5">{v}</dd></div>
        ))}
      </dl>
      <Tabs items={["All", "Open", "Resolved", "Major", "Minor"]} value={t} onChange={setT} className="mt-6" />
      <div className="scroll-x">
        <table className="stack w-full min-w-[820px] text-[14px]">
          <thead><tr className="text-left">{["", "Incident", "Opened", "Answered in", "Lasted", "Cause"].map((h) => <th key={h} className="label py-3 pr-4 font-normal">{h}</th>)}</tr></thead>
          <tbody>
            {incidents.filter((x) => t === "All" || x.status === t || x.severity === t).map((x) => (
              <tr key={x.id} className="border-t border-line hover:bg-paper">
                <td className="py-3 pr-4"><Mark s={x.status === "Open" ? "open" : "resolved"} /></td>
                <td className="py-3 pr-4"><a href={x.status === "Open" ? "#incident" : "#postmortem"} className="font-[580] hover:underline">{x.title}</a><Mono className="block text-muted">{x.id} · {x.severity}</Mono></td>
                <td className="py-3 pr-4 text-ink-2">{x.opened}</td>
                <td className="py-3 pr-4"><Mono>{x.ack}</Mono></td>
                <td className="py-3 pr-4"><Mono>{x.took}</Mono></td>
                <td className="py-3 pr-4 text-ink-2">{x.cause}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </App>
  );
}

/* ---------- one incident: the evidence file ---------- */

const DRAFT = "We're investigating failed payments at checkout. Orders can't be paid for right now; browsing and baskets work normally. Our payment provider is reporting problems, and we're working on it. Next update by 10:40.";

export function Incident() {
  const [ack, setAck] = useState(false);
  const [published, setPublished] = useState(false);
  const [text, setText] = useState(DRAFT);
  const extra = [
    ...(ack ? [{ at: "10:10:22", who: "Ada Obi", what: "Acknowledged from the Beacon app. The call at 10:09 was cancelled.", kind: "ack" }] : []),
    ...(published ? [{ at: "10:11:05", who: "Ada Obi", what: "Published to status.kolafoods.ng and sent to 1,204 subscribers", kind: "told" }] : []),
  ];
  const timeline = [...incident.timeline, ...extra];
  return (
    <App active="incidents">
      <div className="pt-6 pb-5 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-0">
          <p className="text-[13px] text-muted"><a href="#incidents" className="underline underline-offset-2">Incidents</a> / {incident.id}</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1"><h1 className="h-title text-[32px] md:text-[36px]">{incident.title}</h1><Mark s="open" word={`Open ${incident.for}`} /></div>
          <p className="mt-1 text-[14px] text-ink-2">Major · opened {incident.opened} WAT · {ack ? "acknowledged by Ada Obi" : "not acknowledged yet"}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={`btn ${ack ? "btn-line" : ""}`} onClick={() => setAck(true)} disabled={ack}>{ack ? <><Icon d={I.check} />Acknowledged</> : "Acknowledge"}</button>
          <button className="btn btn-line">Bring in someone</button>
          <button className="btn btn-line">Open #inc-418 in Slack</button>
          <button className="btn btn-line">Resolve</button>
        </div>
      </div>

      {/* the five questions every incident must answer, answered */}
      <dl className="grid border border-line bg-sheet sm:grid-cols-2 lg:grid-cols-5">
        {[
          ["Is it real?", "Yes. 3 regions agree.", "Lagos, Frankfurt and Virginia all got 503 within 22 seconds."],
          ["Us or them?", "Likely Paystack.", "Degraded since 10:02. 92% of failures stop at the payment step."],
          ["What changed?", "Deploy a1b2c3f.", "“checkout: retry Paystack on 502” by Tunde Bakare, 6 min before."],
          ["Who is affected?", "Everyone paying.", "Checkout and Payments, all 8 regions. Browsing and baskets work."],
          ["Customers told?", published ? "Yes, at 10:11." : "Not yet.", published ? "Status page and 1,204 subscribers." : "An update is drafted below."],
        ].map(([q, a, d], i) => (
          <div key={q} className={`p-4 border-line ${i ? "border-t sm:border-t-0 lg:border-l" : ""} ${i === 2 ? "sm:border-t lg:border-t-0" : ""} ${i === 3 ? "sm:border-l-0 lg:border-l" : ""} ${i === 4 ? "sm:border-t sm:col-span-2 lg:col-span-1 lg:border-t-0" : ""} ${i % 2 && i < 4 ? "sm:border-l" : ""}`}>
            <dt className="label">{q}</dt>
            <dd className={`h-sub mt-2 text-[18px] ${i === 4 && !published ? "text-down" : ""}`}>{a}</dd>
            <dd className="mt-1 text-[13.5px] text-ink-2">{d}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-10 flex flex-wrap gap-10">
        <div className="min-w-0 flex-[999_1_560px] grid gap-10 content-start">
          <Block title="Tell your customers" aside={published ? "Published 10:11" : "Drafted by Beacon from the facts · nothing goes out until you publish"}>
            {published ? (
              <p className="pt-4 text-[15px] rise">“{text}”</p>
            ) : (
              <div className="pt-4">
                <textarea className="field min-h-28 text-[15px] leading-[1.55]" value={text} onChange={(e) => setText(e.target.value)} aria-label="Status update" />
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-x-5 gap-y-2 text-[13.5px]">
                    <label className="flex items-center gap-2"><input type="checkbox" defaultChecked className="accent-ink" />Checkout: Major outage</label>
                    <label className="flex items-center gap-2"><input type="checkbox" defaultChecked className="accent-ink" />Payments: Partial outage</label>
                    <label className="flex items-center gap-2"><input type="checkbox" defaultChecked className="accent-ink" />Email 1,204 subscribers</label>
                  </div>
                  <button className="btn" onClick={() => setPublished(true)}>Publish update</button>
                </div>
              </div>
            )}
          </Block>

          <Block title="Timeline" aside={<Seal n={incident.seal.n + extra.length} />}>
            <ol className="pt-2">
              {timeline.map((e, i) => (
                <li key={i} className={`grid grid-cols-[72px_14px_minmax(0,1fr)] gap-3 py-2.5 ${i >= incident.timeline.length ? "rise" : ""}`}>
                  <Mono className="text-muted pt-0.5">{e.at}</Mono>
                  <span aria-hidden className={`mt-1.5 size-2 ${e.kind === "fail" || e.kind === "open" ? "bg-down" : e.kind === "cause" ? "bg-warn-mark" : "bg-ink"}`} />
                  <span className="text-[14px]"><span className="font-[580]">{e.who}</span> <span className="text-ink-2">{e.what}</span></span>
                </li>
              ))}
            </ol>
            <p className="mt-3 border-t border-line pt-3 text-[13px] text-muted">Every line is chained to the one before it. Nobody, including us, can change or remove one without the seal breaking.</p>
          </Block>
        </div>

        <div className="min-w-0 flex-[1_1_360px] grid gap-10 content-start">
          <Block title="The failing check" aside="Lagos · 10:09:41">
            <p className="mt-3 mono text-[12.5px] text-ink-2 break-all">GET /v2/checkout/health → <span className="text-down">503</span> “payment provider timeout”</p>
            <Waterfall className="mt-4" total="1,204 ms" rows={[["DNS", 18], ["Connect", 42], ["TLS", 61], ["Waiting", 1061, true], ["Download", 22]]} />
            <a href="#monitor" className="mt-3 inline-flex items-center gap-1 text-[13.5px] font-[560] underline underline-offset-2">The full request and response</a>
          </Block>
          <Block title="Where" aside="8 of 8 regions">
            <RegionMap fail={["LOS", "NBO", "JNB", "LHR", "FRA", "IAD", "GRU", "SIN"]} className="mt-4 border border-line" />
          </Block>
          <Block title="The change 6 minutes before">
            <p className="pt-3 text-[14px]"><Mono>a1b2c3f</Mono> checkout: retry Paystack on 502</p>
            <p className="text-[13px] text-muted">Tunde Bakare · deployed 09:58 from GitHub</p>
            <div className="mt-3 flex flex-wrap gap-2"><button className="btn btn-line btn-sm">See the diff</button><button className="btn btn-line btn-sm">Run the rollback workflow</button></div>
          </Block>
          <Block title="People">
            <ul className="text-[14px]">
              <li className="flex justify-between gap-3 border-b border-line py-2.5"><span><span className="font-[580]">Ada Obi</span> <span className="text-muted">on call, primary</span></span><span className="text-[13px] text-muted">{ack ? "acknowledged" : "push and SMS sent"}</span></li>
              <li className="flex justify-between gap-3 border-b border-line py-2.5"><span><span className="font-[580]">Femi Adeyemi</span> <span className="text-muted">secondary</span></span><span className="text-[13px] text-muted">{ack ? "not needed" : "at 10:14 if needed"}</span></li>
              <li className="flex justify-between gap-3 border-b border-line py-2.5"><span><span className="font-[580]">Jira</span> <span className="text-muted">ticket</span></span><Mono className="text-muted">KOLA-212</Mono></li>
            </ul>
          </Block>
        </div>
      </div>
    </App>
  );
}

/* ---------- a postmortem ---------- */

export function Postmortem() {
  return (
    <App active="incidents">
      <article className="mx-auto max-w-[780px] pt-8">
        <p className="text-[13px] text-muted"><a href="#incidents" className="underline underline-offset-2">Incidents</a> / INC-415 / Postmortem</p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3"><Label>Postmortem · published 4 Nov · blameless</Label><Seal n={4630} hash="51c2 9a0e ⋯ e7d4" /></div>
        <h1 className="h-title mt-3 text-[34px]">The storefront was down for 4 minutes after a deploy</h1>
        <p className="mt-2 text-[14px] text-muted">Written by Tunde Bakare · reviewed by Ada Obi · Beacon filled in the timeline and the numbers</p>
        <dl className="mt-6 grid border-y border-line sm:grid-cols-4">
          {[["Lasted", "4 min 10 s"], ["Answered in", "58 s"], ["Regions", "8 of 8"], ["Status page", "updated in 2 min"]].map(([k, v], i) => (
            <div key={k} className={`px-3 py-3 ${i ? "border-t sm:border-t-0 sm:border-l border-line" : ""}`}><dt className="text-[12.5px] text-muted">{k}</dt><dd className="mono mt-0.5 text-[15px]">{v}</dd></div>
          ))}
        </dl>
        {[
          ["What happened", "At 14:02 on 3 November a deploy of the storefront shipped a template that failed to render without a feature flag that production didn't have yet. Every page answered 500. Beacon confirmed it from three regions in 22 seconds, paged Femi Adeyemi, and he rolled back at 14:06."],
          ["Why it happened", "The flag existed in staging but not in production, and our deploy check only tested staging. Nothing in the pipeline compared the two."],
          ["What went well", "The alert arrived once, with the failing response attached, so Femi went straight to the deploy. The status page update was drafted for him and published 2 minutes in."],
          ["What we'll change", ""],
        ].map(([h, p]) => (
          <section key={h} className="mt-8">
            <h2 className="h-sub text-[19px]">{h}</h2>
            {p && <p className="mt-2 text-[15.5px] leading-[1.65] text-ink-2">{p}</p>}
          </section>
        ))}
        <ul className="mt-3 border-t border-line text-[14px]">
          {[["Compare flags between staging and production before every deploy", "Chioma Eze", "15 Nov", "KOLA-198", false], ["Add a Beacon check that renders the home page after each deploy", "Tunde Bakare", "8 Nov", "KOLA-199", true], ["Roll back automatically when a deploy is followed by a Major incident within 10 min", "Femi Adeyemi", "30 Nov", "KOLA-200", false]].map(([a, who, due, t, done]) => (
            <li key={a} className="grid gap-x-4 gap-y-1 border-b border-line py-3 sm:grid-cols-[22px_minmax(0,1fr)_120px_70px_80px]">
              <Icon d={done ? I.check : I.plus} className={done ? "" : "text-muted"} /><span>{a}</span><span className="text-ink-2">{who}</span><Mono className="text-muted">{due}</Mono><Mono className="text-muted">{t}</Mono>
            </li>
          ))}
        </ul>
        <section className="mt-8">
          <h2 className="h-sub text-[19px]">Timeline</h2>
          <ol className="mt-2 text-[14px]">
            {[["14:02:07", "Deploy 4c7a2e1 reached production"], ["14:02:31", "Storefront failed in Lagos: 500"], ["14:02:53", "Confirmed by Frankfurt and Virginia; incident opened; Femi paged once"], ["14:03:51", "Femi acknowledged"], ["14:04:40", "Status page updated"], ["14:06:17", "Rolled back; checks passed twice; resolved"]].map(([t, w]) => (
              <li key={t} className="grid grid-cols-[80px_minmax(0,1fr)] gap-3 border-b border-line py-2"><Mono className="text-muted">{t}</Mono><span>{w}</span></li>
            ))}
          </ol>
        </section>
      </article>
    </App>
  );
}

/* ---------- on-call ---------- */

const DAYS = ["Mon 9", "Tue 10", "Wed 11", "Thu 12", "Fri 13", "Sat 14", "Sun 15"];
const ROTA = { Primary: ["Ada", "Ada", "Femi", "Femi", "Chioma", "Chioma", "Tunde"], Secondary: ["Femi", "Femi", "Chioma", "Chioma", "Tunde", "Tunde", "Ada"] };

export function OnCall() {
  return (
    <App active="oncall" title="On-call" lead="Who answers, when, and how hard the last month was on each of them."
      actions={<><button className="btn btn-line">Swap a shift</button><button className="btn">Add an override</button></>}>
      <div className="flex flex-wrap gap-x-10 gap-y-8">
        <div className="min-w-0 flex-[999_1_620px]">
          <Block title="This week · Checkout and storefront" aside="handover at 18:00 WAT">
            <ul className="mt-3 md:hidden text-[14px]">
              {DAYS.map((d, k) => <li key={d} className={`grid grid-cols-[72px_minmax(0,1fr)_minmax(0,1fr)] gap-3 border-b border-line py-2.5 ${k === 0 ? "font-[600]" : ""}`}><span className="mono text-muted">{d}</span><span>{ROTA.Primary[k]}<span className="text-muted font-normal"> primary</span></span><span>{ROTA.Secondary[k]}<span className="text-muted font-normal"> second</span></span></li>)}
            </ul>
            <div className="scroll-x hidden md:block">
              <table className="mt-3 w-full min-w-[640px] table-fixed text-[13.5px]">
                <thead><tr>{["", ...DAYS].map((d) => <th key={d} className={`label pb-2 text-left font-normal ${d === "Mon 9" ? "text-ink!" : ""}`}>{d}</th>)}</tr></thead>
                <tbody>
                  {Object.entries(ROTA).map(([layer, who]) => (
                    <tr key={layer} className="border-t border-line">
                      <th className="py-3 pr-2 text-left text-[13px] font-[560] text-muted">{layer}</th>
                      {who.map((w, i) => <td key={i} className="py-1.5 pr-1"><span className={`block px-2 py-2 ${i === 0 ? "bg-ink text-white" : "bg-grid"} ${w === "Ada" && i === 0 ? "font-[600]" : ""}`}>{w}</span></td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Block>
          <Block title="Overrides" className="mt-10">
            <ul className="text-[14px]">
              <li className="grid gap-1 border-b border-line py-3 sm:grid-cols-[200px_minmax(0,1fr)]"><Mono className="text-muted">Sat 14, 08:00–14:00</Mono><span><span className="font-[580]">Femi Adeyemi</span> covers Chioma Eze · “family wedding”</span></li>
            </ul>
          </Block>
        </div>
        <div className="min-w-0 flex-[1_1_320px] grid gap-8 content-start">
          <Block title="Right now">
            <p className="pt-3 h-sub text-[22px]">Ada Obi</p>
            <p className="text-[14px] text-ink-2">primary until 18:00 today · reachable by push, SMS and voice</p>
            <p className="mt-3 text-[14px]"><span className="font-[560]">Femi Adeyemi</span> <span className="text-muted">is secondary</span></p>
          </Block>
          <Block title="Fair load, last 30 days" aside="pages at night are 22:00–07:00">
            <table className="mt-2 w-full text-[14px]">
              <tbody>
                {[["Ada Obi", 9, 1], ["Femi Adeyemi", 6, 5], ["Chioma Eze", 7, 1], ["Tunde Bakare", 4, 0]].map(([n, h, night]) => (
                  <tr key={n} className="border-b border-line"><td className="py-2">{n}</td><td className="py-2 mono text-right text-muted">{h} pages</td><td className={`py-2 mono text-right ${night >= 4 ? "text-down" : "text-muted"}`}>{night} at night</td></tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 text-[13.5px]">Femi was woken 5 times this month. <button className="underline underline-offset-2 font-[560]">Give him next Thursday off nights</button></p>
          </Block>
        </div>
      </div>
    </App>
  );
}

/* ---------- escalation ---------- */

export function Escalation() {
  return (
    <App active="escalation" section="settings" sub="escalation" title="Escalation" lead="What happens, and to whom, until someone answers."
      actions={<button className="btn"><Icon d={I.plus} />New policy</button>}>
      <div className="flex flex-wrap gap-10">
        <div className="min-w-0 flex-[999_1_560px]">
          <Block title="Checkout" aside="used by 4 monitors">
            <ol className="pt-2">
              {[["At once", "Push and SMS to whoever is primary on call", "Checkout and storefront rota"], ["After 5 min", "Call the primary; the call reads the alert aloud, press 1 to acknowledge", "Voice"], ["After 10 min", "Push, SMS and call to the secondary", "Checkout and storefront rota"], ["After 20 min", "Call Ada Obi, and post @here in #ops", "Head of engineering"]].map(([when, what, who], i) => (
                <li key={when} className="grid grid-cols-[26px_minmax(0,1fr)] gap-x-4 border-b border-line py-4">
                  <Mono className="text-muted pt-0.5">{i + 1}</Mono>
                  <div><p className="text-[13px] font-[600]">{when}</p><p className="text-[14.5px]">{what}</p><p className="text-[13px] text-muted">{who}</p></div>
                </li>
              ))}
            </ol>
            <p className="mt-3 text-[13.5px] text-ink-2">Stops the moment anyone acknowledges. Each person is told once per step, never twice.</p>
          </Block>
        </div>
        <div className="min-w-0 flex-[1_1_320px] grid gap-8 content-start">
          <Block title="Rules">
            <Toggle label="Minor incidents wait until morning" note="Between 22:00 and 07:00, Minor ones are sent at 07:00 in one message" on />
            <Toggle label="Group related failures into one incident" note="Checkout API and Buy a product failing together page once" on />
            <Toggle label="Repeat if not acknowledged" note="Repeat the whole policy twice, then stop" on={false} />
          </Block>
          <Block title="Routing">
            <ul className="text-[14px]">
              {[["tag: checkout or payments", "Checkout"], ["tag: internal", "Platform, office hours"], ["anything else", "Default"]].map(([a, b]) => <li key={a} className="flex justify-between gap-3 border-b border-line py-2.5"><Mono className="text-ink-2">{a}</Mono><span className="font-[560]">{b}</span></li>)}
            </ul>
          </Block>
        </div>
      </div>
    </App>
  );
}

/* ---------- alert channels ---------- */

export function Channels() {
  const groups = [...new Set(channels.map((c) => c.group))];
  return (
    <App active="channels" section="settings" sub="channels" title="Alert channels" lead="Everywhere Beacon can reach you. Each alert goes out once per person and place, and every delivery is recorded.">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-2">
        {groups.map((g) => (
          <Block key={g} title={g}>
            <ul>
              {channels.filter((c) => c.group === g).map((c) => (
                <li key={c.name} className="flex items-center justify-between gap-4 border-b border-line py-3">
                  <span className="min-w-0"><span className="block text-[14.5px] font-[560]">{c.name}</span>{c.note && <span className="block text-[13px] text-muted">{c.note}</span>}</span>
                  <span className="flex shrink-0 items-center gap-2">{c.on && <button className="btn btn-ghost btn-sm">Send a test</button>}<button className={`btn btn-sm ${c.on ? "btn-line" : ""}`}>{c.on ? "Settings" : "Connect"}</button></span>
                </li>
              ))}
            </ul>
          </Block>
        ))}
      </div>
    </App>
  );
}

/* ---------- every delivery, once ---------- */

export function Deliveries() {
  return (
    <App active="channels" section="settings" sub="channels" title="Delivery log" lead="Every alert Beacon sent: to whom, through what, and the proof it arrived. A retry never becomes a second alert.">
      <dl className="flex flex-wrap border-y border-line text-[14px]">
        {[["Sent this week", "212"], ["Delivered first time", "98.6%"], ["Retried, then delivered", "3"], ["Duplicates prevented", "17"], ["Failed", "0"]].map(([k, v], i) => (
          <div key={k} className={`grow basis-[150px] px-4 py-3 ${i ? "border-l border-line" : ""}`}><dt className="text-[12.5px] text-muted">{k}</dt><dd className="mono mt-0.5 text-[16px]">{v}</dd></div>
        ))}
      </dl>
      <div className="scroll-x mt-6">
        <table className="stack w-full min-w-[860px] text-[14px]">
          <thead><tr className="text-left">{["Sent", "To", "Through", "Event", "Attempt", "Result", "Proof"].map((h) => <th key={h} className="label py-3 pr-4 font-normal">{h}</th>)}</tr></thead>
          <tbody>
            {deliveries.map((d) => (
              <tr key={d.at + d.via} className="border-t border-line">
                <td className="py-3 pr-4"><Mono className="text-muted">{d.at}</Mono></td>
                <td className="py-3 pr-4 font-[560]">{d.to}</td>
                <td className="py-3 pr-4 text-ink-2">{d.via}</td>
                <td className="py-3 pr-4"><Mono>{d.event}</Mono></td>
                <td className="py-3 pr-4"><Mono>{d.attempt}</Mono></td>
                <td className="py-3 pr-4"><Mark s={d.status === "Delivered" ? "up" : "paused"} word={d.status} /></td>
                <td className="py-3 pr-4"><Mono className="text-muted">{d.proof}</Mono></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Block title="Verifying our webhooks" className="mt-10">
        <pre className="mono mt-3 sheet p-4 overflow-x-auto text-[12.5px] leading-[1.7] text-ink-2">{`beacon-signature: t=1794070453,v1=5f0c…a91e
beacon-delivery: dlv_7c1e4a          # the same id on every retry: store it, ignore repeats

expected = hmac_sha256(secret, t + "." + body)   # reject if t is older than 5 minutes`}</pre>
      </Block>
    </App>
  );
}

/* ---------- maintenance ---------- */

export function Maintenance() {
  return (
    <App active="maintenance" section="settings" sub="maintenance" title="Maintenance" lead="Planned work: alerts stay quiet, the status page says so in advance, and subscribers are told before it starts."
      actions={<button className="btn"><Icon d={I.plus} />Plan maintenance</button>}>
      <div className="flex flex-wrap gap-10">
        <div className="min-w-0 flex-[999_1_520px]">
          <Block title="Coming up">
            {[["Database upgrade", "Sat 14 Nov, 02:00–03:00 WAT", "Checkout, Payments, Accounts", "Subscribers told 24 h and 1 h before"], ["CDN provider switch", "Tue 24 Nov, 23:00–23:30 WAT", "Images", "Status page notice only"]].map(([n, w, c, t]) => (
              <div key={n} className="grid gap-1 border-b border-line py-4 sm:grid-cols-[minmax(0,1fr)_auto]">
                <div><p className="text-[15px] font-[580]">{n}</p><Mono className="text-ink-2">{w}</Mono><p className="text-[13px] text-muted">{c} · {t}</p></div>
                <div className="flex gap-2 sm:self-center"><button className="btn btn-line btn-sm">Edit</button><button className="btn btn-ghost btn-sm">Cancel</button></div>
              </div>
            ))}
          </Block>
        </div>
        <form className="min-w-0 flex-[1_1_340px] sheet p-5 grid gap-4 content-start" onSubmit={(e) => e.preventDefault()}>
          <p className="h-sub text-[16px]">Plan maintenance</p>
          <Field label="What"><input className="field" defaultValue="Database upgrade" /></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="Starts"><input className="field field-mono" defaultValue="14 Nov 02:00" /></Field><Field label="Ends"><input className="field field-mono" defaultValue="14 Nov 03:00" /></Field></div>
          <Field label="Monitors kept quiet"><select className="field"><option>Checkout, Payments, Accounts (6 monitors)</option></select></Field>
          <Toggle label="Show it on the status page now" on />
          <Toggle label="Tell subscribers 24 h and 1 h before" on />
          <Toggle label="Still alert if it runs over" note="Pages the on-call person 15 min after the planned end" on />
          <button className="btn">Plan it</button>
        </form>
      </div>
    </App>
  );
}
