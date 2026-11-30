-- Wrong passwords, counted so sign-in can't be guessed at speed: per email (hashed, so the table never holds addresses)
-- and per internet address. Kept a day.
create table sign_in_failures (
  id bigserial primary key,
  email_hash text not null,
  ip text,
  at timestamptz not null default now()
);
create index sign_in_failures_email on sign_in_failures (email_hash, at);
create index sign_in_failures_ip on sign_in_failures (ip, at) where ip is not null;
