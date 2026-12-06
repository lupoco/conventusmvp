select cron.unschedule(jobid) from cron.job where jobname = 'conventity_org_purge';
drop function if exists public.conventity_org_purge();
