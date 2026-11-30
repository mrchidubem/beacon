// People who follow a status page by email. An address counts only once its owner confirms it from their inbox;
// every message carries a one-click unsubscribe link. Messages wait in a queue and go out a few at a time, under a
// daily limit, because the email service's free allowance (100 a day) is shared with everything else that sends.
import { type Email, PermanentFailure } from "./alerts.js";
import { type Db, sameText, type Sealer } from "./kernel.js";

type Q = { query: Db["query"] };

/** Emails to subscribers, confirmations included, in any 24 hours. Leaves room for alerts and sign-in emails. */
export const DAILY_CAP = 50;
/** At most this many confirmation emails a status page asks for in an hour, so a form can't be used to flood. */
export const ASKS_PER_HOUR = 20;

export const unsubscribeToken = (sealer: Sealer, subscriberId: string) => `${subscriberId}.${sealer.sign(`unsub:${subscriberId}`)}`;
export function readUnsubscribe(sealer: Sealer, token: string): string | null {
  const [id, sig] = token.split(".");
  if (!id || !sig || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  return sameText(sig, sealer.sign(`unsub:${id}`)) ? id : null;
}

/** How many subscriber emails went out (or were asked for) in the last day, across every organisation. */
export async function usedToday(q: Q, now = new Date()) {
  const r = (await q.query(
    `select (select count(*)::int from subscriber_mail where status='sent' and sent_at > $1::timestamptz - interval '1 day')
          + (select count(*)::int from subscribers where asked_at > $1::timestamptz - interval '1 day' and confirmed_at is null) n`, [now])).rows[0];
  return r.n as number;
}

const utc = (t: Date | string) => `${new Date(t).toISOString().slice(0, 16).replace("T", " ")} UTC`;

/** One message to every confirmed subscriber of an organisation's page. Returns how many were queued. */
export async function queueForSubscribers(q: Q, orgId: string, subject: string, body: string) {
  const r = await q.query(
    `insert into subscriber_mail (org_id, subscriber_id, subject, body)
     select $1, s.id, $2, $3 from subscribers s where s.org_id=$1 and s.confirmed_at is not null`, [orgId, subject.slice(0, 200), body.slice(0, 8000)]);
  return r.rowCount ?? 0;
}

/** The words for each public event. Only what the status page itself shows: never a monitor's name or an error. */
export const messages = {
  update: (page: string, body: string, link: string) => ({ subject: `${page}: ${firstLine(body)}`, body: `${body}\n\nFollow it here: ${link}` }),
  resolved: (page: string, lastUpdate: string, link: string) => ({ subject: `${page}: resolved`, body: `The problem in our last update is resolved.\n\nThat update said: “${lastUpdate}”\n\n${link}` }),
  planned: (page: string, w: { title: string; notice?: string | null; starts_at: string | Date; ends_at: string | Date }, link: string) => ({
    subject: `${page}: planned maintenance, ${w.title}`,
    body: `${w.title}\nFrom ${utc(w.starts_at)} to ${utc(w.ends_at)}.${w.notice ? `\n\n${w.notice}` : ""}\n\n${link}`,
  }),
  cancelled: (page: string, title: string, link: string) => ({ subject: `${page}: maintenance cancelled, ${title}`, body: `The planned maintenance “${title}” is cancelled.\n\n${link}` }),
};
const firstLine = (s: string) => {
  const line = s.split(/\n/)[0]!.trim();
  return line.length > 90 ? `${line.slice(0, 88)}…` : line;
};

/** The organisation's public page: its title and address, or null when it has none or it isn't public. */
export async function pageOf(q: Q, orgId: string) {
  return ((await q.query("select slug, title from status_pages where org_id=$1 and public", [orgId])).rows[0] ?? null) as { slug: string; title: string } | null;
}

/** Sends what's due, a few at a time, within the daily limit. A failure is retried later; 5 failures give up. */
export async function sendSubscriberMail(db: Db, edges: { sendEmail?: (m: Email) => Promise<void>; sealer: Sealer; appUrl?: string }, now = new Date(), batch = 10) {
  if (!edges.sendEmail || !edges.appUrl) return 0;
  const room = DAILY_CAP - (await usedToday(db, now));
  if (room <= 0) return 0;
  const due = (await db.query(
    `update subscriber_mail set attempt = attempt + 1, next_attempt_at = $1::timestamptz + interval '10 minutes'
     where id in (select id from subscriber_mail where status='pending' and next_attempt_at <= $1 order by id limit $2 for update skip locked)
     returning id, subject, body, subscriber_id, attempt`, [now, Math.min(batch, room)])).rows;
  let sent = 0;
  for (const m of due) {
    const s = (await db.query("select s.email, p.slug from subscribers s join status_pages p on p.org_id=s.org_id where s.id=$1", [m.subscriber_id])).rows[0];
    if (!s) continue; // unsubscribed while it waited: the row went with them
    const stop = `${edges.appUrl}/s/${s.slug}/unsubscribe/${unsubscribeToken(edges.sealer, m.subscriber_id)}`;
    try {
      await edges.sendEmail({ to: s.email, subject: m.subject, text: `${String(m.body).replaceAll("{{app}}", edges.appUrl)}\n\n—\nYou get these because you subscribed to this status page. Stop: ${stop}` });
      await db.query("update subscriber_mail set status='sent', sent_at=$2, last_error=null where id=$1", [m.id, now]);
      sent++;
    } catch (e) {
      const permanent = e instanceof PermanentFailure || m.attempt >= 5;
      await db.query("update subscriber_mail set status=$2, last_error=$3 where id=$1", [m.id, permanent ? "failed" : "pending", String((e as Error).message).slice(0, 300)]);
    }
  }
  return sent;
}
