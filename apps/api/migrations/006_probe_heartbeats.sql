-- Which regional checkers are alive: each one says so every time it asks for work, whether or not anything
-- was due. (Reading it from check results made an idle checker look dead.)
create table probe_heartbeats (
  region text primary key,
  colo text,
  last_at timestamptz not null
);
