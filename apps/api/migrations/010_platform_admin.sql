-- People who run Beacon itself, not one organisation: they can open what only Beacon's own team sees (the World Book).
alter table users add column platform_admin boolean not null default false;
