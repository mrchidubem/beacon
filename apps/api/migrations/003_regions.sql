-- Each monitor is checked separately from each region it lists, on its own schedule.
-- Regions are Cloudflare location hints (a region, not a city); each result also records the city it actually ran in.
create table monitor_regions (
  monitor_id uuid not null references monitors on delete cascade,
  org_id uuid not null references orgs on delete cascade,
  region text not null,
  next_check_at timestamptz not null default now(),
  primary key (monitor_id, region)
);
create index monitor_regions_due on monitor_regions (region, next_check_at);
alter table monitors alter column regions set default '{AFR}';
update monitors set regions = '{AFR}' where regions = '{LOS}';
insert into monitor_regions (monitor_id, org_id, region) select id, org_id, unnest(regions) from monitors;
alter table check_results add column colo text;
