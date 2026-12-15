create extension if not exists pgcrypto with schema extensions;
create schema if not exists app_private;
revoke all on schema app_private from anon, authenticated;
create table app_private.settings (id int primary key default 1 check (id = 1), pin_hash text not null);
insert into app_private.settings (pin_hash) values (extensions.crypt('YOUR_PIN', extensions.gen_salt('bf')));

create table public.shifts (date date not null, name text not null check (char_length(name) between 1 and 40), created_at timestamptz default now(), primary key (date, name));
create table public.people (name text primary key check (char_length(name) between 1 and 40), created_at timestamptz default now());
create table public.zone_photos (id uuid primary key default gen_random_uuid(), zone int not null check (zone between 1 and 19), path text not null check (path ~ '^z[0-9]{1,2}/[A-Za-z0-9_.-]+$'), name text check (char_length(name) <= 40), created_at timestamptz default now());

alter table public.shifts enable row level security;
alter table public.people enable row level security;
alter table public.zone_photos enable row level security;
create policy "read shifts" on public.shifts for select to anon, authenticated using (true);
create policy "read people" on public.people for select to anon, authenticated using (true);
create policy "read photos" on public.zone_photos for select to anon, authenticated using (true);
create policy "add photos" on public.zone_photos for insert to anon, authenticated with check (true);

create or replace function public.admin_check(pin text) returns boolean
language sql security definer set search_path = '' stable as $$
  select exists (select 1 from app_private.settings s where s.pin_hash = extensions.crypt(pin, s.pin_hash));
$$;
create or replace function public.admin_set_shift(pin text, d date, who text, on_duty boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.admin_check(pin) then raise exception 'bad pin'; end if;
  if on_duty then insert into public.shifts(date, name) values (d, who) on conflict do nothing;
  else delete from public.shifts where date = d and name = who; end if;
end $$;
create or replace function public.admin_add_person(pin text, who text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.admin_check(pin) then raise exception 'bad pin'; end if;
  insert into public.people(name) values (trim(who)) on conflict do nothing;
end $$;
create or replace function public.admin_delete_photo(pin text, photo uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.admin_check(pin) then raise exception 'bad pin'; end if;
  delete from public.zone_photos where id = photo;
end $$;
revoke all on function public.admin_check(text), public.admin_set_shift(text,date,text,boolean), public.admin_add_person(text,text), public.admin_delete_photo(text,uuid) from public;
grant execute on function public.admin_check(text), public.admin_set_shift(text,date,text,boolean), public.admin_add_person(text,text), public.admin_delete_photo(text,uuid) to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('zone-photos', 'zone-photos', true, 6291456, array['image/jpeg','image/png','image/webp']);
create policy "upload zone photos" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'zone-photos' and name ~ '^z[0-9]{1,2}/[A-Za-z0-9_.-]+$');
