// World 17, the Memory World, in real projects.
const B = (file, find, lines, says) => ({ project: "beacon", file: `apps/${file}`, find, lines, says });
const A = (file, find, lines, says) => ({ project: "ajo", file: `apps/api/src/${file}`, find, lines, says });
const say = (project, says) => ({ project, says });

export default {
  part: "w17",
  intro: [say("anywhere", "Every value lives in memory until nothing can reach it any more; then the collector frees it. A server that keeps one small thing per request, forever, slowly fills up and dies. On Cloudflare each isolate has 128 MB and lives for many requests, so the same rules apply to Beacon even without a process of its own.")],
  checks: {
    "17.1": [say("beacon", "Each Beacon isolate on Cloudflare has 128 MB, shared by every request it serves. On Node, the heap limit depends on the machine (`node --max-old-space-size`). Ajo's and Kyrier's containers have whatever limit their platform sets (`docker stats`).")],
    "17.2": [say("anywhere", "Node: `process.memoryUsage()` (rss, heapUsed). Chrome DevTools → Memory for a page. Cloudflare's dashboard shows a Worker's memory errors if it exceeds 128 MB.")],
    "17.3": [B("api/src/worker.ts", "let booted:", 1, "Reachable means kept: the app built once per isolate is reachable from this module variable, so it lives as long as the isolate. That's intended; anything per-request must not be reachable from here.")],
    "17.4": [B("api/src/server.ts", "function every(ms: number, name: string, fn: () => Promise<unknown>) {", 12, "A timer keeps its function (and everything that function uses) alive until it's cleared. Beacon's loops run for the whole process on purpose, and `.unref()` lets the process end anyway."), A("server.ts", "setTimeout(() => process.exit(1), 10_000).unref();", 1, "Ajo's shutdown deadline is `unref`'d: it never keeps the process alive by itself.")],
    "17.5": [B("web/src/ui.jsx", 'return () => removeEventListener("keydown", k);', 1, "A listener keeps its closure alive, and everything the closure uses. A screen that adds a listener and never removes it leaks one screen's worth of memory every visit (World 18, 18.17).")],
    "17.6": [say("anywhere", "Setting a variable to `null` only removes one way to reach the value. If a Map, a listener or a closure still reaches it, it stays.")],
    "17.7": [B("api/src/worker.ts", "if (kept.size > 500) kept.clear();", 1, "Bound every cache. Beacon's 10-second copy of public status data is a Map keyed by page; with no bound, an attacker asking for a million made-up page names would grow it forever. Past 500 entries it's emptied."), B("web/src/s-book.jsx", "const partCache = new Map();", 1, "The World Book's cache in the browser holds at most the book's 26 parts: bounded by what exists.")],
    "17.8": [say("anywhere", "To attach data to an object without keeping the object alive, use a `WeakMap`: when the object is gone, its entry goes too. None of the three projects needs one today.")],
    "17.9": [B("api/src/steps.ts", "export async function readLimited(res: Response, max = 65_536): Promise<string> {", 1, "Big inputs fill memory: a 2 GB answer read whole needs 2 GB. Beacon reads at most 64 KB of any answer it checks (fixed on 8 Nov 2026, World 19, 19.8)."), A("app.ts", "const BODY_LIMIT = 64 * 1024;", 1, "Ajo refuses request bodies over 64 KB before reading them.")],
    "17.10": [B("api/src/kernel.ts", "// #private: really hidden at runtime", 3, "Secrets sit in memory while in use. Beacon keeps its encryption keys in `#private` fields (fixed on 8 Nov 2026, World 4, 4.13), so they can't leak through `JSON.stringify` or a log. JavaScript can't wipe a string from memory; keeping secrets out of logs and dumps is what you can do.")],
    "17.11": [say("anywhere", "Out of memory: Node prints `JavaScript heap out of memory` and exits (code 134); a container is killed with code 137; Cloudflare stops that isolate with “Exceeded Memory Limit”. All three mean: something keeps too much (17.7, 17.9).")],
    "17.12": [say("anywhere", "Find a leak: take a heap snapshot, do the suspect thing 100 times, take another, compare (Chrome DevTools → Memory → Comparison). What grew by about 100 is the leak. On Node: `node --inspect` and the same tools.")],
    "17.13": [B("api/src/worker.ts", "ctx.waitUntil(Promise.allSettled(after).finally(() => pool.end()));", 1, "After the response, nothing of the request should remain reachable: its database pool is closed and its variables go out of scope."), B("api/src/steps.ts", "const vars: Record<string, string> = Object.create(null);", 1, "A multi-step check's values (tokens, ids) live only in that run's own object, gone when the run ends.")],
  },
};
