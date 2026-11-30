// The whole product, live, in a real browser: sign up, watch a working site and a broken one, wait for a real
// incident, acknowledge it, tell customers, verify the public history, use every settings screen, sign out and in.
// Then every screen at computer and phone widths: no sideways scrolling, no errors. Screenshots go to ./review.
// Run: node live.mjs [base]   (default https://beacon-core.josephbeacon.workers.dev)
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const require = createRequire("C:/Users/dubicventures/my-world/ajo/package.json");
const { chromium } = require("@playwright/test");

const BASE = process.argv[2] ?? "https://beacon-core.josephbeacon.workers.dev";
const OUT = new URL("./review/", import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1");
mkdirSync(OUT, { recursive: true });
const stamp = Date.now().toString(36);
const email = `live-${stamp}@example.com`;
let password = "correct horse battery staple";
const results = [];
const step = async (name, fn) => {
  const t = Date.now();
  try {
    await fn();
    results.push(["ok", name, Date.now() - t]);
    console.log(`ok   ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  } catch (e) {
    results.push(["FAIL", name, e.message.split("\n")[0]]);
    console.log(`FAIL ${name}: ${e.message.split("\n").slice(0, 3).join(" | ")}`);
    await page.screenshot({ path: `${OUT}fail-${results.length}.jpg`, quality: 60, type: "jpeg", fullPage: true }).catch(() => {});
  }
};

const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(`${page.url()} ${e.message.slice(0, 160)}`));
// the API's 404 for a deliberately fake Acknowledge, invitation or reset link is the expected answer, not a fault
page.on("console", (m) => m.type() === "error" && !(/\/(a|invite|reset)\//.test(page.url()) && m.text().includes("status of 404")) && errors.push(`${page.url()} ${m.text().slice(0, 160)}`));
page.setDefaultTimeout(20_000);
let slug = "";

await step("sign up through the page", async () => {
  await page.goto(`${BASE}/signup`);
  await page.getByLabel("Your name").fill("Ada Live");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByLabel("Company or team").fill(`Live ${stamp}`);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/\/welcome\//, { timeout: 30_000 });
  slug = page.url().split("/welcome/")[1];
});

await step("welcome 1: watch example.com, first results arrive from real regions", async () => {
  await page.getByLabel("Address to watch").fill("https://example.com/");
  await page.getByRole("button", { name: "Start watching" }).click();
  await page.getByText(/ran in /).first().waitFor({ timeout: 90_000 });
  console.log("     ", (await page.locator("main ul").first().innerText()).replace(/\n/g, " | "));
});

// real email is switched on: the test never gives Beacon a made-up address, because bounces hurt the sending domain
await step("welcome 2–4: skip email, the status page, finish", async () => {
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Email for alerts").waitFor();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByText(`/s/${slug}`).waitFor();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("link", { name: "Open my board" }).click();
  await page.waitForURL(new RegExp(`/o/${slug}$`));
  await page.getByText("example.com", { exact: false }).first().waitFor();
});

await step("the board's checklist, keyboard shortcuts and the command bar", async () => {
  await page.getByText("Get Beacon ready").waitFor();
  await page.keyboard.press("?");
  await page.getByRole("dialog", { name: "Keyboard shortcuts" }).waitFor();
  await page.keyboard.press("Escape");
  await page.keyboard.press("g");
  await page.keyboard.press("i");
  await page.waitForURL(new RegExp(`/o/${slug}/incidents$`));
  await page.keyboard.press("Control+k");
  await page.getByRole("dialog", { name: "Command bar" }).getByLabel("Search").fill("board");
  await page.keyboard.press("Enter");
  await page.waitForURL(new RegExp(`/o/${slug}$`));
});

await step("your own contact, a rota with you on call, and an escalation policy", async () => {
  await page.goto(`${BASE}/o/${slug}/settings/account`);
  // a webhook contact that answers 404: escalation reaches it, and its failure is recorded honestly
  await page.getByLabel("Kind").selectOption("webhook");
  await page.getByLabel("Webhook URL").fill(`${BASE}/health`);
  await page.getByRole("button", { name: "Add my contact" }).click();
  await page.getByText(`${BASE}/health`, { exact: true }).waitFor();
  await page.getByRole("button", { name: "Send a test" }).click();
  await page.getByText(/Not delivered: webhook answered 404/).waitFor();
  await page.goto(`${BASE}/o/${slug}/oncall`);
  await page.getByLabel("Name", { exact: true }).fill("Live rota");
  await page.getByLabel("Ada Live").check();
  await page.getByRole("button", { name: "Make the rota" }).click();
  await page.getByText(/Ada Live is on call until/).waitFor();
  await page.goto(`${BASE}/o/${slug}/settings/escalation`);
  await page.getByRole("button", { name: "New policy" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Live policy");
  await page.getByLabel("Tell").selectOption({ label: "On call for Live rota" });
  await page.getByRole("button", { name: "Add a step" }).click();
  await page.getByLabel("Tell").nth(1).selectOption({ label: "Ada Live" });
  await page.getByRole("button", { name: "Make the policy" }).click();
  // the saved policy, not the form's own preview of it
  await page.getByText("used by no monitor yet").waitFor();
});

await step("new monitor: test before saving shows the real 404, then save", async () => {
  await page.goto(`${BASE}/o/${slug}/monitors/new`);
  await page.getByLabel("URL", { exact: true }).fill("https://example.com/this-page-does-not-exist");
  await page.getByLabel("Name", { exact: true }).fill("Broken page");
  await page.getByLabel("Check every").selectOption("30");
  await page.getByLabel("Show it as").fill("Website");
  await page.getByLabel("Escalation policy").selectOption({ label: "Live policy" });
  await page.getByRole("button", { name: "Test it now" }).click();
  await page.getByText(/Failed/).waitFor();
  await page.getByRole("button", { name: "Save and start watching" }).click();
  await page.getByText(/^Watching. The first checks/).waitFor();
  await page.waitForURL(/\/monitors\/[0-9a-f-]{36}$/);
  await page.getByRole("heading", { name: "Broken page" }).waitFor();
});

let incidentUrl = "";
await step("a real incident opens on its own (up to 3 min)", async () => {
  await page.goto(`${BASE}/o/${slug}`);
  const badge = page.locator("header a", { hasText: /incident/ });
  await badge.waitFor({ timeout: 180_000 });
  await badge.click();
  await page.waitForURL(/\/incidents\/\d+$/);
  incidentUrl = page.url();
  await page.getByText("Is it real?").waitFor();
});

await step("escalation step 1 pages the person on call, then they acknowledge and publish an update", async () => {
  await page.getByText(/Step 1: told Ada Live/).waitFor({ timeout: 120_000 });
  await page.getByRole("button", { name: "Acknowledge" }).first().click();
  await page.getByRole("button", { name: "Acknowledged" }).waitFor();
  await page.getByLabel("Status update").fill(`Live test update ${stamp}: the broken page is broken on purpose.`);
  await page.getByRole("button", { name: "Publish update" }).click();
  await page.getByText(`“Live test update ${stamp}`).first().waitFor();
  await page.getByText(/acknowledged by Ada Live/).first().waitFor();
});

await step("the incident replay plays the outage back, the five answers lighting up", async () => {
  await page.goto(incidentUrl);
  await page.getByRole("button", { name: "Replay" }).click();
  const film = page.getByRole("dialog", { name: /Replay of incident/ });
  await film.getByText("Incident opened").waitFor({ timeout: 30_000 });
  await film.getByText(/Acknowledged by Ada Live/).waitFor({ timeout: 30_000 });
  await page.keyboard.press("Escape");
  await film.waitFor({ state: "detached" });
});

await step("light and dark: the switch changes the app at once, and is remembered", async () => {
  await page.goto(`${BASE}/o/${slug}/settings/account`);
  await page.getByRole("radiogroup", { name: "Appearance" }).first().getByRole("radio", { name: "Light" }).click();
  if (!(await page.evaluate(() => document.documentElement.classList.contains("theme-light")))) throw new Error("light didn't apply");
  await page.reload();
  await page.getByText("Your account").first().waitFor();
  if (!(await page.evaluate(() => document.documentElement.classList.contains("theme-light")))) throw new Error("light wasn't remembered");
  await page.goto(`${BASE}/`);
  if (await page.evaluate(() => document.documentElement.classList.contains("theme-light"))) throw new Error("the website went light too");
  await page.goto(`${BASE}/o/${slug}/settings/account`);
  await page.getByRole("radiogroup", { name: "Appearance" }).first().getByRole("radio", { name: "Dark" }).click();
});

await step("an Acknowledge link that isn't genuine is refused politely", async () => {
  await page.goto(`${BASE}/a/123.notarealsignature`);
  await page.getByText("This link doesn't work.").waitFor();
});

await step("the phone view of the incident", async () => {
  await page.goto(`${incidentUrl}/page`);
  await page.getByRole("link", { name: "Open the evidence" }).waitFor();
});

await step("the public status page shows it down, with the update, and the history verifies", async () => {
  await page.goto(`${BASE}/s/${slug}`);
  await page.getByText(/Website is down/).waitFor();
  await page.getByText(`Live test update ${stamp}`).waitFor();
  // the public never sees the monitor's name or the error, only what was published
  const shown = await page.locator("body").innerText();
  if (shown.includes("Broken page") || shown.includes("404")) throw new Error("the public page shows a private detail");
  await page.getByRole("link", { name: "Full timeline" }).first().click();
  const history = await page.locator("main").innerText();
  if (history.includes("Broken page") || history.includes("expected 200") || history.includes("Ada Live")) throw new Error("the public history shows a private detail");
  await page.getByRole("button", { name: "Verify in my browser" }).click();
  await page.getByText(/entries match/).waitFor();
});

await step("maintenance: plan a window, see it announced on the public status page", async () => {
  await page.goto(`${BASE}/o/${slug}/settings/maintenance`);
  await page.getByLabel("What").fill("Database upgrade");
  await page.getByLabel("Tell your customers (optional)").fill("Checkout may pause for a few minutes.");
  await page.getByRole("button", { name: "Plan it" }).click();
  await page.getByText(/^Planned. It's on your status page now./).waitFor();
  await page.goto(`${BASE}/s/${slug}`);
  await page.getByText(/Planned maintenance: Database upgrade/).waitFor();
});

await step("a heartbeat: make it, check in for real, see the check-in", async () => {
  await page.goto(`${BASE}/o/${slug}/monitors/new?type=heartbeat`);
  await page.getByLabel("Name", { exact: true }).fill("Nightly backup");
  await page.getByRole("button", { name: "Make the heartbeat" }).click();
  const url = (await page.locator("main .mono", { hasText: "/hb/" }).first().innerText()).trim();
  const r = await page.request.get(url);
  if (r.status() !== 200) throw new Error(`check-in answered ${r.status()}`);
  await page.getByRole("link", { name: "Open the heartbeat" }).click();
  await page.getByText("Checked in").first().waitFor({ timeout: 20_000 });
});

await step("domain and certificate expiry: real readings from the registry and the public logs", async () => {
  for (const [type, host] of [["domain", "example.com"], ["tls", "example.com"]]) {
    await page.goto(`${BASE}/o/${slug}/monitors/new?type=${type}`);
    await page.getByLabel(type === "domain" ? "Registered domain" : "Name on the certificate").fill(host);
    await page.getByRole("button", { name: "Start watching" }).click();
    await page.waitForURL(/\/monitors\/[0-9a-f-]{36}$/);
    // the reading arrives with the next minute's sweep: a date, or an honest note saying why it couldn't be read
    let got = "";
    for (let i = 0; i < 24 && !got; i++) {
      await page.waitForTimeout(5000);
      await page.reload();
      // the page loads its data after it appears: read it once it has
      await page.waitForLoadState("networkidle").catch(() => {});
      await page.waitForTimeout(800);
      const text = await page.locator("main").innerText();
      if (/Days left\s+-?\d+/.test(text)) got = "date";
      else if (text.includes("couldn't read it last time")) got = "note";
    }
    if (!got) throw new Error(`no ${type} reading within 2 minutes`);
    console.log(`      ${type}: ${got}`);
  }
});

let apiPath = "";
await step("a multi-step API check: two steps passing a value along, run before saving, then run by the regions", async () => {
  await page.goto(`${BASE}/o/${slug}/monitors/new?type=api`);
  await page.getByLabel("Step 1: name").fill("Read a user");
  await page.getByLabel("Method").first().selectOption("GET");
  await page.getByLabel("URL", { exact: true }).first().fill("https://jsonplaceholder.typicode.com/users/1");
  await page.getByRole("button", { name: "Keep a value from the answer" }).first().click();
  await page.getByLabel("Value name").first().fill("user");
  await page.getByLabel("Where it is in the answer").first().fill("$.id");
  await page.getByRole("button", { name: "Add a step" }).click();
  await page.getByLabel("Step 2: name").fill("Their posts");
  await page.getByLabel("URL", { exact: true }).nth(1).fill("https://jsonplaceholder.typicode.com/posts?userId={{user}}");
  await page.getByLabel("The answer contains (optional)").nth(1).fill("userId");
  await page.getByLabel("Name", { exact: true }).fill("User journey");
  await page.getByRole("button", { name: "Run the steps now" }).click();
  await page.getByText("All steps passed").waitFor({ timeout: 30_000 });
  await page.getByText(/kept user/).first().waitFor();
  await page.getByRole("button", { name: "Save and start watching" }).click();
  await page.waitForURL(/\/monitors\/[0-9a-f-]{36}$/);
  apiPath = new URL(page.url()).pathname;
  await page.getByText("2 steps · starts at").waitFor();
  // the regional checkers claim it within seconds: wait for their first run to show
  let ran = false;
  for (let i = 0; i < 24 && !ran; i++) {
    await page.waitForTimeout(5000);
    await page.reload();
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(800);
    ran = /The steps, at the last run[\s\S]*· passed/.test(await page.locator("main").innerText());
  }
  if (!ran) throw new Error("no passing run from a region within 2 minutes");
});

await step("email subscribers: the public page offers it; false confirm and unsubscribe links are refused politely (nobody is emailed)", async () => {
  await page.goto(`${BASE}/s/${slug}`);
  await page.getByRole("heading", { name: "Get updates by email" }).waitFor();
  await page.goto(`${BASE}/s/${slug}/confirm/not-a-real-token-123`);
  await page.getByRole("button", { name: "Confirm my subscription" }).click();
  await page.getByText(/This link has expired/).waitFor();
  await page.goto(`${BASE}/s/${slug}/unsubscribe/00000000-0000-4000-8000-000000000000.notasignatureatall`);
  await page.getByRole("button", { name: "Unsubscribe" }).click();
  await page.getByText(/isn't valid/).waitFor();
  await page.goto(`${BASE}/o/${slug}/status-pages`);
  await page.getByText(/0 confirmed/).waitFor();
});

await step("what changed: record a deploy", async () => {
  await page.goto(`${BASE}/o/${slug}/changes`);
  await page.getByLabel("What changed").fill("live test deploy");
  await page.getByLabel("Reference (optional)").fill("abc1234");
  await page.getByRole("button", { name: "Record it" }).click();
  await page.getByText("live test deploy").first().waitFor();
});

await step("dependencies: link Flutterwave to the working monitor", async () => {
  await page.goto(`${BASE}/o/${slug}/dependencies`);
  await page.getByRole("button", { name: "Flutterwave" }).click();
  await page.getByLabel("Used by").selectOption({ label: "example.com" });
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByText("https://status.flutterwave.com/api/v2/status.json").waitFor();
});

await step("API keys: create one (shown once), then revoke it", async () => {
  await page.goto(`${BASE}/o/${slug}/settings/developers`);
  await page.getByLabel("Name", { exact: true }).fill("live-test");
  await page.getByRole("button", { name: "New API key" }).click();
  const key = (await page.locator("pre", { hasText: "bk_live_" }).first().innerText()).trim();
  // a "changes" key can record a change, as a deploy pipeline would
  const send = () => page.request.post(`${BASE}/v1/orgs/${slug}/changes`, { headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, data: { kind: "deploy", description: "from the pipeline", ref: "ci-1" } });
  const r = await send();
  if (r.status() !== 201) throw new Error(`the new key got ${r.status()}`);
  await page.getByRole("button", { name: "Revoke" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Revoke key" }).click();
  await page.getByText("No keys yet.").waitFor();
  const after = await send();
  if (after.status() !== 401) throw new Error(`the revoked key got ${after.status()}`);
});

await step("a postmortem: write it, publish it, read it on the public status page; reports open", async () => {
  await page.goto(`${incidentUrl}/postmortem`);
  await page.getByLabel("What happened").fill(`The broken page was broken on purpose, for test ${stamp}.`);
  await page.getByLabel("Why it happened").fill("It is the live test's own incident.");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Publish" }).click();
  await page.getByText(/^Published to your status page./).waitFor();
  await page.goto(`${BASE}/s/${slug}/incidents/1`);
  await page.getByText(`The broken page was broken on purpose, for test ${stamp}.`).first().waitFor();
  await page.goto(`${BASE}/o/${slug}/reports`);
  await page.getByText("Promised against delivered").waitFor();
});

await step("delivery log: the failing webhook is honestly 'retrying', with the reason", async () => {
  await page.goto(`${BASE}/o/${slug}/settings/deliveries`);
  await page.getByText("webhook answered 404").first().waitFor({ timeout: 90_000 });
});

await step("audit log verifies in the browser", async () => {
  await page.goto(`${BASE}/o/${slug}/settings/audit`);
  await page.getByRole("button", { name: "Verify in my browser" }).click();
  await page.getByText(/entries match/).waitFor();
});

await step("change your password while signed in", async () => {
  await page.goto(`${BASE}/o/${slug}/settings/account`);
  await page.getByLabel("Current password").fill(password);
  await page.getByLabel("New password").fill("a changed passphrase here");
  await page.getByRole("button", { name: "Change password" }).click();
  await page.getByText(/Changed. Every other place/).waitFor({ timeout: 30_000 });
  password = "a changed passphrase here";
});

await step("forgot password answers the same for an email with no account, and bad links are refused politely", async () => {
  const p2 = await browser.newPage();
  await p2.goto(`${BASE}/signin`);
  await p2.getByRole("link", { name: "Forgot your password?" }).click();
  await p2.getByLabel("Work email").fill(`no-account-${stamp}@example.com`);
  await p2.getByRole("button", { name: "Send me a link" }).click();
  await p2.getByText(/a link is on its way/).waitFor();
  await p2.goto(`${BASE}/reset/not-a-real-token-at-all-0123456789`);
  await p2.getByLabel("New password").fill("whatever passphrase");
  await p2.getByLabel("The same again").fill("whatever passphrase");
  await p2.getByRole("button", { name: "Save and sign in" }).click();
  await p2.getByText(/expired or was already used/).waitFor({ timeout: 30_000 });
  await p2.goto(`${BASE}/invite/not-a-real-token`);
  await p2.getByText("This invitation doesn't work").waitFor();
  await p2.close();
});

await step("sign out, a protected page sends you to sign in, sign in brings you back", async () => {
  await page.goto(`${BASE}/o/${slug}/settings/account`);
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL(/\/signin$/);
  await page.goto(`${BASE}/o/${slug}/incidents`);
  await page.waitForURL(/\/signin\?next=/);
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(new RegExp(`/o/${slug}/incidents$`));
});

await step("a wrong password is refused in words", async () => {
  const p2 = await browser.newPage();
  await p2.goto(`${BASE}/signin`);
  await p2.getByLabel("Work email").fill(email);
  await p2.getByLabel("Password").fill("not the password");
  await p2.getByRole("button", { name: "Sign in" }).click();
  await p2.getByText("Wrong email or password.").waitFor({ timeout: 20_000 });
  await p2.close();
});

/* ---------- every screen, three widths ---------- */

const monitorPath = await page.evaluate(async (s) => {
  const r = await fetch(`/v1/orgs/${s}/monitors`);
  return `/o/${s}/monitors/${(await r.json()).monitors[0].id}`;
}, slug);
const incidentPath = new URL(incidentUrl).pathname;
const SCREENS = [
  "/", "/pricing", "/signin", "/signup", "/forgot", "/reset/x", "/invite/x", "/watcher", `/s/${slug}`, `/s/${slug}/history`, `${new URL(incidentUrl).pathname.replace(`/o/${slug}/incidents/`, `/s/${slug}/incidents/`)}`, "/nothing-here",
  `/s/${slug}/confirm/x`, `/s/${slug}/unsubscribe/x`,
  `/o/${slug}`, monitorPath, `${monitorPath}/edit`, `/o/${slug}/monitors/new`, `/o/${slug}/monitors/new?type=api`, ...(apiPath ? [apiPath, `${apiPath}/edit`] : []), `/o/${slug}/journeys`, `/o/${slug}/heartbeats`, `/o/${slug}/dependencies`, `/o/${slug}/changes`,
  `/o/${slug}/incidents`, incidentPath, "/a/1.x", `${incidentPath}/page`, `/o/${slug}/postmortems`, `/o/${slug}/oncall`, `/o/${slug}/status-pages`, `/o/${slug}/embeds`, `/o/${slug}/reports`,
  ...["team", "channels", "deliveries", "emails", "escalation", "maintenance", "developers", "billing", "audit", "account"].map((x) => `/o/${slug}/settings/${x}`),
];
for (const [tag, width] of [["d", 1440], ["p", 390], ["s", 360]]) {
  await step(`every screen at ${width} px: no sideways scrolling, no errors`, async () => {
    await page.setViewportSize({ width, height: 860 });
    const before = errors.length;
    const wide = [];
    for (const path of SCREENS) {
      await page.goto(BASE + path);
      await page.waitForLoadState("networkidle").catch(() => {});
      await page.waitForTimeout(400);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (over > 0) wide.push(`${path} +${over}px`);
      const name = path.replace(slug, "ORG").replace(/[0-9a-f-]{36}/, "ID").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "home";
      await page.screenshot({ path: `${OUT}${tag}-${name}.jpg`, quality: 55, type: "jpeg", fullPage: true });
    }
    const errs = errors.slice(before);
    if (wide.length || errs.length) throw new Error(`sideways: ${wide.join(", ") || "none"} · errors: ${[...new Set(errs)].slice(0, 5).join(" ; ") || "none"}`);
  });
}

await browser.close();
const failed = results.filter((r) => r[0] === "FAIL");
console.log(`\n${results.length - failed.length} of ${results.length} passed${failed.length ? `; failed: ${failed.map((f) => f[1]).join("; ")}` : ""}`);
console.log(`organisation used: ${slug}`);
process.exit(failed.length ? 1 : 0);
