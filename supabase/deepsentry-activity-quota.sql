begin;
create table if not exists public.deepsentry_activity_quota (
  bucket text primary key,
  used integer not null check (used >= 0),
  expires_at timestamptz not null
);
alter table public.deepsentry_activity_quota enable row level security;
revoke all on public.deepsentry_activity_quota from public, anon, authenticated;
grant select, insert, update, delete on public.deepsentry_activity_quota to service_role;
create or replace function public.deepsentry_record_activity(p_events jsonb)
returns boolean language plpgsql security invoker set search_path = public as $$
declare
  n integer;
  m timestamptz := date_trunc('minute',now());
  d timestamptz := date_trunc('day',now() at time zone 'UTC') at time zone 'UTC';
  total integer;
begin
  if jsonb_typeof(p_events) is distinct from 'array' then return false; end if;
  n := jsonb_array_length(p_events);
  if n < 1 or n > 2 then return false; end if;
  -- Atomic global limits, shared by all Vercel instances; no visitor identifiers.
  insert into public.deepsentry_activity_quota(bucket,used,expires_at)
  values ('m:'||extract(epoch from m)::bigint,n,m+interval '2 minutes')
  on conflict(bucket) do update set used=deepsentry_activity_quota.used+excluded.used
  where deepsentry_activity_quota.used+excluded.used <= 120
  returning used into total;
  if not found then return false; end if;
  insert into public.deepsentry_activity_quota(bucket,used,expires_at)
  values ('d:'||extract(epoch from d)::bigint,n,d+interval '2 days')
  on conflict(bucket) do update set used=deepsentry_activity_quota.used+excluded.used
  where deepsentry_activity_quota.used+excluded.used <= 5000
  returning used into total;
  if not found then return false; end if;
  insert into public.deepsentry_activity(event,media,verdict,manipulation,agreement,processing_ms,country,device,browser,os,source)
  select event,media,verdict,manipulation,agreement,processing_ms,country,device,browser,os,source
  from jsonb_to_recordset(p_events) as e(event text,media text,verdict text,manipulation text,agreement text,processing_ms integer,country text,device text,browser text,os text,source text);
  return true;
end;
$$;
revoke all on function public.deepsentry_record_activity(jsonb) from public, anon, authenticated;
grant execute on function public.deepsentry_record_activity(jsonb) to service_role;
select cron.schedule('deepsentry-quota-retention','10 3 * * *',$$delete from public.deepsentry_activity_quota where expires_at < now()$$);
commit;