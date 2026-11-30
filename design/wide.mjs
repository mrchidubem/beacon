import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync, statSync } from "node:fs";
import { extname, join } from "node:path";
const require = createRequire("C:/Users/dubicventures/my-world/ajo/package.json");
const { chromium } = require("@playwright/test");
const root = new URL("./dist/", import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1");
const server = createServer(async (req, res) => { let p = join(root, decodeURIComponent(new URL(req.url, "http://x").pathname)); if (!existsSync(p) || statSync(p).isDirectory()) p = join(root, "index.html"); res.writeHead(200, { "content-type": { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2" }[extname(p)] || "application/octet-stream" }).end(await readFile(p)); }).listen(5192, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const b = await chromium.launch({ channel: "chrome" });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" })).newPage();
for (const r of (process.argv[2] || "journey").split(",")) {
  await p.goto(`http://127.0.0.1:5192/#${r}`); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300); console.log(r, 'doc', await p.evaluate(() => document.documentElement.scrollWidth));
  const out = await p.evaluate(() => [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > 391 && ![...e.querySelectorAll("*")].some((c) => c.getBoundingClientRect().right > 391) && !e.closest(".scroll-x")).slice(0, 4).map((e) => `${e.tagName}.${String(e.className).slice(0, 50)} → ${Math.round(e.getBoundingClientRect().right)} :: ${(e.textContent || "").slice(0, 40)}`));
  const pres = await p.evaluate(() => [...document.querySelectorAll("pre")].map((e) => { let a = e.parentElement, chain = []; while (a && a !== document.body) { if (a.getBoundingClientRect().width > 391) chain.push(`${a.tagName}.${String(a.className).slice(0, 40)}(${Math.round(a.getBoundingClientRect().width)})`); a = a.parentElement; } return chain.slice(0, 3).join(" < "); }).filter(Boolean));
  console.log(r, "\n  leaf:", out.join("\n        "), "\n  wide parents of pre:", pres.join(" | "));
}
await b.close(); server.close();
