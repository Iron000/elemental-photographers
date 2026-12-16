create or replace function public.admin_update_photo(pin text, photo uuid, z int, k text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.admin_check(pin) then raise exception 'bad pin'; end if;
  if z < 1 or z > 19 or k not in ('solo','group') then raise exception 'bad value'; end if;
  update public.zone_photos set zone = z, kind = k where id = photo;
end $$;
revoke all on function public.admin_update_photo(text,uuid,int,text) from public;
grant execute on function public.admin_update_photo(text,uuid,int,text) to anon, authenticated;
