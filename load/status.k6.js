// The load test: the public status page's data, the most-read thing Beacon serves, at the rate a busy outage brings.
// Run: k6 run load/status.k6.js   (BASE and PAGE can be overridden with -e). Without k6: node load/status.node.mjs
// The results that were measured are in load/RESULTS.md.
import http from "k6/http";
import { check } from "k6";

const BASE = __ENV.BASE || "https://beacon-core.josephbeacon.workers.dev";
const PAGE = __ENV.PAGE || "kola-foods";

export const options = {
  scenarios: {
    outage_readers: { executor: "constant-arrival-rate", rate: 50, timeUnit: "1s", duration: "30s", preAllocatedVUs: 40, maxVUs: 120 },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"], // fewer than 1 in 100 fail
    http_req_duration: ["p(95)<800"], // 95% answered within 800 ms
  },
};

export default function () {
  const r = http.get(`${BASE}/status/${PAGE}/summary.json`);
  check(r, { "200": (x) => x.status === 200, "has components": (x) => x.json("components") !== undefined });
}
