// The check anyone's browser can run on a sealed history: the same rules as the server's verifyChain
// (apps/api/src/seal.ts). Each entry's hash is sha256(previous hash, seq, time, kind, body in canonical JSON).

const GENESIS = "0".repeat(64);

export function canonical(v) {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}`;
}

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Checks every link, reporting progress as it goes. Returns { ok, checked, brokenAt }.
 * `onProgress(n)` is called every few entries so the page can show it working.
 */
export async function verify(entries, onProgress = () => {}) {
  let prev = GENESIS;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    let ok = e.seq === i + 1 && e.prev_hash === prev;
    if (e.v === 2) {
      // the public part directly; the private part through its salted commitment, when we are shown it (members)
      ok = ok && (await sha256(`${e.prev_hash}\n${e.seq}\n${e.at}\n${e.kind}\nv2\n${canonical(e.public ?? {})}\n${e.private_hash}`)) === e.hash;
      if (ok && e.private !== undefined) ok = (await sha256(`${e.salt ?? ""}\n${canonical(e.private)}`)) === e.private_hash;
    } else {
      ok = ok && (await sha256(`${e.prev_hash}\n${e.seq}\n${e.at}\n${e.kind}\n${canonical(e.body)}`)) === e.hash;
    }
    if (!ok) return { ok: false, checked: i, brokenAt: e.seq };
    prev = e.hash;
    if (i % 25 === 0) {
      onProgress(i + 1);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  onProgress(entries.length);
  return { ok: true, checked: entries.length, brokenAt: null };
}

/** 9f3a 61e0 b7c4 2d18 ⋯ 0c21 */
export const shortHash = (h) => (h ? `${h.slice(0, 4)} ${h.slice(4, 8)} ${h.slice(8, 12)} ${h.slice(12, 16)} ⋯ ${h.slice(-4)}` : "");

/** One entry as the public sees it: only what a status page may say. */
export function publicWords(e) {
  if (e.v !== 2) return sealWords(e);
  const b = e.body ?? {};
  switch (e.kind) {
    case "page.created": return `Status page created: “${b.title}”`;
    case "incident.opened": return "Our monitoring detected a problem.";
    case "incident.escalated": return "The engineer on call was alerted.";
    case "incident.acknowledged": return "An engineer acknowledged it and is looking into it.";
    case "status.published": return b.body;
    case "incident.resolved": return `Resolved after ${b.minutes} min.`;
    case "maintenance.planned": return `Maintenance planned: ${b.title}, ${new Date(b.starts_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} to ${new Date(b.ends_at).toLocaleString("en-GB", { hour: "2-digit", minute: "2-digit" })}.`;
    case "maintenance.cancelled": return `Maintenance cancelled: ${b.title}.`;
    case "postmortem.published": return `What happened: ${b.summary}${b.cause ? ` Why: ${b.cause}` : ""}`;
    default: return "A recorded event.";
  }
}

/** One sealed entry in words. */
export function sealWords(e) {
  const b = e.body ?? {};
  switch (e.kind) {
    case "page.created": return `Status page created: “${b.title}”`;
    case "incident.opened": return `Incident ${b.incident} opened: ${b.title}${b.regions?.length ? `. ${b.regions.length} region${b.regions.length > 1 ? "s" : ""} agree` : ""}${b.cause ? `. Likely cause: ${b.cause}` : ""}`;
    case "incident.acknowledged": return `Incident ${b.incident} acknowledged by ${b.by}${b.via ? `, from the ${b.via} alert` : ""}`;
    case "incident.escalated": return `Incident ${b.incident}, escalation step ${b.step}: told ${b.to?.length ? b.to.join(", ") : "nobody (no contact set up)"}`;
    case "status.published": return `Update published for incident ${b.incident}: “${b.body}”`;
    case "incident.resolved": return `Incident ${b.incident} resolved after ${b.minutes} min`;
    case "maintenance.planned": return `Maintenance planned: ${b.title}`;
    case "maintenance.cancelled": return `Maintenance cancelled: ${b.title}`;
    case "postmortem.published": return `Postmortem published for incident ${b.incident}`;
    default: return e.kind;
  }
}
