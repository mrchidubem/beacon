-- 1. A sealed history that is public without exposing what shouldn't be.
-- Version 2 entries keep two parts: `public` (shown on the status page) and the private part in `body`
-- (monitor names, errors, who acknowledged). The chain commits to the private part through private_hash, a
-- salted hash, so anyone can verify the public history and members can also verify the private details.
-- Version 1 entries (written before this) stay exactly as they were, and still verify.
alter table seal_log add column v int not null default 1;
alter table seal_log add column public jsonb;
alter table seal_log add column private_hash text;
alter table seal_log add column salt text;
alter table seal_log add column incident int;
create index seal_log_incident on seal_log (org_id, incident) where incident is not null;

-- 2. Resetting a forgotten password: a link that works once, for 30 minutes. Only its hash is kept.
create table password_resets (
  token_hash text primary key,
  user_id uuid not null references users on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index password_resets_user on password_resets (user_id, created_at);

-- 3. Inviting someone by email: a link that works once, for 7 days. One open invitation per email per organisation.
create table invitations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs on delete cascade,
  email text not null,
  role text not null check (role in ('admin', 'responder', 'viewer')),
  token_hash text not null unique,
  invited_by uuid references users on delete set null,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index invitations_open on invitations (org_id, email) where accepted_at is null and revoked_at is null;
