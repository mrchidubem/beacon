// Alerts, sent once. An incident's event is fanned out into one delivery row per channel; the unique
// (channel, incident, event) row means running the fan-out twice can never make a second alert. Each delivery
// is retried with backoff until it is delivered or gives up, and a webhook carries the same delivery id on
// every retry, so the receiver can ignore repeats.
//
// Channels without a person belong to the whole organisation and hear every incident. A person's own channels
// hear only what escalation sends them (escalation.ts), and then the recovery of that same incident.
// Every message carries an Acknowledge link that works without signing in, and only for that one incident.
import { type Db, hmacHex, type Sealer, tx } from "./kernel.js";
import { type Guard, guardedRequest, type Requester } from "./net.js";

export type Email = { to: string; subject: string; text: string };
export type AlertEdges = {
  sendEmail: (m: Email) => Promise<void>;
  sealer: Sealer;
  guard?: Guard;
  now?: () => Date;
  request?: Requester;
  /** Where Beacon's pages are, for the links in each message. */
  appUrl?: string;
  /** Telegram's API, replaceable in tests. */
  telegramApi?: string;
};
export const MAX_ATTEMPTS = 6;
export const backoffSeconds = (attempt: number) => Math.min(30 * 2 ** (attempt - 1), 3600);

/** A failure that retrying can't fix. The delivery is marked failed at once, with this message. */
export class PermanentFailure extends Error {}

/** Turns pending outbox events into deliveries, one per channel. Safe to run twice, or on two servers at once. */
export async function fanOut(db: Db) {
  return tx(db, async (q) => {
    const events = (await q.query("select * from outbox where fanned_out_at is null order by id limit 50 for update skip locked")).rows;
    for (const e of events) {
      // the organisation's channels; and, for a recovery, every person escalation already told about this incident
      await q.query(
        `insert into deliveries (org_id, channel_id, incident_id, event)
         select $1, c.id, $2, $3 from alert_channels c
         where c.org_id=$1 and c.removed_at is null
           and (c.user_id is null or ($3 = 'incident.resolved' and exists (select 1 from deliveries x where x.channel_id=c.id and x.incident_id=$2)))
         on conflict (channel_id, incident_id, event) do nothing`, [e.org_id, e.incident_id, e.event]);
      await q.query("update outbox set fanned_out_at=now() where id=$1", [e.id]);
    }
    return events.length;
  });
}

export function signWebhook(secret: string, body: string, t: number) {
  return `t=${t},v1=${hmacHex(secret, `${t}.${body}`)}`;
}

/** The Acknowledge link for one delivery: whoever holds the message can acknowledge that incident, nothing else. */
export const ackToken = (sealer: Sealer, deliveryId: number | string) => `${deliveryId}.${sealer.sign(`ack:${deliveryId}`)}`;

const INCIDENT_SQL = `select i.*, m.name monitor_name, m.url monitor_url, o.slug org_slug from incidents i
  join monitors m on m.id=i.monitor_id join orgs o on o.id=i.org_id where i.id=$1`;

/** Sends every delivery that is due. Each is claimed with a lock, so no two senders touch the same one. */
export async function sendDue(db: Db, edges: AlertEdges) {
  const now = edges.now ?? (() => new Date());
  let sent = 0;
  for (;;) {
    const done = await tx(db, async (q) => {
      const d = (await q.query(
        `select d.*, c.kind, c.target, c.secret_sealed from deliveries d join alert_channels c on c.id=d.channel_id
         where d.status='pending' and d.next_attempt_at <= coalesce($1::timestamptz, now()) order by d.id limit 1 for update of d skip locked`, [edges.now ? edges.now() : null])).rows[0];
      if (!d) return null;
      const inc = (await q.query(INCIDENT_SQL, [d.incident_id])).rows[0];
      const attempt = d.attempt + 1;
      try {
        await deliver(d, inc, edges, now());
        await q.query("update deliveries set status='sent', attempt=$2, sent_at=$3, last_error=null where id=$1", [d.id, attempt, now()]);
        return "sent";
      } catch (e) {
        // retrying can't fix some failures (no email service at all): those fail at once, with the reason
        const gaveUp = attempt >= MAX_ATTEMPTS || e instanceof PermanentFailure;
        await q.query(
          "update deliveries set attempt=$2, status=$3, last_error=$4, next_attempt_at=$5 where id=$1",
          [d.id, attempt, gaveUp ? "failed" : "pending", String((e as Error).message).slice(0, 300), new Date(now().getTime() + backoffSeconds(attempt) * 1000)]);
        return "retry";
      }
    });
    if (!done) return sent;
    if (done === "sent") sent++;
  }
}

/** One message to one channel. */
async function deliver(d: Record<string, any>, inc: Record<string, any>, edges: AlertEdges, now: Date) {
  const links = linksFor(d.id, inc, edges);
  if (d.kind === "email") return edges.sendEmail(emailFor(d.event, inc, d.target, links));
  if (d.kind === "webhook") return postWebhook(d, inc, edges, now, links);
  return postChat(d.kind, d.secret_sealed, d.target, chatText(d.event, inc, links), edges);
}

/** A test message, sent now, to check a channel works. Throws with the reason if it doesn't. */
export async function sendTest(channel: Record<string, any>, edges: AlertEdges) {
  const text = "Beacon test message: this channel works. Real alerts look like this, with an Acknowledge link.";
  if (channel.kind === "email") return edges.sendEmail({ to: channel.target, subject: "Beacon test message", text });
  if (channel.kind === "webhook") {
    const body = JSON.stringify({ id: "dlv_test", event: "test", sent_at: new Date().toISOString() });
    const t = Math.floor(Date.now() / 1000);
    const r = await (edges.request ?? guardedRequest)(channel.target, { method: "POST", body, timeoutMs: 10_000, guard: edges.guard, headers: { "content-type": "application/json", "beacon-delivery": "dlv_test", "beacon-signature": signWebhook(edges.sealer.unseal(channel.secret_sealed), body, t) } });
    if (r.status < 200 || r.status >= 300) throw new Error(`webhook answered ${r.status}`);
    return;
  }
  return postChat(channel.kind, channel.secret_sealed, channel.target, text, edges);
}

export type Links = { ack: string | null; incident: string | null };
function linksFor(deliveryId: number, inc: Record<string, any>, edges: AlertEdges): Links {
  if (!edges.appUrl) return { ack: null, incident: null };
  return { ack: `${edges.appUrl}/a/${ackToken(edges.sealer, deliveryId)}`, incident: `${edges.appUrl}/o/${inc.org_slug}/incidents/${inc.number}` };
}

export function payload(d: Record<string, any>, inc: Record<string, any>, links: Links) {
  return {
    id: `dlv_${d.id}`,
    event: d.event,
    incident: { number: inc.number, title: inc.title, status: inc.status, opened_at: inc.opened_at, resolved_at: inc.resolved_at, acknowledged_at: inc.acknowledged_at, regions: inc.regions, likely_cause: inc.cause, changed_before: inc.changed },
    monitor: { name: inc.monitor_name, url: inc.monitor_url },
    links,
  };
}

async function postWebhook(d: Record<string, any>, inc: Record<string, any>, edges: AlertEdges, now: Date, links: Links) {
  const body = JSON.stringify(payload(d, inc, links));
  const secret = edges.sealer.unseal(d.secret_sealed);
  const t = Math.floor(now.getTime() / 1000);
  const r = await (edges.request ?? guardedRequest)(d.target, {
    method: "POST",
    body,
    timeoutMs: 10_000,
    guard: edges.guard,
    headers: { "content-type": "application/json", "beacon-delivery": `dlv_${d.id}`, "beacon-signature": signWebhook(secret, body, t) },
  });
  if (r.status < 200 || r.status >= 300) throw new Error(`webhook answered ${r.status}`);
}

/** Slack and Discord: their incoming-webhook address, sealed. Telegram: the bot's token, sealed; the target is the chat. */
async function postChat(kind: string, sealed: string, target: string, text: string, edges: AlertEdges) {
  const secret = edges.sealer.unseal(sealed);
  const send = edges.request ?? guardedRequest;
  const json = (body: unknown) => ({ method: "POST", body: JSON.stringify(body), timeoutMs: 10_000, guard: edges.guard, headers: { "content-type": "application/json" } });
  let r;
  if (kind === "slack") r = await send(secret, json({ text }));
  else if (kind === "discord") r = await send(secret, json({ content: text.slice(0, 1990) }));
  else if (kind === "telegram") r = await send(`${edges.telegramApi ?? "https://api.telegram.org"}/bot${secret}/sendMessage`, json({ chat_id: target, text, disable_web_page_preview: true }));
  else throw new PermanentFailure(`unknown channel kind ${kind}`);
  // a refused address or a deleted webhook won't start working by itself
  if (r.status === 401 || r.status === 403 || r.status === 404) throw new PermanentFailure(`${kind} answered ${r.status}: the address or token is no longer valid`);
  if (r.status < 200 || r.status >= 300) throw new Error(`${kind} answered ${r.status}`);
}

/** Which step of escalation a delivery belongs to (1 for the first), or null for the organisation's own alert. */
const stepOf = (event: string) => (event.startsWith("escalation.") ? Number(event.slice(11)) : null);
const minutesBetween = (a: string | Date, b: string | Date) => Math.max(1, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60_000));

const ONE_SOURCE = ["PING", "WATCH"];
function facts(inc: Record<string, any>) {
  const regions = inc.regions.filter((r: string) => !ONE_SOURCE.includes(r));
  return [
    regions.length ? `Confirmed from: ${regions.join(", ")}.` : null,
    inc.cause ? `Likely cause: ${inc.cause.name}, ${inc.cause.status}${inc.cause.description ? ` (${inc.cause.description})` : ""}.` : null,
    inc.changed?.[0] ? `Changed before: ${inc.changed[0].kind} ${inc.changed[0].ref ?? ""} ${inc.changed[0].description}.`.replace(/\s+/g, " ") : null,
  ].filter(Boolean) as string[];
}

/** The words of a message: [headline, lines]. */
function words(event: string, inc: Record<string, any>): [string, string[]] {
  if (event === "incident.resolved") {
    const minutes = minutesBetween(inc.opened_at, inc.resolved_at);
    return [`Back up · ${inc.monitor_name} · down for ${minutes} min`, [`${inc.monitor_name} is passing again. It was down for ${minutes} minutes.`, `Incident #${inc.number} is resolved.`]];
  }
  const step = stepOf(event);
  const head = step && step > 1
    ? `Still down, nobody has acknowledged · ${inc.monitor_name} · ${minutesBetween(inc.opened_at, new Date())} min`
    : inc.regions.some((r: string) => ONE_SOURCE.includes(r)) ? `Needs attention · ${inc.title}`
    : `Down · ${inc.monitor_name} · confirmed from ${inc.regions.length} region${inc.regions.length === 1 ? "" : "s"}`;
  return [head, [`${inc.title}.`, ...facts(inc), `Incident #${inc.number} · ${inc.monitor_url}`]];
}

export function emailFor(event: string, inc: Record<string, any>, to: string, links: Links = { ack: null, incident: null }): Email {
  const [subject, lines] = words(event, inc);
  const tail = [
    event !== "incident.resolved" && links.ack ? `\nAcknowledge (stops the escalation): ${links.ack}` : null,
    links.incident ? `The evidence: ${links.incident}` : null,
  ].filter(Boolean);
  return { to, subject, text: [...lines, ...tail].join("\n") };
}

export function chatText(event: string, inc: Record<string, any>, links: Links) {
  const [head, lines] = words(event, inc);
  const mark = event === "incident.resolved" ? "✅" : "🔴";
  return [
    `${mark} ${head}`,
    ...lines,
    event !== "incident.resolved" && links.ack ? `Acknowledge: ${links.ack}` : null,
    links.incident ? `Evidence: ${links.incident}` : null,
  ].filter(Boolean).join("\n");
}

export { INCIDENT_SQL };
