// The way in: the landing page with its outage replay, pricing, signing in, the first five minutes, and the page that wakes you.
import { useEffect, useRef, useState } from "react";
import { incident, plans, regions } from "./data";
import { Field, I, Icon, Label, Mark, Mono, RegionMap, Regions, Seal, Trace, Waterfall, Wordmark } from "./ui";

/* ---------- the public chrome ---------- */

function SiteBar() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-paper/95 backdrop-blur-[2px]">
      <div className="wrap flex h-14 items-center justify-between gap-6">
        <a href="#home"><Wordmark /></a>
        <nav aria-label="Site" className="hidden md:flex items-center gap-6 text-[14px] text-ink-2">
          <a href="#home-how" className="hover:text-ink">How it works</a><a href="#home-all" className="hover:text-ink">Everything in it</a><a href="#pricing" className="hover:text-ink">Pricing</a><a href="#watcher" className="hover:text-ink">Our own status</a>
        </nav>
        <div className="flex items-center gap-2"><a href="#signin" className="btn btn-ghost btn-sm">Sign in</a><a href="#welcome" className="btn btn-sm">Start free</a></div>
      </div>
    </header>
  );
}

function SiteFoot() {
  return (
    <footer className="border-t border-line">
      <div className="wrap flex flex-wrap items-center justify-between gap-4 py-8 text-[13px] text-muted">
        <span className="flex items-center gap-3"><Wordmark /> Made in Lagos</span>
        <span className="flex flex-wrap gap-x-5 gap-y-1"><a href="#pricing">Pricing</a><a href="#developers">API</a><a href="#watcher">Beacon's own status</a><a href="#canvas">The whole design</a></span>
      </div>
    </footer>
  );
}

/* ---------- the replay: one real outage, the first minute, as Beacon lives it ---------- */

const REPLAY = [
  ["10:03:41", "Lagos", "Checkout API answered 503 in 1,204 ms.", "fail"],
  ["10:03:52", "Frankfurt", "Second region agrees: 503.", "fail"],
  ["10:04:03", "Virginia", "Third region agrees. This is real.", "fail"],
  ["10:04:12", "Beacon", "Incident opened. Paystack has been degraded since 10:02: likely cause.", "cause"],
  ["10:04:13", "Beacon", "Ada paged once by push and SMS. Deploy a1b2c3f went out 6 min before.", "alert"],
  ["10:04:14", "Beacon", "Status update drafted for customers, waiting for Ada.", "told"],
];

function Replay() {
  const ref = useRef(null);
  const [step, setStep] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still) { setStep(REPLAY.length); return; }
    let t;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      let i = 0;
      const next = () => { i += 1; setStep(i); if (i < REPLAY.length) t = setTimeout(next, 900); };
      t = setTimeout(next, 500);
    }, { threshold: 0.4 });
    io.observe(el);
    return () => { io.disconnect(); clearTimeout(t); };
  }, []);
  return (
    <div ref={ref} className="sheet overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
        <span className="flex items-center gap-2 text-[13px] font-[600]"><span className={`size-2 ${step >= 1 ? "bg-down pulse" : "bg-ink"}`} aria-hidden />Checkout API</span>
        <Mono className="text-muted">a real first minute · replayed</Mono>
      </div>
      <Trace seed={11} out={step >= 1 ? [[0.86, 1, "down"]] : []} height={88} />
      <ol className="border-t border-line" aria-live="polite">
        {REPLAY.map(([at, who, what, kind], i) => (
          <li key={at} className={`grid grid-cols-[72px_84px_minmax(0,1fr)] gap-3 border-b border-line px-4 py-2 text-[13.5px] transition-opacity duration-300 ${i < step ? "opacity-100" : "opacity-0"}`}>
            <Mono className="text-muted">{at}</Mono>
            <span className={`font-[580] ${kind === "fail" ? "text-down" : ""}`}>{who}</span>
            <span className="text-ink-2">{what}</span>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <span className="text-[13px] text-muted">{step >= REPLAY.length ? "33 seconds from the first failure to a full answer." : "Watching…"}</span>
        <a href="#incident" className="text-[13px] font-[600] underline underline-offset-2">Open this incident</a>
      </div>
    </div>
  );
}

/* ---------- the landing page ---------- */

const QUESTIONS = [
  ["Is it real?", "Every failure is checked again from another region before anyone is woken. One bad network in one city never pages you at 3 a.m.", "regions"],
  ["Is it us, or them?", "Beacon watches Paystack, Stripe, AWS, Cloudflare and 230 more. When yours fails while theirs is degraded, the alert says so.", "them"],
  ["What changed?", "Deploys, flags, DNS, certificates and the responses themselves, lined up against every incident.", "changed"],
  ["Who is affected?", "Which regions, which parts of your product, which journeys. Not just “it's down”.", "who"],
  ["Have customers been told?", "Beacon drafts the update from the facts. One tap publishes it to your status page and every subscriber.", "told"],
];

function Mini({ kind }) {
  if (kind === "regions") return <Regions compact fail={["LOS", "FRA", "IAD"]} />;
  if (kind === "them") return <p className="text-[13px]"><Mark s="slow" word="Paystack degraded" /> <span className="text-muted">· since 10:02</span></p>;
  if (kind === "changed") return <p className="text-[13px]"><Mono>a1b2c3f</Mono> <span className="text-muted">deployed 09:58 · 6 min before</span></p>;
  if (kind === "who") return <RegionMap fail={["LOS", "NBO", "JNB", "LHR", "FRA", "IAD", "GRU", "SIN"]} className="border border-line" />;
  return <p className="bg-down px-2 py-1 text-[12.5px] font-[600] text-white">Checkout is down · we're on it</p>;
}

export function Home() {
  return (
    <div className="min-h-svh">
      <SiteBar />
      <main>
        <section className="wrap grid items-center gap-10 pt-12 pb-16 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-14 lg:pt-20 lg:pb-24">
          <div>
            <Label>Uptime, incidents and status pages</Label>
            <h1 className="h-display mt-4 text-[48px] sm:text-[64px] lg:text-[76px]">The first minute of every outage, answered.</h1>
            <p className="mt-6 max-w-[34em] text-[17px] leading-[1.55] text-ink-2">Beacon checks your sites and APIs from regions around the world, and every result names the city it really ran in. It confirms a failure before it wakes anyone, tells you why and who is affected, and keeps a sealed record your customers can check for themselves.</p>
            <div className="mt-8 flex flex-wrap gap-3"><a href="#welcome" className="btn btn-lg">Start free</a><a href="#incident" className="btn btn-line btn-lg">See an incident</a></div>
            <p className="mt-4 text-[13px] text-muted">Free for 10 monitors. No card. Your first check runs before you finish signing up.</p>
          </div>
          <Replay />
        </section>

        <section id="home-how" className="border-t border-line bg-sheet">
          <div className="wrap py-16 lg:py-24">
            <h2 className="h-title max-w-[18em] text-[34px] md:text-[44px]">Every tool can tell you it's down. Beacon answers the next five questions.</h2>
            <div className="mt-12 grid gap-px border border-line bg-line md:grid-cols-2 xl:grid-cols-5">
              {QUESTIONS.map(([q, a, kind], i) => (
                <div key={q} className="flex flex-col gap-4 bg-sheet p-5">
                  <Mono className="text-muted">0{i + 1}</Mono>
                  <h3 className="h-sub text-[20px]">{q}</h3>
                  <p className="text-[14px] text-ink-2">{a}</p>
                  <div className="mt-auto pt-2"><Mini kind={kind} /></div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="wrap grid gap-10 py-16 lg:grid-cols-2 lg:gap-14 lg:py-24">
          <div>
            <Label>Status pages</Label>
            <h2 className="h-title mt-3 text-[34px] md:text-[44px]">A status page that can't quietly change its story.</h2>
            <p className="mt-5 max-w-[34em] text-[16px] leading-[1.6] text-ink-2">Most status pages can be edited after the fact. On Beacon every update is chained to the one before it, back to the very first. Anyone can press Verify and have their own browser check the whole history, without trusting you or us.</p>
            <a href="#status" className="btn btn-line mt-7">Open a sample status page</a>
          </div>
          <div className="sheet p-5 self-center">
            <div className="flex items-center justify-between gap-3"><span className="text-[14px] font-[600]">Kola Foods status</span><Seal /></div>
            <p className="mt-4 bg-down px-3 py-2 text-[14px] font-[600] text-white">Checkout is down</p>
            {["Storefront", "Checkout", "Payments", "Images"].map((c, i) => (
              <div key={c} className="mt-3">
                <div className="flex justify-between text-[13px]"><span>{c}</span><Mark s={i === 1 || i === 2 ? "down" : "up"} word={i === 1 || i === 2 ? "Down" : "Working"} /></div>
                <div className="mt-1 flex gap-[2px] h-5">{Array.from({ length: 60 }, (_, d) => <span key={d} className={`grow ${(i === 1 && (d === 59 || d === 40)) || (i === 2 && d === 59) ? "bg-down" : "bg-up"} opacity-80`} />)}</div>
              </div>
            ))}
            <p className="mt-4 flex items-center gap-2 text-[13px]"><span className="font-[600]">4,812 entries match.</span><span className="text-muted">Checked in your browser just now.</span></p>
          </div>
        </section>

        <section className="border-t border-line bg-ink text-white">
          <div className="wrap grid gap-10 py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:py-24">
            <div>
              <p className="label text-white/60!">Made for where your customers are</p>
              <h2 className="h-title mt-3 text-[34px] md:text-[44px]">Built for Africa. Paged on WhatsApp. Billed in naira.</h2>
              <ul className="mt-6 grid gap-3 text-[15px] text-white/80">
                <li>Checks from inside Africa, in Lagos, Nairobi and Johannesburg, are coming. Until then every result names the city it really ran in.</li>
                <li>Alerts by SMS through local senders, WhatsApp, voice calls and push, with an Acknowledge button in each.</li>
                <li>Status pages that load in under a second on a slow 3G connection.</li>
                <li>Pay by card or bank transfer, in naira or dollars.</li>
              </ul>
            </div>
            <div className="grid grid-cols-2 gap-px bg-white/10 border border-white/10 self-center">
              {regions.map((r) => (
                <div key={r.code} className="bg-ink p-4"><Mono className="text-white/50">{r.code}</Mono><p className="mt-1 text-[16px] font-[560]">{r.city}</p>{["LOS", "NBO", "JNB"].includes(r.code) && <p className="label mt-1 text-white/50!">Coming</p>}</div>
              ))}
            </div>
          </div>
        </section>

        <section id="home-all" className="wrap py-16 lg:py-24">
          <h2 className="h-title max-w-[20em] text-[34px] md:text-[44px]">Everything the biggest tools have. Nothing left out.</h2>
          <div className="mt-10 grid gap-x-10 gap-y-10 md:grid-cols-2 xl:grid-cols-4">
            {[
              ["Checks", ["Websites and APIs, every 30 s", "Page content and JSON rules", "Multi-step APIs", "Real-browser journeys with screenshots", "Heartbeats for scheduled jobs", "Ports, ping and DNS", "TLS certificates and domain expiry", "Services you depend on"]],
              ["Alerts and on-call", ["Push, SMS, voice, WhatsApp, email", "Slack, Teams, Discord, Telegram", "Signed webhooks, PagerDuty, Opsgenie", "Rotas, overrides and swaps", "Escalation until someone answers", "Quiet hours and grouping", "Sent once, every delivery recorded", "Fair-load view of night pages"]],
              ["Incidents", ["The five answers, automatically", "Sealed timelines", "Acknowledge from anywhere", "Bring in responders", "Jira, Linear and GitHub tickets", "Rollback workflows from the incident", "Postmortems written for you to finish", "Time to acknowledge and resolve"]],
              ["Status and teams", ["Public, private and partner pages", "Your own domain", "Subscribers by email, SMS, webhook, RSS", "Maintenance notices", "Badges, widgets, a notice on your site", "Many languages, approved by a person", "SLA reports with credits", "Roles, SAML, SCIM, audit log, API, Terraform"]],
            ].map(([h, items]) => (
              <div key={h}>
                <h3 className="h-sub border-b border-ink pb-2 text-[17px]">{h}</h3>
                <ul className="mt-2 text-[14px]">{items.map((x) => <li key={x} className="border-b border-line py-2">{x}</li>)}</ul>
              </div>
            ))}
          </div>
        </section>

        <section className="border-t border-line">
          <div className="wrap flex flex-wrap items-end justify-between gap-6 py-16">
            <h2 className="h-title max-w-[16em] text-[34px] md:text-[44px]">Know before your customers do.</h2>
            <div className="flex flex-wrap gap-3"><a href="#welcome" className="btn btn-lg">Start free</a><a href="#pricing" className="btn btn-line btn-lg">See pricing</a></div>
          </div>
        </section>
      </main>
      <SiteFoot />
    </div>
  );
}

/* ---------- pricing ---------- */

export function Pricing() {
  return (
    <div className="min-h-svh">
      <SiteBar />
      <main className="wrap pb-20">
        <h1 className="h-display mt-12 text-[48px] md:text-[64px]">Pricing</h1>
        <p className="mt-3 text-[16px] text-ink-2">Every plan answers the five questions. The bigger plans watch more, and reach more people.</p>
        <div className="mt-10 grid gap-px border border-line bg-line md:grid-cols-2 xl:grid-cols-4">
          {plans.map((p, i) => (
            <div key={p.name} className={`flex flex-col bg-sheet p-5 ${i === 2 ? "outline-2 outline-ink -outline-offset-2" : ""}`}>
              <div className="flex items-baseline justify-between"><h2 className="h-sub text-[20px]">{p.name}</h2>{i === 2 && <Label>Most teams</Label>}</div>
              <p className="text-[13.5px] text-muted">{p.for}</p>
              <p className="mt-5 h-title text-[30px]">{p.price}{p.price.startsWith("[") && <span className="text-[14px] font-[450] text-muted"> a month</span>}</p>
              <ul className="mt-5 grid gap-2 text-[14px]">{p.items.map((x) => <li key={x} className="flex gap-2"><Icon d={I.check} className="mt-1 size-3.5" />{x}</li>)}</ul>
              <a href={i === 3 ? "#home" : "#welcome"} className={`btn mt-auto pt-0 ${i === 2 ? "" : "btn-line"}`} style={{ marginTop: 28 }}>{i === 3 ? "Talk to us" : "Start"}</a>
            </div>
          ))}
        </div>
        <p className="mt-4 text-[13px] text-muted">Prices in naira or dollars. SMS and voice beyond your plan are billed at cost. [Prices to be set.]</p>
      </main>
      <SiteFoot />
    </div>
  );
}

/* ---------- signing in ---------- */

export function SignIn() {
  const [mode, setMode] = useState("in");
  return (
    <div className="min-h-svh grid lg:grid-cols-2">
      <div className="flex flex-col px-5 py-6 sm:px-10">
        <a href="#home"><Wordmark /></a>
        <div className="my-auto w-full max-w-[380px] self-center py-12">
          <h1 className="h-title text-[32px]">{mode === "in" ? "Sign in to Beacon" : "Create your Beacon account"}</h1>
          <p className="mt-2 text-[14px] text-ink-2">{mode === "in" ? "Welcome back." : "Free for 10 monitors. No card."}</p>
          <div className="mt-7 grid gap-2">
            <button className="btn btn-line">Continue with Google</button>
            <button className="btn btn-line">Continue with Microsoft</button>
            <button className="btn btn-line"><Icon d={I.lock} />Use a passkey</button>
          </div>
          <div className="my-6 flex items-center gap-3 text-[12.5px] text-muted"><span className="h-px grow bg-line" />or with email<span className="h-px grow bg-line" /></div>
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); window.location.hash = mode === "in" ? "board" : "welcome"; }}>
            {mode === "up" && <Field label="Your name"><input className="field" defaultValue="Ada Obi" /></Field>}
            <Field label="Work email"><input className="field" type="email" defaultValue="ada@kolafoods.ng" /></Field>
            <Field label="Password"><input className="field" type="password" defaultValue="correct horse battery" /></Field>
            <button className="btn btn-lg">{mode === "in" ? "Sign in" : "Create account"}</button>
          </form>
          <p className="mt-5 text-[13.5px] text-ink-2">{mode === "in" ? "New to Beacon? " : "Already have an account? "}<button className="font-[600] underline underline-offset-2" onClick={() => setMode(mode === "in" ? "up" : "in")}>{mode === "in" ? "Create an account" : "Sign in"}</button></p>
          <p className="mt-2 text-[13px] text-muted">Your company uses SAML? <a href="#signin" className="underline">Sign in with single sign-on</a></p>
        </div>
      </div>
      <aside className="hidden lg:flex flex-col justify-end bg-ink p-10 text-white">
        <Trace seed={11} out={[[0.86, 1, "down"]]} height={160} grid={false} ink="#ffffff" className="opacity-90" />
        <p className="h-title mt-10 text-[30px] max-w-[16em]">“Paged once, with the answer attached. I knew it was Paystack before I opened my laptop.”</p>
        <p className="mt-3 text-[13px] text-white/60">The kind of morning Beacon is built for.</p>
      </aside>
    </div>
  );
}

/* ---------- the first five minutes ---------- */

export function Welcome() {
  const [step, setStep] = useState(1);
  const [ran, setRan] = useState(0);
  useEffect(() => {
    if (ran <= 0 || ran >= regions.length) return;
    const t = setTimeout(() => setRan((v) => v + 1), 260);
    return () => clearTimeout(t);
  }, [ran]);
  const ms = [214, 388, 402, 166, 151, 182, 297, 351];
  return (
    <div className="min-h-svh">
      <header className="border-b border-line bg-sheet"><div className="wrap flex h-14 items-center justify-between"><Wordmark /><Mono className="text-muted">step {step} of 4</Mono></div></header>
      <div className="h-0.5 bg-grid"><div className="h-full bg-ink transition-[width] duration-300" style={{ width: `${step * 25}%` }} /></div>
      <main className="wrap max-w-[860px]! py-12">
        {step === 1 && (
          <section className="rise">
            <h1 className="h-title text-[34px]">What should Beacon watch first?</h1>
            <p className="mt-2 text-[15px] text-ink-2">Paste your website or an API address. We'll check it from 8 regions right now.</p>
            <div className="mt-6 flex flex-wrap gap-2"><input className="field field-mono grow basis-[320px] min-h-[48px]!" defaultValue="https://kolafoods.ng" aria-label="Address to watch" /><button className="btn btn-lg" onClick={() => setRan(1)}>Check it now</button></div>
            {ran > 0 && (
              <div className="mt-8 grid gap-8 md:grid-cols-2">
                <ul className="border-t border-line">
                  {regions.map((r, i) => (
                    <li key={r.code} className={`flex items-center justify-between gap-3 border-b border-line py-2 text-[14px] transition-opacity ${i < ran ? "opacity-100" : "opacity-25"}`}>
                      <span>{r.city} <Mono className="text-muted">{r.code}</Mono></span><span className="flex items-center gap-3"><Mono>{i < ran ? `${ms[i]} ms` : "…"}</Mono>{i < ran ? <Mark s="up" word="200" /> : null}</span>
                    </li>
                  ))}
                </ul>
                <div>
                  <Label>Lagos, in detail</Label>
                  <Waterfall className="mt-3" total="214 ms" rows={[["DNS", 12], ["Connect", 28], ["TLS", 46], ["Waiting", 104], ["Download", 24]]} />
                  {ran >= regions.length && <p className="mt-5 text-[15px] rise"><span className="font-[600]">Every region answered.</span> Beacon will check again every 30 seconds.</p>}
                </div>
              </div>
            )}
          </section>
        )}
        {step === 2 && (
          <section className="rise">
            <h1 className="h-title text-[34px]">Who should hear about it?</h1>
            <p className="mt-2 text-[15px] text-ink-2">When it's really down, Beacon tells this person once, then keeps trying until someone answers.</p>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <Field label="Your phone, for SMS and WhatsApp"><input className="field field-mono" defaultValue="+234 803 555 4417" /></Field>
              <Field label="Your email"><input className="field" defaultValue="ada@kolafoods.ng" /></Field>
            </div>
            <div className="mt-5 flex flex-wrap gap-2"><button className="btn btn-line">Connect Slack</button><button className="btn btn-line">Get the Beacon app</button><button className="btn btn-line">Send me a test alert</button></div>
          </section>
        )}
        {step === 3 && (
          <section className="rise">
            <h1 className="h-title text-[34px]">Your status page is ready.</h1>
            <p className="mt-2 text-[15px] text-ink-2">It already shows what you're watching. Put it on your own domain whenever you like.</p>
            <div className="mt-6 sheet p-5"><div className="flex items-center justify-between"><span className="font-[600]">Kola Foods status</span><Mono className="text-muted">kolafoods.beacon.page</Mono></div><p className="mt-4 bg-up px-3 py-2 text-[14px] font-[600] text-white">Everything is working</p><div className="mt-4 flex gap-[2px] h-6">{Array.from({ length: 60 }, (_, d) => <span key={d} className="grow bg-up opacity-80" />)}</div></div>
          </section>
        )}
        {step === 4 && (
          <section className="rise">
            <h1 className="h-title text-[34px]">Bring in your team.</h1>
            <p className="mt-2 text-[15px] text-ink-2">They'll share the on-call rota and see every incident's evidence.</p>
            <textarea className="field mt-6 min-h-24" defaultValue={"tunde@kolafoods.ng\nchioma@kolafoods.ng\nfemi@kolafoods.ng"} aria-label="Emails to invite" />
          </section>
        )}
        <div className="mt-10 flex justify-between border-t border-line pt-5">
          <button className="btn btn-ghost" onClick={() => setStep(Math.max(1, step - 1))} disabled={step === 1}>Back</button>
          {step < 4 ? <button className="btn" onClick={() => setStep(step + 1)}>{step === 1 && ran === 0 ? "Skip for now" : "Continue"}</button> : <a href="#board" className="btn">Open my board</a>}
        </div>
      </main>
    </div>
  );
}

/* ---------- the page that wakes you, on your phone, at night ---------- */

export function PageAlert() {
  const [ack, setAck] = useState(false);
  return (
    <div className="min-h-svh bg-night text-white">
      <main className="mx-auto flex min-h-svh max-w-[430px] flex-col px-5 pt-8 pb-6">
        <div className="flex items-center justify-between"><Wordmark light /><Mono className="text-white/50">{incident.id}</Mono></div>
        <div className="mt-10">
          <p className="flex items-center gap-2 text-[13px] font-[600] text-[#ff6b5e]"><span className="size-2 bg-down pulse" aria-hidden />{ack ? "Acknowledged by you" : "Major · 6 min · paging you"}</p>
          <h1 className="h-display mt-3 text-[44px]">Checkout API is down</h1>
          <p className="mt-3 text-[15px] text-white/75">Confirmed from Lagos, Frankfurt and Virginia. 503 since 10:03.</p>
        </div>
        <dl className="mt-8 border-t border-white/15 text-[14px]">
          {[["Likely cause", "Paystack, degraded since 10:02"], ["Changed before", "Deploy a1b2c3f by Tunde, 09:58"], ["Affected", "Checkout and Payments, everywhere"], ["Customers", "Update drafted, not published"]].map(([k, v]) => (
            <div key={k} className="grid grid-cols-[118px_minmax(0,1fr)] gap-3 border-b border-white/15 py-2.5"><dt className="text-white/55">{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>
        <div className="mt-auto grid gap-2 pt-10">
          {ack ? (
            <>
              <p className="text-[14px] text-white/75 rise">The call is cancelled. #inc-418 is open in Slack. Femi won't be woken.</p>
              <a href="#incident" className="btn btn-lg bg-white! text-ink! border-white!">Open the evidence</a>
              <a href="#incident" className="btn btn-lg btn-line bg-transparent! text-white! border-white/30!">Publish the customer update</a>
            </>
          ) : (
            <>
              <button className="btn btn-lg btn-red min-h-[56px]! text-[16px]!" onClick={() => setAck(true)}>Acknowledge</button>
              <div className="grid grid-cols-2 gap-2"><button className="btn btn-lg bg-transparent! border-white/30! text-white!">Bring in Femi</button><a href="#incident" className="btn btn-lg bg-transparent! border-white/30! text-white!">Evidence</a></div>
              <p className="mt-1 text-center text-[12.5px] text-white/50">If nobody acknowledges, Beacon calls you at 10:09.</p>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
