-- Results are kept 30 days. Before they go, each day is rolled up here, so status pages keep 90 days and more.
create table uptime_days (
  monitor_id uuid not null references monitors on delete cascade,
  org_id uuid not null references orgs on delete cascade,
  day date not null,
  checks int not null,
  ok int not null,
  primary key (monitor_id, day)
);
