// The five questions every incident must answer, answered from what Beacon recorded. Each answer is
// [short, detail]. Nothing is guessed: when Beacon doesn't know, the answer says so.
import { clock, dur, regionName } from "./format";

const KIND = { deploy: "Deploy", flag: "Feature flag", dns: "DNS change", certificate: "Certificate change", response: "Response change", config: "Config change", other: "Change" };
export const kindWord = (k) => KIND[k] ?? "Change";

export function fiveAnswers(inc, updates = []) {
  const one = (inc.regions ?? []).some((r) => r === "PING" || r === "WATCH");
  const regions = (inc.regions ?? []).filter((r) => r !== "PING" && r !== "WATCH");
  const real = one ? ["Yes.", inc.regions.includes("PING") ? "The job's check-in didn't arrive in time, or it reported a failure." : "Read from public records: the date is real."] :
    regions.length >= 2
      ? [`Yes. ${regions.length} regions agree.`, `${regions.map(regionName).join(", ")} all saw it fail.`]
      : [`Seen from ${regions.length ? regionName(regions[0]) : "one region"}.`, "Only one region checks this monitor, so no second region could confirm it."];
  const cause = inc.cause
    ? [`Likely ${inc.cause.name}.`, `${inc.cause.name} reported “${inc.cause.description ?? inc.cause.status}”${inc.cause.since ? ` since ${clock(inc.cause.since)}` : ""}.`]
    : ["Nothing points elsewhere.", "No service this monitor depends on was degraded when it opened."];
  const ch = inc.changed?.[0];
  const changed = ch
    ? [`${kindWord(ch.kind)}${ch.ref ? ` ${ch.ref}` : ""}.`, `“${ch.description}”${ch.actor ? ` by ${ch.actor}` : ""}, ${dur(new Date(inc.opened_at) - new Date(ch.at))} before.`]
    : ["Nothing recorded.", "No change was recorded in the 30 minutes before it opened."];
  const affected = [`${inc.monitor_name}.`, `Failing from ${regions.length || "one"} region${regions.length === 1 ? "" : "s"}${inc.monitor_url ? ` · ${inc.monitor_url}` : ""}.`];
  const last = updates.at(-1);
  const told = last
    ? [`Yes, at ${clock(last.posted_at)}.`, `${updates.length} update${updates.length > 1 ? "s" : ""} on the status page.`]
    : ["Not yet.", "Nothing has been published to the status page."];
  return [
    ["Is it real?", ...real],
    ["Us or them?", ...cause],
    ["What changed?", ...changed],
    ["Who is affected?", ...affected],
    ["Customers told?", ...told],
  ];
}

/** A first draft of the customer update, from the facts. A person edits and publishes it. */
export function draftUpdate(inc) {
  const them = inc.cause ? ` One of the services it relies on, ${inc.cause.name}, is reporting problems too.` : "";
  return `We're investigating a problem with ${inc.monitor_name}, starting at ${clock(inc.opened_at).slice(0, 5)}.${them} We'll post another update as soon as we know more.`;
}
