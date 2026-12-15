alter table public.zone_photos add column if not exists kind text not null default 'solo' check (kind in ('solo','group'));
