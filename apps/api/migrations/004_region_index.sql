-- Which regions are checking right now, and how much: read by the sign-up page, the new-monitor form and Beacon's own status.
create index check_results_region_recent on check_results (region, checked_at desc);
