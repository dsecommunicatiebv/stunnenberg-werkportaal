alter table public.portal_order_archive_snapshots drop constraint portal_order_archive_snapshots_kind_check;
alter table public.portal_order_archive_snapshots add constraint portal_order_archive_snapshots_kind_check
 check (kind in ('orders','planning','billing'));

create or replace function public.portal_read_order_archive(p_kind text,p_digest text default null,p_part integer default null)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare result jsonb;
begin
 if auth.uid() is null or not exists(
  select 1 from auth.users u join auth.identities i on i.user_id=u.id and i.provider='azure'
  where u.id=auth.uid() and lower(u.email)='arnoud@stunnenberg.nl' and u.email_confirmed_at is not null
 ) then
  raise exception using errcode='42501',message='Orderhistorie is alleen beschikbaar voor de interne beheerder.';
 end if;
 if p_kind is null or p_kind not in ('orders','planning','billing') then
  raise exception using errcode='22023',message='Onbekend archief.';
 end if;
 if p_digest is null and p_part is null then
  select jsonb_build_object('digest',s.digest,'part_count',s.part_count,'compressed_bytes',s.compressed_bytes)
  into result from public.portal_order_archive_snapshots s
  where s.kind=p_kind and s.published_at is not null order by s.published_at desc limit 1;
 elsif p_digest ~ '^[0-9a-f]{64}$' and p_part between 0 and 63 then
  select jsonb_build_object('content',p.content) into result
  from public.portal_order_archive_parts p join public.portal_order_archive_snapshots s using(digest)
  where s.kind=p_kind and s.published_at is not null and p.digest=p_digest and p.part=p_part;
 else
  raise exception using errcode='22023',message='Ongeldig archiefdeel.';
 end if;
 return result;
end;
$$;
revoke all on function public.portal_read_order_archive(text,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.portal_read_order_archive(text,text,integer) to authenticated;
notify pgrst,'reload schema';
