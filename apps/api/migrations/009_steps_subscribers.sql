-- Multi-step API checks, and people subscribing to a status page by email.

-- api: requests in order, values from one answer used by the next. The steps can hold credentials, so they're sealed.
alter table monitors drop constraint monitors_kind_check;
alter table monitors add constraint monitors_kind_check check (kind in ('http', 'heartbeat', 'tls', 'domain', 'api'));
alter table monitors add column steps_sealed text;

-- a status page's subscribers: an address counts only once its owner confirms it from their inbox
create table subscribers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs on delete cascade,
  email text not null,
  token_hash text not null unique, -- confirms, and later unsubscribes; only its hash is kept
  confirmed_at timestamptz,
  asked_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (org_id, email)
);

-- each message to each subscriber, sent once, retried when the email service is busy
create table subscriber_mail (
  id bigserial primary key,
  org_id uuid not null references orgs on delete cascade,
  subscriber_id uuid not null references subscribers on delete cascade,
  subject text not null,
  body text not null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  attempt int not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text,
  sent_at timestamptz
);
create index subscriber_mail_due on subscriber_mail (next_attempt_at) where status = 'pending';
