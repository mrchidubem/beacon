// Sample data from the approved design: one imaginary company, Kola Foods. Used ONLY by the website and by
// screens marked "Coming", never mixed with an organisation's real data.

export const org = { name: "Kola Foods", slug: "kolafoods", plan: "Business", domain: "status.kolafoods.ng" };
export const now = "10:10 WAT";

export const people = [
  { id: "ada", name: "Ada Obi", role: "Owner", title: "Head of engineering", phone: "+234 803 ••• 4417", oncall: "primary" },
  { id: "tunde", name: "Tunde Bakare", role: "Admin", title: "Backend engineer" },
  { id: "chioma", name: "Chioma Eze", role: "Responder", title: "Platform engineer" },
  { id: "femi", name: "Femi Adeyemi", role: "Responder", title: "Backend engineer", oncall: "secondary" },
  { id: "blessing", name: "Blessing Okon", role: "Viewer", title: "Customer support lead" },
];

// where Beacon checks from; x/y place each city on a small map (0–100)
export const regions = [
  { code: "LOS", city: "Lagos", x: 49.5, y: 52 },
  { code: "NBO", city: "Nairobi", x: 60, y: 55 },
  { code: "JNB", city: "Johannesburg", x: 57, y: 70 },
  { code: "LHR", city: "London", x: 46, y: 25 },
  { code: "FRA", city: "Frankfurt", x: 54, y: 31 },
  { code: "IAD", city: "Virginia", x: 27, y: 35 },
  { code: "GRU", city: "São Paulo", x: 35, y: 68 },
  { code: "SIN", city: "Singapore", x: 78, y: 54 },
];

export const kinds = {
  http: "Website or API",
  keyword: "Page content",
  api: "Multi-step API",
  browser: "Browser journey",
  tcp: "Port",
  ping: "Ping",
  dns: "DNS record",
  ssl: "TLS certificate",
  domain: "Domain expiry",
  heartbeat: "Heartbeat",
  dependency: "Dependency",
};

export const monitors = [
  { id: "checkout", name: "Checkout API", kind: "http", target: "https://api.kolafoods.ng/v2/checkout/health", group: "Checkout", status: "down", uptime: "99.82", p95: "1,240", every: "30 s", seed: 11, out: [[0.86, 1, "down"]], since: "6 min" },
  { id: "journey", name: "Buy a product", kind: "browser", target: "6 steps · kolafoods.ng → pay", group: "Checkout", status: "down", uptime: "99.71", p95: "8.4 s", every: "5 min", seed: 4, out: [[0.87, 1, "down"]], since: "5 min" },
  { id: "search", name: "Product search", kind: "api", target: "https://api.kolafoods.ng/v2/search?q=rice", group: "Storefront", status: "slow", uptime: "99.95", p95: "1,870", every: "1 min", seed: 7, out: [[0.55, 0.6, "warn"], [0.9, 1, "warn"]], since: "22 min" },
  { id: "storefront", name: "Storefront", kind: "keyword", target: "https://kolafoods.ng · contains “Add to basket”", group: "Storefront", status: "up", uptime: "99.99", p95: "310", every: "30 s", seed: 2, out: [] },
  { id: "webhook", name: "Paystack webhook receiver", kind: "http", target: "POST https://api.kolafoods.ng/hooks/paystack", group: "Payments", status: "up", uptime: "100.00", p95: "180", every: "1 min", seed: 9, out: [] },
  { id: "signin", name: "Sign-in", kind: "http", target: "https://kolafoods.ng/api/session", group: "Accounts", status: "up", uptime: "99.98", p95: "240", every: "1 min", seed: 5, out: [[0.3, 0.32, "warn"]] },
  { id: "images", name: "Images CDN", kind: "http", target: "https://img.kolafoods.ng/health.png", group: "Edge", status: "up", uptime: "100.00", p95: "64", every: "1 min", seed: 3, out: [] },
  { id: "dns", name: "kolafoods.ng DNS", kind: "dns", target: "A, AAAA, MX · 4 resolvers", group: "Edge", status: "up", uptime: "100.00", p95: "22", every: "5 min", seed: 8, out: [] },
  { id: "tls", name: "TLS certificate", kind: "ssl", target: "kolafoods.ng · renews in 23 days", group: "Edge", status: "up", uptime: "100.00", p95: "—", every: "1 h", seed: 1, out: [] },
  { id: "domain", name: "Domain kolafoods.ng", kind: "domain", target: "expires 9 Jun 2027 · 214 days", group: "Edge", status: "up", uptime: "100.00", p95: "—", every: "1 day", seed: 6, out: [] },
  { id: "smtp", name: "Order email server", kind: "tcp", target: "smtp.kolafoods.ng:587", group: "Internal", status: "up", uptime: "99.97", p95: "41", every: "1 min", seed: 10, out: [] },
  { id: "admin", name: "Admin dashboard", kind: "http", target: "https://admin.kolafoods.ng", group: "Internal", status: "paused", uptime: "—", p95: "—", every: "paused", seed: 12, out: [] },
];

export const heartbeats = [
  { name: "Nightly backup", schedule: "every day at 02:00", grace: "30 min", last: "02:04 today", status: "up", note: "took 4 min 12 s" },
  { name: "Stock sync", schedule: "every 15 min", grace: "5 min", last: "09:48", status: "late", note: "7 min late" },
  { name: "Invoice run", schedule: "every day at 06:00", grace: "15 min", last: "06:01 today", status: "up", note: "took 52 s" },
  { name: "Search reindex", schedule: "every hour", grace: "10 min", last: "10:00", status: "up", note: "took 3 min 40 s" },
  { name: "Abandoned-basket emails", schedule: "every 30 min", grace: "10 min", last: "10:00", status: "up", note: "sent 118" },
];

export const dependencies = [
  { name: "Paystack", what: "Payments", status: "slow", said: "Elevated error rates on transaction initialise", since: "10:02", ours: "Checkout API, Buy a product", match: "92% of failing checks stop at the payment step" },
  { name: "Cloudflare", what: "DNS, proxy and CDN", status: "up", said: "All systems operational", since: "—", ours: "Images CDN, kolafoods.ng DNS" },
  { name: "Amazon Web Services · eu-west-1", what: "Servers and database", status: "up", said: "Service is operating normally", since: "—", ours: "Checkout API, Product search, Sign-in" },
  { name: "Termii", what: "SMS one-time codes", status: "up", said: "All systems operational", since: "—", ours: "Sign-in" },
  { name: "Google Maps Platform", what: "Delivery address lookup", status: "up", said: "No issues", since: "—", ours: "Checkout API" },
];

export const changes = [
  { at: "09:58", kind: "Deploy", who: "Tunde Bakare", what: "checkout: retry Paystack on 502", ref: "a1b2c3f", source: "GitHub · kola/checkout", near: true },
  { at: "09:30", kind: "Feature flag", who: "Chioma Eze", what: "new-checkout: 25% → 50% of shoppers", ref: "flag", source: "Webhook" },
  { at: "08:40", kind: "DNS", who: "Beacon noticed", what: "A record api.kolafoods.ng 102.88.12.4 → 102.88.12.9", ref: "dns", source: "Seen from 4 resolvers" },
  { at: "06:15", kind: "Response", who: "Beacon noticed", what: "Storefront page grew 412 KB → 1.9 MB", ref: "size", source: "Storefront check" },
  { at: "Yesterday 23:10", kind: "Certificate", who: "Beacon noticed", what: "TLS certificate renewed, valid to 30 Nov 2026", ref: "tls", source: "TLS certificate check" },
  { at: "Yesterday 17:22", kind: "Deploy", who: "Femi Adeyemi", what: "search: cache popular queries", ref: "9e8d7c6", source: "GitHub · kola/search" },
];

// the open incident, as its sealed timeline shows it
export const incident = {
  id: "INC-418",
  title: "Checkout API answering 503",
  opened: "10:04:12",
  for: "6 min",
  status: "open",
  severity: "Major",
  cause: { name: "Paystack", detail: "degraded since 10:02 · 92% of failing checks stop at the payment step", confidence: "Likely" },
  changed: { what: "Deploy a1b2c3f · checkout: retry Paystack on 502", who: "Tunde Bakare", when: "09:58, 6 min before" },
  affected: { components: "Checkout, Payments", regions: "8 of 8 regions", journeys: "Buy a product fails at step 4 · Pay" },
  timeline: [
    { at: "10:03:41", who: "Beacon · Lagos", what: "Check failed: 503 Service Unavailable in 1,204 ms", kind: "fail" },
    { at: "10:03:52", who: "Beacon · Frankfurt", what: "Confirmed from a second region: 503", kind: "fail" },
    { at: "10:04:03", who: "Beacon · Virginia", what: "Confirmed from a third region: 503", kind: "fail" },
    { at: "10:04:12", who: "Beacon", what: "Incident opened: 3 failures in a row, 3 regions agree", kind: "open" },
    { at: "10:04:13", who: "Beacon", what: "Alerts sent once: push and SMS to Ada Obi, Slack #ops, signed webhook", kind: "alert" },
    { at: "10:04:13", who: "Beacon", what: "Likely cause found: Paystack degraded since 10:02", kind: "cause" },
    { at: "10:04:14", who: "Beacon", what: "Status page update drafted, waiting for a person to publish", kind: "draft" },
    { at: "10:05:30", who: "Beacon", what: "Buy a product journey failed at step 4 · Pay", kind: "fail" },
  ],
  seal: { n: 4812, hash: "9f3a 61e0 b7c4 2d18 ⋯ 0c21" },
};

export const incidents = [
  { id: "INC-418", title: "Checkout API answering 503", status: "Open", severity: "Major", opened: "Today 10:04", took: "6 min so far", ack: "—", cause: "Paystack degraded" },
  { id: "INC-417", title: "Product search slow", status: "Resolved", severity: "Minor", opened: "Today 09:48", took: "18 min", ack: "2 min", cause: "Cache miss after deploy 9e8d7c6" },
  { id: "INC-416", title: "Stock sync heartbeat late", status: "Resolved", severity: "Minor", opened: "Yesterday 21:15", took: "12 min", ack: "4 min", cause: "Job queue backlog" },
  { id: "INC-415", title: "Storefront down", status: "Resolved", severity: "Major", opened: "3 Nov 14:02", took: "4 min", ack: "1 min", cause: "Deploy rolled back" },
  { id: "INC-414", title: "Sign-in slow in Lagos", status: "Resolved", severity: "Minor", opened: "1 Nov 08:30", took: "26 min", ack: "3 min", cause: "Termii SMS delays" },
  { id: "INC-413", title: "Images CDN errors in São Paulo", status: "Resolved", severity: "Minor", opened: "29 Oct 19:41", took: "9 min", ack: "2 min", cause: "Cloudflare regional issue" },
];

export const channels = [
  { name: "Push to the Beacon app", group: "People", on: true, note: "Ada Obi, Femi Adeyemi" },
  { name: "SMS", group: "People", on: true, note: "Through Termii, Twilio or your own sender ID" },
  { name: "Voice call", group: "People", on: true, note: "Reads the alert aloud; press 1 to acknowledge" },
  { name: "WhatsApp", group: "People", on: true, note: "Approved message template, with an Acknowledge button" },
  { name: "Email", group: "People", on: true, note: "From alerts@beacon" },
  { name: "Slack", group: "Team chat", on: true, note: "#ops · opens an incident channel" },
  { name: "Microsoft Teams", group: "Team chat", on: false, note: "" },
  { name: "Discord", group: "Team chat", on: false, note: "" },
  { name: "Telegram", group: "Team chat", on: false, note: "" },
  { name: "Signed webhook", group: "Systems", on: true, note: "HMAC-SHA256 over the timestamp and body" },
  { name: "PagerDuty", group: "Systems", on: false, note: "" },
  { name: "Opsgenie", group: "Systems", on: false, note: "" },
  { name: "Jira", group: "Work tracking", on: true, note: "Opens a ticket for every Major incident" },
  { name: "Linear", group: "Work tracking", on: false, note: "" },
  { name: "GitHub Issues", group: "Work tracking", on: false, note: "" },
];

export const deliveries = [
  { at: "10:04:13.204", to: "Ada Obi", via: "Push", event: "incident.opened", status: "Delivered", attempt: "1", proof: "receipt 7c1e" },
  { at: "10:04:13.311", to: "Ada Obi", via: "SMS +234 803 ••• 4417", event: "incident.opened", status: "Delivered", attempt: "1", proof: "Termii 88a1" },
  { at: "10:04:13.402", to: "#ops", via: "Slack", event: "incident.opened", status: "Delivered", attempt: "1", proof: "ts 1794 …" },
  { at: "10:04:13.520", to: "hooks.kolafoods.ng", via: "Webhook", event: "incident.opened", status: "Delivered", attempt: "2", proof: "200 after a 502 · signed" },
  { at: "10:09:13.000", to: "Ada Obi", via: "Voice call", event: "escalation.step2", status: "Waiting", attempt: "—", proof: "at 10:09 if not acknowledged" },
];

export const components = [
  { name: "Storefront", status: "up" },
  { name: "Product search", status: "slow" },
  { name: "Checkout", status: "down" },
  { name: "Payments", status: "down" },
  { name: "Accounts and sign-in", status: "up" },
  { name: "Images", status: "up" },
  { name: "Order emails", status: "up" },
];

// Prices set 8 Nov 2026 against UptimeRobot (about $7-29), Better Stack (from about $29), Instatus ($20) and
// Statuspage ($29-399). Naira prices are their own round prices, not a daily conversion. Every line is something
// Beacon does today; what isn't built yet says "Soon" and is never counted as part of the price.
export const plans = [
  { name: "Free", price: "$0", naira: "₦0", for: "One person, one product", items: ["10 monitors, checked every 5 minutes", "Checks from 3 regions", "Email, Slack, Discord and Telegram alerts", "1 status page", "2 people"] },
  { name: "Team", price: "$15", naira: "₦19,000", monthly: true, for: "A small team that's on call", items: ["50 monitors, every minute", "A failure confirmed from 2 regions before anyone is woken", "On-call rotas and escalation", "Multi-step API checks, heartbeats, certificate and domain expiry", "Status page with email subscribers and maintenance notices", "10 people", "Soon · SMS and WhatsApp alerts"] },
  { name: "Business", price: "$49", naira: "₦65,000", monthly: true, for: "Products customers pay for", items: ["200 monitors, every 30 seconds", "Dependencies and What changed in every incident", "SLA reports and postmortems", "3 status pages, sealed history anyone can verify", "Audit log and API keys", "Unlimited people", "Soon · your own domain and private status pages"] },
  { name: "Enterprise", price: "Talk to us", for: "Many teams, strict rules", items: ["More monitors and faster checks", "Help moving from another tool", "Soon · single sign-on (SAML)", "Soon · checks from inside Africa and from your own network"] },
];

export const audit = [
  { at: "Today 10:04", who: "Beacon", what: "Opened incident INC-418", where: "—" },
  { at: "Today 09:31", who: "Chioma Eze", what: "Changed escalation policy “Checkout” step 2 from 10 to 5 minutes", where: "102.89.34.117 · Lagos" },
  { at: "Today 08:02", who: "Ada Obi", what: "Started on-call shift, primary", where: "Beacon app · iPhone" },
  { at: "Yesterday 18:40", who: "Tunde Bakare", what: "Created API key “ci-deploys” (write: changes)", where: "102.89.34.117 · Lagos" },
  { at: "Yesterday 16:12", who: "Ada Obi", what: "Invited Blessing Okon as Viewer", where: "102.89.34.117 · Lagos" },
  { at: "5 Nov 11:20", who: "Ada Obi", what: "Required two-step sign-in for everyone", where: "102.89.34.117 · Lagos" },
  { at: "4 Nov 09:05", who: "Femi Adeyemi", what: "Paused monitor “Admin dashboard” until 10 Nov", where: "41.58.12.9 · Abuja" },
];

// deterministic numbers for every trace, so the screens never change between loads
export function series(seed, n = 96, base = 200, spread = 60) {
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const out = [];
  let v = base;
  for (let i = 0; i < n; i++) {
    v += (rnd() - 0.5) * spread;
    v = Math.max(base * 0.55, Math.min(base * 1.6, v));
    out.push(v + (rnd() > 0.96 ? spread * 2.2 * rnd() : 0));
  }
  return out;
}
