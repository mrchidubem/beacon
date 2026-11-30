// The canvas: every screen of Beacon, on a computer and on a phone, grouped by the job it does. Opens first.
import { Label, Mono, Wordmark } from "./ui";

export const SECTIONS = [
  ["Getting started", [
    ["home", "Landing page", "The promise, a live replay of a real first minute, and everything inside."],
    ["pricing", "Pricing", "Four plans, in naira or dollars."],
    ["signin", "Sign in and sign up", "Google, Microsoft, passkeys, email, single sign-on."],
    ["welcome", "First five minutes", "Your first check runs from 8 regions before you finish signing up."],
  ]],
  ["Watching", [
    ["board", "The board", "Every monitor's live trace, the open incident and its five answers, who is on call."],
    ["monitor", "One monitor", "The trace by region, the last check in full, where the time went, its rules."],
    ["new-monitor", "Adding a monitor", "11 kinds of check, rules, regions, confirmation, escalation; test before saving."],
    ["journey", "Browser journeys", "A real browser buys a product every 5 minutes, with screenshots of each step."],
    ["heartbeats", "Heartbeats", "Scheduled jobs check in; late or missing ones page someone."],
    ["dependencies", "Us or them", "Paystack, AWS, Cloudflare and 230 more, matched against your failures."],
    ["changes", "What changed", "Deploys, flags, DNS, certificates and responses, lined up with incidents."],
  ]],
  ["Responding", [
    ["incident", "The incident", "The five answers, the evidence, a customer update drafted for you, a sealed timeline."],
    ["page-alert", "Paged at night", "The phone screen that wakes you: acknowledge in one tap, with the answer attached."],
    ["incidents", "All incidents", "How fast each was answered and what caused it."],
    ["postmortem", "Postmortem", "Timeline and numbers filled in; actions with owners and tickets."],
    ["oncall", "On-call", "Rotas, overrides, and a fair-load view of who was woken at night."],
    ["escalation", "Escalation", "Who is told, how, and when, until someone answers."],
  ]],
  ["Telling customers", [
    ["status", "Public status page", "Every part of the product, 90 days of uptime, maintenance, history."],
    ["status-incident", "Public incident", "The updates, and a button that verifies the sealed history in your browser."],
    ["status-pages", "Status page editor", "Public, staff and partner pages; components, domain, privacy, languages."],
    ["embeds", "Badges and banners", "Badges, a help-centre widget, a notice on your own site during incidents."],
    ["emails", "What Beacon sends", "The alert, the recovery, the customer update, the weekly report."],
  ]],
  ["Running the team", [
    ["reports", "Reports and SLAs", "Promised against delivered, credits owed, answering times."],
    ["team", "Team and access", "Roles, two-step sign-in for everyone, SAML, SCIM."],
    ["channels", "Alert channels", "Push, SMS, voice, WhatsApp, chat apps, webhooks, ticketing."],
    ["deliveries", "Delivery log", "Every alert, with proof it arrived and that it went out once."],
    ["maintenance", "Maintenance", "Planned work: quiet alerts, notices, subscribers told in advance."],
    ["developers", "API and developers", "Keys, the API, Terraform, the command line, events."],
    ["billing", "Plan and billing", "Use this month, paying by card or transfer, invoices."],
    ["audit", "Audit log", "Every change anyone made, sealed."],
    ["account", "Your account", "How Beacon reaches you and how hard it tries."],
    ["watcher", "Who watches the watcher", "Beacon's own status, checked from a separate cloud."],
    ["notfound", "Not found", "Even the 404 checks from 8 regions."],
  ]],
];

const FEATURES = [
  ["Checks", "Websites, APIs, keywords, multi-step APIs, browser journeys, heartbeats, ports, ping, DNS, certificates, domains", "Every failure is confirmed from a second region before anyone is woken, and every result keeps its full evidence"],
  ["Where from", "Usually America, Europe and Asia", "Every result names the city it really ran in; checkers inside Africa (Lagos, Nairobi, Johannesburg) come next, on small servers there, so African customers' experience is measured where it happens"],
  ["Alerts", "Push, SMS, voice, email, Slack, Teams, webhooks, PagerDuty, Opsgenie", "WhatsApp and local SMS senders; every alert sent exactly once, with a public delivery log to prove it"],
  ["On-call", "Rotas, overrides, escalation policies, quiet hours", "A fair-load view of night pages, and swaps suggested before anyone burns out"],
  ["Incidents", "Timeline, acknowledge, responders, chat channels, tickets, postmortems", "Five answers within a minute: real, us or them, what changed, who's affected, customers told"],
  ["Root cause", "AI summaries in some tools; mostly left to people", "Dependencies and changes matched to failures, every claim linked to the evidence behind it"],
  ["Status pages", "Components, uptime, subscribers, custom domains, private pages, maintenance", "A sealed history anyone can verify in their own browser; updates drafted from the facts"],
  ["Reporting", "Uptime and response-time reports", "SLA credits worked out for finance; every number links back to its checks"],
  ["Teams", "Roles, SSO, SCIM, audit logs, API, Terraform", "The audit log is sealed too; naira billing by card or transfer"],
  ["Trust", "A status page for the tool itself", "Beacon is watched from a separate cloud, and pages you if it ever stops watching"],
];

export function Canvas() {
  return (
    <div className="min-h-svh bg-paper">
      <header className="border-b border-line bg-sheet">
        <div className="wrap flex h-14 items-center justify-between gap-4"><Wordmark /><span className="text-[13px] text-muted">Product design · every screen · computer and phone</span></div>
      </header>
      <main className="wrap pb-24">
        <section className="pt-12 pb-10 max-w-[900px]">
          <Label>The whole product, before we build it</Label>
          <h1 className="h-display mt-3 text-[44px] md:text-[64px]">Beacon</h1>
          <p className="mt-4 text-[17px] leading-[1.55] text-ink-2">Uptime monitoring, incidents, on-call and status pages, built to answer the hard part: the first minute after something breaks. Every screen below is real and clickable, shown as it looks on a computer and on a phone. One fictional company, Kola Foods, has one bad morning on every screen, so you can follow a single outage from the first failed check to the postmortem.</p>
          <p className="mt-4 text-[14px]"><a href="#home" className="font-[600] underline underline-offset-2">Start at the landing page</a> <span className="text-muted">or open any screen below.</span></p>
        </section>

        {SECTIONS.map(([title, screens]) => (
          <section key={title} className="mt-12">
            <div className="flex items-baseline justify-between gap-4 border-b border-ink pb-2"><h2 className="h-title text-[26px]">{title}</h2><Mono className="text-muted">{screens.length} screens</Mono></div>
            <div className="mt-6 grid gap-x-8 gap-y-10 md:grid-cols-2 2xl:grid-cols-3">
              {screens.map(([id, name, what]) => (
                <a key={id} href={`#${id}`} className="group block">
                  <div className="flex items-end gap-3">
                    <img src={`./shots/d-${id}.jpg`} alt={`${name} on a computer`} loading="lazy" width="1440" height="900" className="block w-[78%] h-auto border border-line bg-sheet group-hover:border-ink" />
                    <img src={`./shots/p-${id}.jpg`} alt={`${name} on a phone`} loading="lazy" width="390" height="844" className="block w-[20%] h-auto border border-line bg-sheet rounded-[6px] group-hover:border-ink" />
                  </div>
                  <p className="mt-3 text-[15px] font-[600] group-hover:underline underline-offset-2">{name}</p>
                  <p className="text-[13.5px] text-ink-2">{what}</p>
                </a>
              ))}
            </div>
          </section>
        ))}

        <section className="mt-20">
          <div className="border-b border-ink pb-2"><h2 className="h-title text-[26px]">Every feature, and where Beacon goes further</h2></div>
          <div className="scroll-x">
            <table className="mt-2 w-full min-w-[760px] text-[14px]">
              <thead><tr className="text-left"><th className="label py-3 pr-6 font-normal w-[14%]">Area</th><th className="label py-3 pr-6 font-normal w-[40%]">What the biggest tools have, and Beacon has too</th><th className="label py-3 font-normal">Where Beacon goes further</th></tr></thead>
              <tbody>
                {FEATURES.map(([a, b, c]) => (
                  <tr key={a} className="border-t border-line align-top"><td className="py-3 pr-6 font-[600]">{a}</td><td className="py-3 pr-6 text-ink-2">{b}</td><td className="py-3">{c}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}
