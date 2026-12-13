create table public.portal_access_order_edits (
 archive_key text primary key check (archive_key ~ '^access:102:(drij|belettering):[1-9][0-9]*$'),
 po text not null check (length(po)<=150),
 description text not null check (length(btrim(description))<=500),
 customer_reference text not null check (length(customer_reference)<=1000),
 revision integer not null default 1,
 updated_at timestamptz not null default now(),updated_by uuid not null
);
alter table public.portal_access_order_edits enable row level security;
revoke all on public.portal_access_order_edits from public,anon,authenticated,service_role;

create or replace function public.portal_read_access_order_edits()
returns jsonb language plpgsql security definer set search_path=''
as $$
begin
 perform public.portal_require_planning_owner();
 return (select coalesce(jsonb_agg(jsonb_build_object('key',archive_key,'po',po,'description',description,'customerReference',customer_reference,'revision',revision)),'[]'::jsonb)
         from public.portal_access_order_edits);
end;
$$;

create or replace function public.portal_write_access_order_edit(p_key text,p_po text,p_description text,p_customer_reference text,p_revision integer)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare written public.portal_access_order_edits%rowtype;
begin
 perform public.portal_require_planning_owner();
 if p_key is null or length(p_key)>100 or p_key !~ '^access:102:(drij|belettering):[1-9][0-9]*$'
    or p_po is null or length(btrim(p_po))>150 or p_po~'[[:cntrl:]]'
    or p_description is null or length(btrim(p_description))>500
    or p_customer_reference is null or length(btrim(p_customer_reference))>1000
    or p_revision is null or p_revision<0 then
  raise exception using errcode='22023',message='Controleer het PO-nummer en de orderomschrijving.';
 end if;
 if p_revision=0 then
  insert into public.portal_access_order_edits(archive_key,po,description,customer_reference,updated_by)
  values(p_key,btrim(p_po),btrim(p_description),btrim(p_customer_reference),auth.uid())
  on conflict(archive_key) do nothing returning * into written;
 else
  update public.portal_access_order_edits set po=btrim(p_po),description=btrim(p_description),customer_reference=btrim(p_customer_reference),
   revision=revision+1,updated_at=now(),updated_by=auth.uid()
  where archive_key=p_key and revision=p_revision returning * into written;
 end if;
 if written.archive_key is null then
  raise exception using errcode='40001',message='De ordergegevens zijn intussen gewijzigd. Open de order opnieuw.';
 end if;
 return jsonb_build_object('key',written.archive_key,'po',written.po,'description',written.description,'customerReference',written.customer_reference,'revision',written.revision);
end;
$$;
revoke all on function public.portal_read_access_order_edits(),public.portal_write_access_order_edit(text,text,text,text,integer)
 from public,anon,authenticated,service_role;
grant execute on function public.portal_read_access_order_edits(),public.portal_write_access_order_edit(text,text,text,text,integer) to authenticated;
notify pgrst,'reload schema';
