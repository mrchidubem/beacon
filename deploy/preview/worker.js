// Beacon design preview: the new screens, talking to the real Beacon. Every API call is passed straight to beacon-core.
const CORE = "https://beacon-core.josephbeacon.workers.dev";
export default {
  async fetch(req) {
    const url = new URL(req.url);
    const headers = new Headers(req.headers);
    headers.delete("host");
    const res = await fetch(CORE + url.pathname + url.search, { method: req.method, headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : req.body, redirect: "manual" });
    return new Response(res.body, res);
  },
};
