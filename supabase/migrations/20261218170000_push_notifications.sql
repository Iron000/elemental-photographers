-- daily 12:00 (Asia/Bangkok) push reminder for photographers on shift
create extension if not exists pg_net;
create extension if not exists pg_cron;

create table if not exists app_private.push_cfg (id int primary key default 1 check (id = 1), vapid_public text not null, vapid_private text not null, cron_key text not null);

create table if not exists public.push_subs (
  endpoint text primary key check (endpoint ~ '^https://'),
  name text not null check (length(name) between 1 and 40),
  p256dh text not null, auth text not null,
  created_at timestamptz not null default now()
);
alter table public.push_subs enable row level security; -- no policies: only through the functions below

create or replace function public.push_subscribe(who text, ep text, key_p256dh text, key_auth text) returns void
language sql security definer set search_path = '' as $$
  insert into public.push_subs(endpoint, name, p256dh, auth) values (ep, trim(who), key_p256dh, key_auth)
  on conflict (endpoint) do update set name = excluded.name, p256dh = excluded.p256dh, auth = excluded.auth;
$$;
create or replace function public.push_unsubscribe(ep text) returns void
language sql security definer set search_path = '' as $$ delete from public.push_subs where endpoint = ep; $$;
revoke all on function public.push_subscribe(text,text,text,text), public.push_unsubscribe(text) from public;
grant execute on function public.push_subscribe(text,text,text,text), public.push_unsubscribe(text) to anon, authenticated;

-- for the edge function only (service role)
create or replace function public.push_job(key text, only_name text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c app_private.push_cfg; d date := (now() at time zone 'Asia/Bangkok')::date;
begin
  select * into c from app_private.push_cfg where id = 1;
  if c is null or key is distinct from c.cron_key then raise exception 'bad key'; end if;
  return jsonb_build_object('pub', c.vapid_public, 'priv', c.vapid_private, 'date', d, 'subs', coalesce((
    select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth, 'name', s.name,
      'team', (select jsonb_agg(x.name order by x.name) from public.shifts x where x.date = d)))
    from public.push_subs s
    where (only_name is null and exists (select 1 from public.shifts h where h.date = d and h.name = s.name))
       or s.name = only_name), '[]'::jsonb));
end $$;
create or replace function public.push_drop(eps text[]) returns void
language sql security definer set search_path = '' as $$ delete from public.push_subs where endpoint = any(eps); $$;
revoke all on function public.push_job(text,text), public.push_drop(text[]) from public, anon, authenticated;
grant execute on function public.push_job(text,text), public.push_drop(text[]) to service_role;

-- keys are inserted separately (not stored in the repo):
-- insert into app_private.push_cfg values (1, '<vapid public>', '<vapid private>', '<random cron key>');
-- select cron.schedule('shift-noon', '0 5 * * *', $$ select net.http_post(
--   url := 'https://<ref>.supabase.co/functions/v1/notify-shifts',
--   headers := jsonb_build_object('Content-Type','application/json','x-cron-key',(select cron_key from app_private.push_cfg)),
--   body := '{}'::jsonb) $$);

-- test: send to one phone (the app's "ทดสอบ" button passes its own endpoint)
create or replace function public.push_one(ep text) returns jsonb
language sql security definer set search_path = '' as $$
  select jsonb_build_object('pub', c.vapid_public, 'priv', c.vapid_private, 'date', (now() at time zone 'Asia/Bangkok')::date,
    'subs', coalesce((select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth, 'name', s.name, 'team', null)) from public.push_subs s where s.endpoint = ep), '[]'::jsonb))
  from app_private.push_cfg c where c.id = 1;
$$;
revoke all on function public.push_one(text) from public, anon, authenticated;
grant execute on function public.push_one(text) to service_role;
