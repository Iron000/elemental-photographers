alter table public.zone_photos drop constraint if exists zone_photos_path_check;
alter table public.zone_photos add constraint zone_photos_path_check check (path ~ '^(z[0-9]{1,2}|drive/[0-9]+)/[A-Za-z0-9_.-]+$');
