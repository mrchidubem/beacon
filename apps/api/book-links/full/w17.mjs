// World 17 (memory) told in full for each project. Kyrier facts from GitHub's latest dev.
const card = (project, c, code) => ({ project, card: c, ...(code ?? {}) });
const at = (file, find, lines) => ({ file, find, lines });
const say = (project, says) => ({ project, says });

const B_API = "Git Bash, in `C:/Users/dubicventures/my-world/beacon/apps/api`";
const A_API = "Git Bash, in `C:/Users/dubicventures/my-world/ajo/apps/api`";
const K_DIR = "Git Bash, in your Kyrier copy on the latest `dev` (`git switch dev && git pull` first), folder `kyrier-auth-service`";
const NODE = "Git Bash, anywhere";
const DEVTOOLS = "Your browser: open the page, press F12";

const FULL = {
  "w17-s1": [
    say("beacon", "**Machine.** 128 MB per Cloudflare isolate, shared by every request it serves; on Node, the machine's heap limit."),
    say("ajo", "**Machine.** 128 MB per isolate on Workers; the container's limit on Node."),
    say("kyrier", "**Machine.** The same two runtimes, the same limits."),
  ],
  "w17-s2": [
    say("beacon", "**Exists.** Long-lived memory: the app per isolate (`booted`) and a bounded status copy (`kept`)."),
    say("ajo", "**Exists.** The app and container per isolate (`booted`)."),
    say("kyrier", "**Exists.** One Upstash client per process; database clients per request on Workers."),
  ],
  "w17-s3": [
    say("beacon", "**Pointer.** Whatever a module variable reaches stays alive: only the app and public copies hang off it."),
    say("ajo", "**Pointer.** Only the app hangs off `booted`."),
    say("kyrier", "**Pointer.** No request data is reachable from module variables."),
  ],
  "w17-s4": [
    say("beacon", "**Order.** After the answer, the request's pool closes and its objects go out of scope."),
    say("ajo", "**Order.** On shutdown, connections close, then the process ends."),
    say("kyrier", "**Order.** Per-request clients close before the answer on Workers."),
  ],
  "w17-s5": [
    say("beacon", "**State.** The status cache is cleared past 500 entries; reads stop at 64 KB."),
    say("ajo", "**State.** Request bodies over 64 KB are refused before reading."),
    say("kyrier", "**State.** Bodies over 100 KB are refused while reading."),
  ],
  "w17-s6": [
    say("beacon", "**Protected.** Keys in `#private` fields; a check's tokens live only in its run's own object."),
    say("ajo", "**Protected.** Secrets read once into a frozen config."),
    say("kyrier", "**Protected.** Secrets in a frozen `ENV`; sessions hashed."),
  ],
  "w17-s7": [
    say("beacon", "**Fails safely.** Over 128 MB, Cloudflare stops only that isolate; Beacon's bounds keep it far below."),
    say("ajo", "**Fails safely.** A container over its limit is killed (137) and restarted."),
    say("kyrier", "**Fails safely.** The same."),
  ],
  "w17-s8": [
    say("beacon", "**Seen and ended.** Timers are `.unref()`'d; screens remove their listeners."),
    say("ajo", "**Seen and ended.** Shutdown timers are `.unref()`'d."),
    say("kyrier", "**Seen and ended.** Its grace timer only fires if shutdown hangs."),
  ],

  "17.1": [
    card("beacon", { know: "Each Beacon isolate on Cloudflare has 128 MB, shared by every request it serves. On Node, the heap limit depends on the machine (`node --max-old-space-size`).", problem: "Not knowing the limit, you can't tell how close you are.", story: "Beacon's long-lived memory is small and bounded.", tool: { what: "See Node's heap limit here.", where: NODE, type: "node -e \"console.log(Math.round(require('v8').getHeapStatistics().heap_size_limit/1048576)+' MB')\"", good: "<a few thousand> MB   (depends on this laptop)", bad: "(guessing)" }, right: "Know each runtime's limit.", wrong: "Assume.", words: "Beacon has 128 MB per isolate on Cloudflare." }),
    card("ajo", { key: 0, know: "Ajo: 128 MB per isolate on Workers; its container's limit on Node is set by the platform.", problem: "Same.", story: "Same.", tool: { what: "See a container's limit.", where: NODE, type: "docker stats --no-stream", good: "ajo … 85MiB / 512MiB", bad: "near the limit" }, right: "Known limits.", wrong: "Unknown.", words: "Ajo's limit depends on the runtime." }),
    card("kyrier", { key: 0, know: "Kyrier: the same two runtimes, the same limits.", problem: "Same.", story: "Same.", tool: { what: "See a container's limit.", where: NODE, type: "docker stats --no-stream", good: "kyrier-auth … / 512MiB", bad: "near the limit" }, right: "Known.", wrong: "Unknown.", words: "Kyrier's limit depends on the runtime." }),
  ],
  "17.2": [
    card("beacon", { key: 0, know: "Node: `process.memoryUsage()`; Chrome DevTools → Memory for a page; Cloudflare's dashboard shows memory errors if a Worker exceeds 128 MB.", problem: "Without measuring, leaks are invisible.", story: "The World Book page is the heaviest Beacon screen.", tool: { what: "Measure the book page.", where: DEVTOOLS, type: "Memory tab → Heap snapshot (on a World Book page)", good: "a total in the tens of MB", bad: "a total that grows each time you change worlds" }, right: "Measure.", wrong: "Guess.", words: "Beacon's memory can be measured in DevTools." }),
    card("ajo", { key: 0, know: "Same tools for Ajo.", problem: "Same.", story: "Same.", tool: { what: "Measure Node.", where: NODE, type: "node -e \"console.log(process.memoryUsage())\"", good: "{ rss: …, heapUsed: … }", bad: "(never measured)" }, right: "Measure.", wrong: "Guess.", words: "Ajo's memory can be measured." }),
    card("kyrier", { key: 0, know: "Same tools for Kyrier.", problem: "Same.", story: "Same.", tool: { what: "Measure Node.", where: NODE, type: "node -e \"console.log(process.memoryUsage().heapUsed)\"", good: "a number of bytes", bad: "(never measured)" }, right: "Measure.", wrong: "Guess.", words: "Kyrier's memory can be measured." }),
  ],
  "17.3": [
    card("beacon", { know: "Reachable means kept: the app built once per isolate is reachable from `let booted`, so it lives as long as the isolate. That's intended; anything per-request must not be reachable from there.", problem: "Request data reachable from a module lives forever.", story: "World 2, 2.2.", tool: { what: "See a module-level Map keep values.", where: NODE, type: "node -e \"const m=new Map();for(let i=0;i<1e5;i++)m.set(i,{i});console.log(m.size,'kept')\"", good: "100000 kept   ← reachable, so never freed", bad: "(per-request data in a module Map)" }, right: "Only shared things at module level.", wrong: "Request data there.", words: "Beacon's module variables hold only the app.", plain: "Reachable for the isolate's life.", explain: [["let booted:", "Everything it reaches stays in memory."]] }, at("apps/api/src/worker.ts", "let booted:", 1)),
    card("ajo", { key: 0, know: "Ajo's `booted` reaches the app and container only.", problem: "Same.", story: "Same.", tool: { what: "Read it.", where: A_API, type: "grep -n \"^let booted\" src/worker.ts", good: "let booted: { k: Container; app: …; cfg: …; handlers: … } | undefined;", bad: "(user data in it)" }, right: "Shared things only.", wrong: "Request data.", words: "Ajo's module variable holds only the app." }),
    card("kyrier", { key: 0, know: "Kyrier keeps no request data at module level.", problem: "Same.", story: "Same.", tool: { what: "Find module-level lets.", where: K_DIR, type: "grep -rn \"^let \" src | head", good: "src/server.ts: let shuttingDown = false;", bad: "let currentUser" }, right: "Nothing per request.", wrong: "Request data.", words: "Kyrier's modules hold no request data." }),
  ],
  "17.4": [
    card("beacon", { know: "A timer keeps its function (and everything it uses) alive until it's cleared. Beacon's loops run for the whole process on purpose, and `.unref()` lets the process end anyway.", problem: "Forgotten timers keep memory and processes alive.", story: "World 20, 20.23.", tool: { what: "Read the loop.", where: B_API, type: "grep -n \"}, ms).unref();\" src/server.ts", good: "}, ms).unref();", bad: "(a timer never cleared, not unref'd)" }, right: "Intentional timers, unref'd.", wrong: "Forgotten timers.", words: "Beacon's timers are meant to last, and don't hold the process.", plain: "The loop runner.", explain: [["function every(ms: number, name: string, fn: () => Promise<u", "Its timer keeps fn alive on purpose."]] }, at("apps/api/src/server.ts", "function every(ms: number, name: string, fn: () => Promise<u", 1)),
    card("ajo", { know: "Ajo's shutdown deadline is `unref`'d: it never keeps the process alive by itself.", problem: "Same.", story: "Same.", tool: { what: "Read it.", where: A_API, type: "grep -n \"unref()\" src/server.ts src/jobs.ts", good: "setTimeout(() => process.exit(1), 10_000).unref();", bad: "(no unref)" }, right: "unref.", wrong: "Pinned.", words: "Ajo's timers don't pin the process.", plain: "A deadline that doesn't hold the process.", explain: [["setTimeout(() => process.exit(1), 10_000).unref();", "Only fires if shutdown hangs."]] }, at("apps/api/src/server.ts", "setTimeout(() => process.exit(1), 10_000).unref();", 1)),
    card("kyrier", { key: 0, know: "Kyrier's grace timer only matters during shutdown; its timeout guard clears its timer in `finally`-style code.", problem: "Same.", story: "Same.", tool: { what: "Find clearTimeout.", where: K_DIR, type: "grep -rn \"clearTimeout\" src | head", good: "clearTimeout(…)", bad: "(timers never cleared)" }, right: "Cleared.", wrong: "Left.", words: "Kyrier clears its timers." }),
  ],
  "17.5": [
    card("beacon", { know: "A listener keeps its closure alive, and everything the closure uses. A screen that adds a listener and never removes it leaks one screen's worth of memory every visit. Beacon's effects remove theirs.", problem: "Leaks that grow with navigation.", story: "World 18, 18.17.", tool: { what: "Count listeners after visiting screens.", where: DEVTOOLS, type: "Console → getEventListeners(window).keydown?.length", good: "steady", bad: "growing" }, right: "Remove on leave.", wrong: "Leave them.", words: "Beacon's screens remove their listeners.", plain: "Remove the same function.", explain: [["return () => removeEventListener(\"keydown\", k);", "Frees the closure with the screen."]] }, at("apps/web/src/ui.jsx", "return () => removeEventListener(\"keydown\", k);", 1)),
    card("ajo", { key: 0, know: "Ajo's screens clean up their effects too.", problem: "Same.", story: "Same.", tool: { what: "Count listeners.", where: DEVTOOLS, type: "Ajo → Console → getEventListeners(window)", good: "steady", bad: "growing" }, right: "Cleanups.", wrong: "Leaks.", words: "Ajo's screens clean up." }),
    card("kyrier", { key: 0, know: "Kyrier's server adds its listeners once (pool error, signals).", problem: "Same.", story: "Same.", tool: { what: "List them.", where: K_DIR, type: "grep -rn \"\\.on(\\\"\" src | head", good: "pool.on(\"error\" … process.on(\"SIGTERM\" …", bad: "listeners added per request" }, right: "Once.", wrong: "Per request.", words: "Kyrier adds listeners once." }),
  ],
  "17.6": [
    card("beacon", { key: 0, know: "Setting a variable to `null` only removes one way to reach the value. If a Map, a listener or a closure still reaches it, it stays.", problem: "Thinking `= null` frees memory.", story: "Beacon frees by scope: request objects end with the request.", tool: { what: "See a second reference keep a value.", where: NODE, type: "node -e \"let a={x:1};const m=new Map([[1,a]]);a=null;console.log(m.get(1))\"", good: "{ x: 1 }   ← still reachable", bad: "expecting undefined" }, right: "Remove every reference.", wrong: "Only one.", words: "Beacon frees by letting scopes end." }),
    card("ajo", { key: 0, key2: 0, know: "Same in Ajo.", problem: "Same.", story: "Same.", tool: { what: "Same test.", where: NODE, type: "node -e \"let a={x:1};const arr=[a];a=null;console.log(arr[0])\"", good: "{ x: 1 }", bad: "expecting undefined" }, right: "All references.", wrong: "One.", words: "Ajo frees by scope." }),
    card("kyrier", { key: 0, key2: 0, know: "Same in Kyrier.", problem: "Same.", story: "Same.", tool: { what: "Same test.", where: NODE, type: "node -e \"let a={x:1};const s=new Set([a]);a=null;console.log(s.size)\"", good: "1", bad: "expecting 0" }, right: "All references.", wrong: "One.", words: "Kyrier frees by scope." }),
  ],
  "17.7": [
    card("beacon", { know: "Bound every cache. Beacon's 10-second copy of public status data is a Map keyed by page; with no bound, someone asking for a million made-up page names would grow it forever, so it's cleared past 500. The World Book's browser cache holds at most the book's 26 parts.", problem: "Unbounded caches are leaks with a nicer name.", story: "The bound was added with the cache.", tool: { what: "Read the bound.", where: B_API, type: "grep -n \"kept.size > 500\" src/worker.ts", good: "if (kept.size > 500) kept.clear();", bad: "(no bound)" }, right: "A bound on every cache.", wrong: "None.", words: "Beacon's caches can't grow forever.", plain: "Cleared past 500.", explain: [["if (kept.size > 500) kept.clear();", "Made-up page names can't fill memory."]] }, at("apps/api/src/worker.ts", "if (kept.size > 500) kept.clear();", 1)),
    card("ajo", { key: 0, know: "Ajo keeps no in-memory cache; Redis holds its counters, with expiries.", problem: "Same.", story: "Same.", tool: { what: "Find in-memory Maps at module level.", where: A_API, type: "grep -rn \"^const .* = new Map\" src | head", good: "src/jobs.ts: const schedulerQueues = new Map(…)   (fixed size: 5)", bad: "an unbounded cache" }, right: "Bounded or external.", wrong: "Unbounded.", words: "Ajo keeps no growing cache in memory." }),
    card("kyrier", { key: 0, know: "Kyrier's caches are in Upstash with TTLs, not in memory.", problem: "Same.", story: "Same.", tool: { what: "Find module-level Maps.", where: K_DIR, type: "grep -rn \"^const .* = new Map\" src | head", good: "(none, or fixed-size)", bad: "an unbounded cache" }, right: "External with TTLs.", wrong: "In-memory unbounded.", words: "Kyrier caches outside memory." }),
  ],
  "17.8": [
    card("beacon", { key: 0, know: "None of the three projects needs a `WeakMap` today.", problem: "Data attached to an object can keep it alive.", story: "A WeakMap's entry goes when its key object is gone.", tool: { what: "See WeakMap accept only objects.", where: NODE, type: "node -e \"const w=new WeakMap();const k={};w.set(k,1);console.log(w.get(k));try{w.set('s',1)}catch(e){console.log(e.constructor.name)}\"", good: "1\nTypeError", bad: "(a Map keyed by objects that never ends)" }, right: "WeakMap for per-object data.", wrong: "Map that pins objects.", words: "Beacon has no per-object side tables." }),
    card("ajo", { key: 0, know: "Ajo neither.", problem: "Same.", story: "Same.", tool: { what: "Search.", where: A_API, type: "grep -rn \"WeakMap\" src | head", good: "(nothing printed)", bad: "(Maps keyed by request objects)" }, right: "WeakMap when needed.", wrong: "Map.", words: "Ajo needs no WeakMap." }),
    card("kyrier", { key: 0, know: "Kyrier neither.", problem: "Same.", story: "Same.", tool: { what: "Search.", where: K_DIR, type: "grep -rn \"WeakMap\" src | head", good: "(nothing printed)", bad: "(Maps keyed by requests)" }, right: "WeakMap when needed.", wrong: "Map.", words: "Kyrier needs no WeakMap." }),
  ],
  "17.9": [
    card("beacon", { know: "Big inputs fill memory: a 2 GB answer read whole needs 2 GB. Beacon reads at most 64 KB of any answer it checks (fixed on 8 Nov 2026), and refuses request bodies over 256 KB.", problem: "One big input can stop an isolate.", story: "World 19, 19.8.", tool: { what: "Run the step tests.", where: B_API, type: "npx vitest run test/steps.test.ts", good: "✓ test/steps.test.ts", bad: "a read past the limit" }, right: "Limits on every input.", wrong: "Read everything.", words: "Beacon never reads more than it needs.", plain: "Stop at 64 KB.", explain: [["export async function readLimited(res: Response, max = 65_53", "Cancels the stream at the limit."]] }, at("apps/api/src/steps.ts", "export async function readLimited(res: Response, max = 65_53", 1)),
    card("ajo", { know: "Ajo refuses request bodies over 64 KB before reading them (512 KB for dispute evidence).", problem: "Same.", story: "Same.", tool: { what: "Read it.", where: A_API, type: "grep -n \"BODY_LIMIT\" src/app.ts", good: "const BODY_LIMIT = 64 * 1024;", bad: "(none)" }, right: "Limits.", wrong: "None.", words: "Ajo limits what it reads.", plain: "64 KB.", explain: [["const BODY_LIMIT = 64 * 1024;", "Bigger bodies are refused."]] }, at("apps/api/src/app.ts", "const BODY_LIMIT = 64 * 1024;", 1)),
    card("kyrier", { know: "Kyrier refuses bodies over 100 KB as they arrive.", problem: "Same.", story: "Same.", tool: { what: "Read it.", where: K_DIR, type: "sed -n 1,12p src/middleware/size-limit.guard.ts", good: "A declared `Content-Length` is checked before a byte is read …", bad: "(none)" }, right: "Limits.", wrong: "None.", words: "Kyrier limits what it reads.", plain: "Checked before reading.", explain: [["A declared `Content-Length` is checked before a byte is read", "Then counted while reading."]] }, at("kyrier-auth-service/src/middleware/size-limit.guard.ts", "A declared `Content-Length` is checked before a byte is read", 1)),
  ],
  "17.10": [
    card("beacon", { know: "Secrets sit in memory while in use. Beacon keeps its encryption keys in `#private` fields (fixed on 8 Nov 2026), so they can't leak through `JSON.stringify` or a log line.", problem: "Secrets in normal fields leak through dumps.", story: "World 4, 4.13.", tool: { what: "See #private hidden.", where: NODE, type: "node -e \"class S{#k='secret';n='ok'}console.log(JSON.stringify(new S()))\"", good: "{\"n\":\"ok\"}", bad: "(the key in the output)" }, right: "#private for keys.", wrong: "Normal fields.", words: "Beacon's keys can't leak from memory dumps.", plain: "Hidden at runtime.", explain: [["// #private: really hidden at runtime", "JSON and logs can't see them."]] }, at("apps/api/src/kernel.ts", "// #private: really hidden at runtime", 3)),
    card("ajo", { key: 0, know: "Ajo's keys are in a frozen config and TypeScript-private adapter fields (World 4, 4.13: expect `#key`).", problem: "Same.", story: "Same.", tool: { what: "Find TypeScript-private keys.", where: A_API, type: "grep -n \"private readonly .*[kK]ey\" src/kernel/adapters.ts", good: "(none, once moved to #key)", bad: "private readonly key: string" }, right: "#private.", wrong: "TS private.", words: "Ajo's adapter keys could leak through JSON." }),
    card("kyrier", { key: 0, know: "Kyrier keeps secrets in the frozen `ENV`, not instance fields.", problem: "Same.", story: "Same.", tool: { what: "Find secret fields.", where: K_DIR, type: "grep -rn \"private readonly .*\\(secret\\|token\\|key\\)\" src | head", good: "(nothing printed)", bad: "a secret field" }, right: "Out of instances.", wrong: "In fields.", words: "Kyrier keeps secrets out of objects." }),
  ],
  "17.11": [
    card("beacon", { key: 0, know: "Out of memory: Node prints `JavaScript heap out of memory` and exits (134); a container is killed (137); Cloudflare stops that isolate with “Exceeded Memory Limit”. All mean: something keeps too much.", problem: "Crashes that look random.", story: "Beacon's bounds (17.7, 17.9) keep it far below 128 MB.", tool: { what: "See a heap limit hit (small limit, safe).", where: NODE, type: "node --max-old-space-size=16 -e \"const a=[];while(true)a.push(new Array(1e5).fill(1))\"; echo \"exit $?\"", good: "FATAL ERROR: … JavaScript heap out of memory … exit 134", bad: "(unbounded growth in real code)" }, right: "Bounds everywhere.", wrong: "Hope.", words: "Beacon stays far below its memory limit." }),
    card("ajo", { key: 0, know: "Ajo's container would exit 137 if killed for memory.", problem: "Same.", story: "Same.", tool: { what: "Look for OOM kills.", where: NODE, type: "docker inspect -f '{{.State.OOMKilled}}' <ajo-container>", good: "false", bad: "true" }, right: "Never OOM-killed.", wrong: "Killed.", words: "Ajo's container shows if memory killed it." }),
    card("kyrier", { key: 0, know: "Same for Kyrier's container.", problem: "Same.", story: "Same.", tool: { what: "Same check.", where: NODE, type: "docker inspect -f '{{.State.OOMKilled}}' kyrier-auth", good: "false", bad: "true" }, right: "Never.", wrong: "Killed.", words: "Kyrier's container shows if memory killed it." }),
  ],
  "17.12": [
    card("beacon", { key: 0, know: "Find a leak: take a heap snapshot, do the suspect thing 100 times, take another, compare (Chrome DevTools → Memory → Comparison).", problem: "Guessing at leaks wastes days.", story: "The World Book page (switch worlds 20 times) is the place to try it.", tool: { what: "Compare snapshots on the book.", where: DEVTOOLS, type: "Memory → snapshot → switch worlds 20× → snapshot → Comparison", good: "no class grew by ~20", bad: "detached elements growing by ~20" }, right: "Measure, compare.", wrong: "Guess.", words: "Beacon's leaks are found by comparing snapshots." }),
    card("ajo", { key: 0, know: "Same method for Ajo's Node process with `node --inspect`.", problem: "Same.", story: "Same.", tool: { what: "Start with the inspector.", where: A_API, type: "node --inspect --env-file=.env dist/server.js", good: "Debugger listening on ws://127.0.0.1:9229/…", bad: "(no way to look)" }, right: "Inspect.", wrong: "Guess.", words: "Ajo's process can be inspected." }),
    card("kyrier", { key: 0, know: "Same for Kyrier.", problem: "Same.", story: "Same.", tool: { what: "Start with the inspector.", where: K_DIR, type: "node --inspect --env-file=.env dist/server.js", good: "Debugger listening on …", bad: "(no way to look)" }, right: "Inspect.", wrong: "Guess.", words: "Kyrier's process can be inspected." }),
  ],
  "17.13": [
    card("beacon", { know: "After the response, nothing of the request should remain reachable: its database pool is closed and its variables go out of scope. A multi-step check's values live only in that run's own object.", problem: "Requests that leave things behind.", story: "World 3, 3.17.", tool: { what: "Read the end of a request.", where: B_API, type: "grep -n \"allSettled(after)\" src/worker.ts", good: "ctx.waitUntil(Promise.allSettled(after).finally(() => pool.end()))", bad: "(a pool left open)" }, right: "Nothing left behind.", wrong: "Leftovers.", words: "Beacon's requests leave nothing behind.", plain: "Close after the work.", explain: [["ctx.waitUntil(Promise.allSettled(after).finally(() => pool.e", "The pool ends; the request's objects become unreachable."]] }, at("apps/api/src/worker.ts", "ctx.waitUntil(Promise.allSettled(after).finally(() => pool.e", 1)),
    card("ajo", { key: 0, know: "Ajo's request objects end with each request; its pool is shared.", problem: "Same.", story: "Same.", tool: { what: "Find per-request state kept globally.", where: A_API, type: "grep -rn \"^let \" src | head", good: "let stopping … let booted …", bad: "let lastRequest" }, right: "Nothing kept.", wrong: "Leftovers.", words: "Ajo's requests leave nothing behind." }),
    card("kyrier", { know: "Kyrier closes each Worker request's database client before answering.", problem: "Same.", story: "Same.", tool: { what: "Read why.", where: K_DIR, type: "grep -n \"Awaited before the response\" src/worker.ts", good: "… Awaited before the response is returned …", bad: "(clients left open)" }, right: "Closed.", wrong: "Open.", words: "Kyrier closes each request's client.", plain: "Close before answering.", explain: [["Awaited before the response is returned, not deferred with `", "Nothing of the request stays open."]] }, at("kyrier-auth-service/src/worker.ts", "Awaited before the response is returned, not deferred with `", 1)),
  ],
};
for (const items of Object.values(FULL)) for (const x of items) if (x.card) { delete x.card.key; delete x.card.key2; }
export default FULL;
