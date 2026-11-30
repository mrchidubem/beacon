-- On-call rotas, escalation policies, people's own contacts, and more channels.

-- A channel with a user_id is that person's own contact: escalation reaches people through these.
-- Without one it belongs to the whole organisation and hears about every incident.
alter table alert_channels add column user_id uuid references users on delete cascade;
-- a removed channel is never alerted again, but its delivery history stays
alter table alert_channels add column removed_at timestamptz;
alter table alert_channels drop constraint alert_channels_kind_check;
alter table alert_channels add constraint alert_channels_kind_check check (kind in ('email', 'webhook', 'slack', 'discord', 'telegram'));
create index alert_channels_org on alert_channels (org_id) where removed_at is null;

-- a rota: the participants take turns, one shift each, starting at starts_at
create table schedules (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs on delete cascade,
  name text not null,
  starts_at timestamptz not null,
  shift_hours int not null check (shift_hours between 1 and 720),
  participants uuid[] not null check (cardinality(participants) between 1 and 50),
  created_at timestamptz not null default now()
);
create index schedules_org on schedules (org_id);

-- someone covering part of a rota; the newest override wins where two overlap
create table schedule_overrides (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs on delete cascade,
  schedule_id uuid not null references schedules on delete cascade,
  user_id uuid not null references users on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  reason text,
  created_at timestamptz not null default now()
);
create index overrides_schedule on schedule_overrides (schedule_id, ends_at);

-- steps: [{ "after_minutes": 0, "targets": [{ "type": "oncall", "schedule_id": "…" } | { "type": "user", "user_id": "…" } | { "type": "channel", "channel_id": "…" }] }]
create table escalation_policies (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs on delete cascade,
  name text not null,
  steps jsonb not null,
  created_at timestamptz not null default now()
);
create index policies_org on escalation_policies (org_id);

alter table monitors add column policy_id uuid references escalation_policies on delete set null;
-- how many of its policy's steps an incident has fired
alter table incidents add column escalation_step int not null default 0;
create index incidents_escalating on incidents (opened_at) where status = 'open' and acknowledged_at is null;
