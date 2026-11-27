begin;
create table if not exists public.deepsentry_activity (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  event text not null check (event in ('page_view','session_start','scan','print_request','report_click')),
  media text check (media in ('image','video','audio')),
  verdict text check (verdict in ('real','fake','failed','inconclusive')),
  manipulation text check (manipulation in ('authentic','visual','audio','audiovisual','visual_only','audio_only','unknown')),
  agreement text check (agreement in ('agreement','disagreement','not_applicable','inconclusive')),
  processing_ms integer check (processing_ms between 0 and 600000),
  country text check (country ~ '^[A-Z]{2}$'),
  device text check (device in ('mobile','tablet','desktop','unknown')),
  browser text check (browser in ('Chrome','Safari','Firefox','Edge','Other')),
  os text check (os in ('Android','iOS','Windows','macOS','Linux','Other')),
  source text check (source in ('direct','search','social','internal','other'))
);
create index if not exists deepsentry_activity_time on public.deepsentry_activity(created_at desc);
alter table public.deepsentry_activity enable row level security;
revoke all on public.deepsentry_activity from public, anon, authenticated;
grant select, insert, delete on public.deepsentry_activity to service_role;
grant usage, select on sequence public.deepsentry_activity_id_seq to service_role;
create or replace function public.deepsentry_admin_stats(p_days integer)
returns jsonb language sql stable security invoker set search_path = public as $$
with events as (
 select * from public.deepsentry_activity where created_at >= now() - make_interval(days => greatest(1,least(30,p_days)))
), visits as (select * from events where event = 'page_view'),
scans as (select * from events where event = 'scan')
select jsonb_build_object(
 'views', (select count(*) from visits),
 'sessions', (select count(*) from events where event='session_start'),
 'scans', (select count(*) from scans),
 'fake', (select count(*) from scans where verdict='fake'),
 'real', (select count(*) from scans where verdict='real'),
 'failed', (select count(*) from scans where verdict='failed'),
 'inconclusive', (select count(*) from scans where verdict='inconclusive'),
 'averageMs', (select coalesce(round(avg(processing_ms)),0) from scans where verdict in ('real','fake')),
 'prints', (select count(*) from events where event='print_request'),
 'reports', (select count(*) from events where event='report_click'),
 'daily', (select coalesce(jsonb_agg(to_jsonb(t) order by day),'[]'::jsonb) from (
   select to_char(created_at at time zone 'UTC','YYYY-MM-DD') as day,
   count(*) filter(where event='page_view') as views,
   count(*) filter(where event='scan') as scans from events group by 1
 ) t),
 'breakdowns', jsonb_build_object(
   'media',(select coalesce(jsonb_object_agg(k,n),'{}'::jsonb) from (select coalesce(media,'unknown') k,count(*) n from scans group by 1) t),
   'manipulation',(select coalesce(jsonb_object_agg(k,n),'{}'::jsonb) from (select coalesce(manipulation,'unknown') k,count(*) n from scans where verdict in ('real','fake','inconclusive') group by 1) t),
   'agreement',(select coalesce(jsonb_object_agg(k,n),'{}'::jsonb) from (select coalesce(agreement,'not_applicable') k,count(*) n from scans group by 1) t),
   'countries',(select coalesce(jsonb_object_agg(k,n),'{}'::jsonb) from (select coalesce(country,'unknown') k,count(*) n from visits group by 1) t),
   'devices',(select coalesce(jsonb_object_agg(k,n),'{}'::jsonb) from (select coalesce(device,'unknown') k,count(*) n from visits group by 1) t),
   'browsers',(select coalesce(jsonb_object_agg(k,n),'{}'::jsonb) from (select coalesce(browser,'Other') k,count(*) n from visits group by 1) t),
   'os',(select coalesce(jsonb_object_agg(k,n),'{}'::jsonb) from (select coalesce(os,'Other') k,count(*) n from visits group by 1) t),
   'sources',(select coalesce(jsonb_object_agg(k,n),'{}'::jsonb) from (select coalesce(source,'other') k,count(*) n from visits group by 1) t)
 ),
 'recent',(select coalesce(jsonb_agg(to_jsonb(t) order by created_at desc),'[]'::jsonb) from (
   select created_at,event,media,verdict,manipulation,agreement,processing_ms,country,device from events order by created_at desc limit 100
 ) t)
);
$$;
revoke all on function public.deepsentry_admin_stats(integer) from public, anon, authenticated;
grant execute on function public.deepsentry_admin_stats(integer) to service_role;
commit;
-- Before enabling analytics, schedule daily retention:
-- delete from public.deepsentry_activity where created_at < now() - interval '90 days';
