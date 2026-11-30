// The World Book's sandbox. It runs in a frame with no origin of its own (sandbox="allow-scripts"), so the code typed
// here can't read Beacon's cookies, its pages or its storage. It receives code, runs it, and sends back what it printed.
(function () {
  var send = function (type, text) { parent.postMessage({ beacon: true, type: type, text: text }, "*"); };
  var show = function (v) {
    if (typeof v === "string") return v;
    try { return JSON.stringify(v, function (k, x) { return typeof x === "bigint" ? x + "n" : x instanceof Map ? Object.fromEntries(x) : x instanceof Set ? Array.from(x) : x; }, 2) ?? String(v); } catch (e) { return String(v); }
  };
  ["log", "info", "warn", "error", "table"].forEach(function (k) {
    console[k] = function () { send(k === "error" || k === "warn" ? "error" : "log", Array.prototype.map.call(arguments, show).join(" ")); };
  });
  addEventListener("error", function (e) { send("error", String(e.message)); });
  addEventListener("unhandledrejection", function (e) { send("error", "Uncaught (in promise) " + (e.reason && e.reason.stack ? e.reason.stack.split("\n")[0] : show(e.reason))); });
  addEventListener("message", function (e) {
    if (e.source !== parent || !e.data || !e.data.beacon) return;
    var AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
    var run;
    try { run = new AsyncFunction(e.data.code); } catch (err) { send("error", err.name + ": " + err.message); send("done"); return; }
    run().then(function (v) { if (v !== undefined) send("log", "→ " + show(v)); }, function (err) { send("error", (err && err.stack ? err.stack.split("\n").slice(0, 3).join("\n") : show(err))); }).finally(function () { send("done"); });
  });
})();
