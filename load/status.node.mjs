// The same load test as status.k6.js, in plain Node for machines without k6 (nothing to install): the public status
// page's data, read by many people at once, the way an outage brings them.
// Run: node load/status.node.mjs [base] [page] [connections] [seconds]
// Keep it moderate: Beacon runs on Cloudflare's free plan, 100,000 requests a day shared by everything.
const [base = "https://beacon-core.josephbeacon.workers.dev", page = "kola-foods", conns = "10", secs = "20"] = process.argv.slice(2);
const url = `${base}/status/${page}/summary.json`;
const until = Date.now() + Number(secs) * 1000;
const times = [];
const statuses = {};
let errors = 0;

async function reader() {
  while (Date.now() < until) {
    const t0 = performance.now();
    try {
      const r = await fetch(url, { headers: { "user-agent": "Beacon load test" } });
      const body = await r.text();
      const ok = r.status === 200 && body.includes('"components"');
      statuses[ok ? "ok" : r.status] = (statuses[ok ? "ok" : r.status] ?? 0) + 1;
    } catch {
      errors++;
    }
    times.push(performance.now() - t0);
  }
}

const started = Date.now();
await Promise.all(Array.from({ length: Number(conns) }, reader));
const took = (Date.now() - started) / 1000;
times.sort((a, b) => a - b);
const at = (p) => Math.round(times[Math.min(times.length - 1, Math.floor((p / 100) * times.length))]);
const failed = times.length - (statuses.ok ?? 0);
console.log(JSON.stringify({
  url, connections: Number(conns), seconds: Number(secs), when: new Date().toISOString(),
  requests: times.length, per_second: +(times.length / took).toFixed(1),
  latency_ms: { p50: at(50), p95: at(95), p99: at(99), max: Math.round(times.at(-1)) },
  failed, failed_rate: +(failed / Math.max(1, times.length)).toFixed(4), statuses, network_errors: errors,
}, null, 2));
