// Who is on call, and escalation until someone answers. A rota hands over every shift_hours from starts_at,
// taking the participants in turn; an override covers part of it. An incident on a monitor with a policy fires
// each step once its minutes have passed, until someone acknowledges or it resolves. Each step's alerts are
// deliveries like any other (sent once, retried, recorded), and each step is sealed in the history.
import type { Db, Q } from "./kernel.js";
import { tx } from "./kernel.js";
import { appendSeal } from "./seal.js";

export type Schedule = { id: string; starts_at: string | Date; shift_hours: number; participants: string[] };
export type Override = { id?: string; user_id: string; starts_at: string | Date; ends_at: string | Date; created_at?: string | Date };
export type Target = { type: "oncall"; schedule_id: string } | { type: "user"; user_id: string } | { type: "channel"; channel_id: string };
export type Step = { after_minutes: number; targets: Target[] };

const t = (d: string | number | Date) => new Date(d).getTime();

/** The shift that contains `at`, by the rota alone. */
export function shiftAt(s: Schedule, at: Date) {
  const len = s.shift_hours * 3_600_000;
  const k = Math.floor((at.getTime() - t(s.starts_at)) / len);
  const n = s.participants.length;
  const from = t(s.starts_at) + k * len;
  return { user_id: s.participants[((k % n) + n) % n]!, from: new Date(from), until: new Date(from + len) };
}

/** Who is on call at `at`: an override covering that moment (the newest wins), else the rota. */
export function onCallAt(s: Schedule, overrides: Override[], at: Date) {
  const cover = overrides
    .filter((o) => t(o.starts_at) <= at.getTime() && at.getTime() < t(o.ends_at))
    .sort((a, b) => t(b.created_at ?? 0) - t(a.created_at ?? 0))[0];
  const shift = shiftAt(s, at);
  return cover ? { user_id: cover.user_id, from: new Date(cover.starts_at), until: new Date(cover.ends_at), override: true } : { ...shift, override: false };
}

/** The next `count` shifts from `from`, each as it really is (a handover is a new line), with overrides applied. */
export function upcoming(s: Schedule, overrides: Override[], from: Date, count = 14) {
  const out: { user_id: string; from: Date; until: Date; override: boolean }[] = [];
  let at = from;
  while (out.length < count) {
    const who = onCallAt(s, overrides, at);
    // an override ends where it ends, and the rota's shift may end sooner: take the earlier boundary
    const nextOverride = overrides.map((o) => t(o.starts_at)).filter((x) => x > at.getTime()).sort((a, b) => a - b)[0] ?? Infinity;
    const until = new Date(Math.min(t(who.until), nextOverride));
    out.push({ user_id: who.user_id, from: at, until, override: who.override });
    at = until;
  }
  return out;
}

/** The person on call for a rota now, read from the database. */
async function onCallNow(q: Q, scheduleId: string, orgId: string, now: Date) {
  const s = (await q.query("select * from schedules where id=$1 and org_id=$2", [scheduleId, orgId])).rows[0];
  if (!s) return null;
  const overrides = (await q.query("select * from schedule_overrides where schedule_id=$1 and starts_at <= $2 and ends_at > $2", [s.id, now])).rows;
  return onCallAt(s, overrides, now).user_id;
}

/**
 * Fires every escalation step that is due. Safe to run on many servers at once: each incident is claimed with
 * a lock, and a step's deliveries are unique per channel, incident and step.
 */
export async function escalate(db: Db, now = new Date()) {
  let fired = 0;
  for (;;) {
    const did = await tx(db, async (q) => {
      const inc = (await q.query(
        `select i.id, i.org_id, i.number, i.opened_at, i.escalation_step, p.steps from incidents i
         join monitors m on m.id=i.monitor_id join escalation_policies p on p.id=m.policy_id
         where i.status='open' and i.acknowledged_at is null and i.escalation_step < jsonb_array_length(p.steps)
           and i.opened_at + make_interval(mins => (p.steps->i.escalation_step->>'after_minutes')::int) <= $1
         order by i.opened_at limit 1 for update of i skip locked`, [now])).rows[0];
      if (!inc) return false;
      const k = inc.escalation_step as number;
      const step = (inc.steps as Step[])[k]!;
      const reached: string[] = [];
      for (const target of step.targets) {
        let channels: { id: string; label: string }[] = [];
        if (target.type === "channel") {
          channels = (await q.query("select id, kind || ' ' || target label from alert_channels where id=$1 and org_id=$2 and removed_at is null", [target.channel_id, inc.org_id])).rows;
        } else {
          const userId = target.type === "user" ? target.user_id : await onCallNow(q, target.schedule_id, inc.org_id, now);
          if (!userId) continue;
          const who = (await q.query("select u.name from users u join org_members m on m.user_id=u.id and m.org_id=$2 where u.id=$1", [userId, inc.org_id])).rows[0];
          if (!who) continue;
          const own = (await q.query("select id from alert_channels where user_id=$1 and org_id=$2 and removed_at is null", [userId, inc.org_id])).rows;
          reached.push(own.length ? who.name : `${who.name} (no contact set up)`);
          channels = own.map((c) => ({ id: c.id, label: who.name }));
        }
        for (const c of channels) {
          await q.query("insert into deliveries (org_id, channel_id, incident_id, event) values ($1,$2,$3,$4) on conflict (channel_id, incident_id, event) do nothing", [inc.org_id, c.id, inc.id, `escalation.${k + 1}`]);
          if (target.type === "channel") reached.push(c.label);
        }
      }
      await q.query("update incidents set escalation_step=$2 where id=$1", [inc.id, k + 1]);
      await appendSeal(q, inc.org_id, "incident.escalated", { incident: inc.number, step: k + 1, to: [...new Set(reached)] }, now);
      return true;
    });
    if (!did) return fired;
    fired++;
  }
}
