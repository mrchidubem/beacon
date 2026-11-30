-- Maintenance windows, more kinds of monitor (heartbeats, TLS certificate and domain expiry), postmortems, and the
-- uptime an organisation promises its customers.

-- planned work: failures during it don't open incidents, and the status page says so in advance
create table maintenance (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs on delete cascade,
  title text not null,
  notice text,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  monitor_ids uuid[] not null default '{}', -- empty: every monitor
  created_by uuid references users on delete set null,
  cancelled_at timestamptz,
  created_at timestamptz not null default now()
);
create index maintenance_org on maintenance (org_id, ends_at);

-- http: Beacon fetches a URL from its regions. heartbeat: a job checks in at its own address.
-- tls and domain: Beacon reads when the certificate or the registration runs out, from public records.
alter table monitors add column kind text not null default 'http' check (kind in ('http', 'heartbeat', 'tls', 'domain'));
alter table monitors add column heartbeat_token text unique;
alter table monitors add column grace_seconds int not null default 300 check (grace_seconds between 0 and 86400);
alter table monitors add column last_ping_at timestamptz;
alter table monitors add column expires_at timestamptz;
alter table monitors add column warn_days int not null default 14 check (warn_days between 1 and 180);
alter table monitors add column watch_note text; -- why Beacon couldn't read an expiry date, said plainly
alter table monitors add column next_due_at timestamptz; -- a heartbeat's deadline, or the next expiry reading
create index monitors_watch_due on monitors (next_due_at) where kind <> 'http' and not paused;

-- what happened and what changes, written after an incident; published, it is sealed and shown on the status page
create table postmortems (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs on delete cascade,
  incident_id uuid not null unique references incidents on delete cascade,
  summary text not null default '',
  cause text not null default '',
  went_well text not null default '',
  actions jsonb not null default '[]',
  author uuid references users on delete set null,
  published_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table orgs add column sla_target numeric(6, 3) not null default 99.9 check (sla_target between 90 and 100);
