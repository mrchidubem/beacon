-- Beacon's core. Every row carries its organisation, and every query is scoped by it.

create table users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email)),
  name text not null,
  password_hash text not null,
  created_at timestamptz not null default now()
);

create table sessions (
  token_hash text primary key,
  user_id uuid not null references users on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table orgs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,40}$'),
  created_at timestamptz not null default now()
);

create table org_members (
  org_id uuid not null references orgs on delete cascade,
  user_id uuid not null references users on delete cascade,
  role text not null check (role in ('owner', 'admin', 'responder', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);

create table api_keys (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs on delete cascade,
  name text not null,
  prefix text not null,
  key_hash text not null unique,
  scopes text[] not null,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table monitors (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs on delete cascade,
  name text not null,
  url text not null,
  method text not null default 'GET' check (method in ('GET', 'HEAD', 'POST')),
  expected_status int not null default 200,
  body_contains text,
  max_latency_ms int check (max_latency_ms between 1 and 30000),
  interval_seconds int not null default 60 check (interval_seconds >= 30),
  timeout_ms int not null default 10000 check (timeout_ms between 1000 and 30000),
  regions text[] not null default '{LOS}',
  component text,
  paused boolean not null default false,
  state text not null default 'unknown' check (state in ('unknown', 'up', 'down')),
  fail_streak int not null default 0,
  pass_streak int not null default 0,
  next_check_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index monitors_due on monitors (next_check_at) where not paused;
create index monitors_org on monitors (org_id);

create table check_results (
  id bigserial primary key,
  org_id uuid not null references orgs on delete cascade,
  monitor_id uuid not null references monitors on delete cascade,
  region text not null,
  checked_at timestamptz not null default now(),
  ok boolean not null,
  status_code int,
  latency_ms int,
  timings jsonb,
  error text
);
create index check_results_recent on check_results (monitor_id, checked_at desc);

create table incidents (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs on delete cascade,
  number int not null,
  monitor_id uuid not null references monitors on delete cascade,
  title text not null,
  status text not null default 'open' check (status in ('open', 'resolved')),
  opened_at timestamptz not null default now(),
  acknowledged_at timestamptz,
  acknowledged_by uuid references users,
  resolved_at timestamptz,
  regions text[] not null default '{}',
  cause jsonb,
  changed jsonb,
  unique (org_id, number)
);
-- one open incident per monitor, however many workers race to open it
create unique index one_open_incident on incidents (monitor_id) where status = 'open';

create table status_updates (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs on delete cascade,
  incident_id uuid not null references incidents on delete cascade,
  body text not null check (length(body) between 1 and 4000),
  posted_by uuid references users,
  posted_at timestamptz not null default now()
);

create table alert_channels (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs on delete cascade,
  kind text not null check (kind in ('email', 'webhook')),
  target text not null,
  -- a webhook's secret is needed to sign each message, so it is sealed (AES-GCM), not hashed
  secret_sealed text,
  created_at timestamptz not null default now()
);

-- events written in the same transaction as the change that caused them
create table outbox (
  id bigserial primary key,
  org_id uuid not null references orgs on delete cascade,
  incident_id uuid not null references incidents on delete cascade,
  event text not null,
  created_at timestamptz not null default now(),
  fanned_out_at timestamptz
);

-- one delivery per channel, incident and event: a retry never becomes a second alert
create table deliveries (
  id bigserial primary key,
  org_id uuid not null references orgs on delete cascade,
  channel_id uuid not null references alert_channels on delete cascade,
  incident_id uuid not null references incidents on delete cascade,
  event text not null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  attempt int not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text,
  sent_at timestamptz,
  unique (channel_id, incident_id, event)
);
create index deliveries_due on deliveries (next_attempt_at) where status = 'pending';

-- the sealed history: each entry hashes the one before it
create table seal_log (
  org_id uuid not null references orgs on delete cascade,
  seq int not null,
  at timestamptz not null default now(),
  kind text not null,
  body jsonb not null,
  prev_hash text not null,
  hash text not null,
  primary key (org_id, seq)
);

create table status_pages (
  org_id uuid primary key references orgs on delete cascade,
  slug text not null unique,
  title text not null,
  public boolean not null default true
);

create table dependencies (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs on delete cascade,
  name text not null,
  status_url text not null,
  status text not null default 'unknown' check (status in ('unknown', 'up', 'degraded', 'down')),
  description text,
  since timestamptz,
  checked_at timestamptz
);
create table monitor_dependencies (
  monitor_id uuid not null references monitors on delete cascade,
  dependency_id uuid not null references dependencies on delete cascade,
  primary key (monitor_id, dependency_id)
);

create table changes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs on delete cascade,
  at timestamptz not null default now(),
  kind text not null check (kind in ('deploy', 'flag', 'dns', 'certificate', 'response', 'config', 'other')),
  ref text,
  description text not null,
  actor text,
  source text
);
create index changes_recent on changes (org_id, at desc);
