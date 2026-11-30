// Screenshots every screen on a computer, a phone and a small phone; reports sideways overflow and errors; walks the key moments.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync, statSync } from "node:fs";
import { extname, join } from "node:path";
const require = createRequire("C:/Users/dubicventures/my-world/ajo/package.json");
const { chromium } = require("@playwright/test");
const root = new URL("./dist/", import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1");
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".jpg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  let p = join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!existsSync(p) || statSync(p).isDirectory()) p = join(root, "index.html");
  res.writeHead(200, { "content-type": types[extname(p)] || "application/octet-stream" }).end(await readFile(p));
}).listen(5191, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const ROUTES = process.argv[2] ? process.argv[2].split(",") : ["canvas","home","pricing","signin","welcome","board","monitor","new-monitor","journey","heartbeats","dependencies","changes","incident","page-alert","incidents","postmortem","oncall","escalation","status","status-incident","status-pages","embeds","emails","reports","team","channels","deliveries","maintenance","developers","billing","audit","account","watcher","notfound"];
const b = await chromium.launch({ channel: "chrome" });
for (const [tag, w, h] of [["d", 1440, 900], ["p", 390, 844], ["s", 360, 740]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: tag !== "d", hasTouch: tag !== "d", reducedMotion: "reduce" });
  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.message.slice(0, 140)));
  p.on("console", (m) => m.type() === "error" && errs.push(m.text().slice(0, 140)));
  const bad = [];
  for (const r of ROUTES) {
    await p.goto(`http://127.0.0.1:5191/#${r}`, { waitUntil: "load" });
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(250);
    const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (over > 0) bad.push(`${r}:+${over}`);
    if (tag !== "s") {
      await p.screenshot({ path: `public/shots/${tag}-${r}.jpg`, type: "jpeg", quality: 78 });
      await p.screenshot({ path: `review/${tag}f-${r}.jpg`, type: "jpeg", quality: 60, fullPage: true });
    }
  }
  console.log(tag, "sideways:", bad.join(" ") || "none", "| errors:", errs.length ? [...new Set(errs)].slice(0, 4).join(" ; ") : "none");
  await ctx.close();
}
// the moments that respond
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const p = await ctx.newPage();
const errs = []; p.on("pageerror", (e) => errs.push(e.message));
await p.goto("http://127.0.0.1:5191/#incident"); await p.getByRole("button", { name: "Acknowledge" }).first().click(); await p.getByRole("button", { name: "Publish update" }).click(); await p.waitForTimeout(400);
await p.screenshot({ path: "review/m-incident-done.jpg", type: "jpeg", quality: 70, fullPage: true });
await p.goto("http://127.0.0.1:5191/#welcome"); await p.getByRole("button", { name: "Check it now" }).click(); await p.waitForTimeout(2600);
await p.screenshot({ path: "review/m-welcome-checked.jpg", type: "jpeg", quality: 70 });
await p.goto("http://127.0.0.1:5191/#status-incident"); await p.getByRole("button", { name: "Verify in my browser" }).click(); await p.waitForTimeout(800);
console.log("verify:", await p.getByRole("status").textContent());
await p.goto("http://127.0.0.1:5191/#home"); await p.waitForTimeout(6500);
await p.screenshot({ path: "review/m-home-replay.jpg", type: "jpeg", quality: 70 });
const ph = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
await ph.goto("http://127.0.0.1:5191/#page-alert"); await ph.getByRole("button", { name: "Acknowledge" }).tap(); await ph.waitForTimeout(300);
await ph.screenshot({ path: "review/m-page-alert-ack.jpg", type: "jpeg", quality: 70 });
console.log("moments errors:", errs.length ? errs.slice(0, 3).join(" ; ") : "none");
await b.close(); server.close();
