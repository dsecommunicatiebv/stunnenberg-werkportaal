create or replace function public.portal_require_planning_owner()
returns void language plpgsql security definer set search_path=''
as $$
begin
 if auth.uid() is null or not exists(
  select 1 from auth.users u join auth.identities i on i.user_id=u.id and i.provider='azure'
  where u.id=auth.uid() and lower(u.email)='arnoud@stunnenberg.nl' and u.email_confirmed_at is not null
 ) then
  raise exception using errcode='42501',message='Planning is alleen beschikbaar voor de interne beheerder.';
 end if;
end;
$$;
create or replace function public.portal_read_workspace_planning(p_offset integer default 0)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare records jsonb;
begin
 perform public.portal_require_planning_owner();
 if p_offset is null or p_offset<0 or p_offset>100000 then
  raise exception using errcode='22023',message='Ongeldige pagina.';
 end if;
 select coalesce(jsonb_agg(to_jsonb(p) order by p.id),'[]'::jsonb) into records
 from (select id,data,revision,deleted from public.portal_app_plan_items order by id limit 50 offset p_offset) p;
 return jsonb_build_object('records',records,'more',jsonb_array_length(records)=50);
end;
$$;
create or replace function public.portal_write_access_planning(p_id text,p_revision integer,p_data jsonb,p_deleted boolean default false)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 reference public.portal_access_plan_sources%rowtype;
 written public.portal_app_plan_items%rowtype;
 submitted_date text;
 source_id text;
begin
 perform public.portal_require_planning_owner();
 if p_id is null or p_id !~ '^[1-9][0-9]{0,15}$' or p_id::numeric>9007199254740991
    or p_revision is null or p_revision<0 or jsonb_typeof(p_data) is distinct from 'object'
    or p_data->>'id' is distinct from p_id then
  raise exception using errcode='22023',message='Controleer de planningsregel.';
 end if;
 submitted_date:=p_data->>'date';
 if coalesce(submitted_date,'') !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' or
    coalesce(p_data->>'hours','') !~ '^[0-9]+(\.[0-9]+)?$' or
    jsonb_typeof(p_data->'people') is distinct from 'array' then
  raise exception using errcode='22023',message='Controleer de werkdag, uren en medewerkers.';
 end if;
 if to_char(submitted_date::date,'YYYY-MM-DD')<>submitted_date or (p_data->>'hours')::numeric>10000 or
    jsonb_array_length(p_data->'people')>20 or exists(
     select 1 from jsonb_array_elements(p_data->'people') as person(value)
     where jsonb_typeof(person.value)<>'string' or length(person.value#>>'{}')>100
    ) then
  raise exception using errcode='22023',message='Controleer de werkdag, uren en medewerkers.';
 end if;

 source_id:=p_data->>'sourceLineId';
 select * into reference from public.portal_access_plan_sources where id=source_id;
 if not found or p_data->>'orderNumber' is distinct from reference.order_number
    or p_data->>'planningGroup' is distinct from reference.route||':'||reference.order_number
    or p_data->>'accessArchiveKey' is distinct from reference.archive_key
    or p_data->>'customerNumber' is distinct from reference.customer_number::text then
  raise exception using errcode='23514',message='De planning hoort niet bij deze Access-orderregel.';
 end if;
 p_data:=p_data||jsonb_build_object('central',true);
 if p_revision=0 then
  insert into public.portal_app_plan_items(id,customer_number,access_source_line_id,data,deleted,updated_by)
  values(p_id,reference.customer_number,source_id,p_data,coalesce(p_deleted,false),auth.uid()::text)
  on conflict(id) do nothing returning * into written;
 else
  update public.portal_app_plan_items
  set data=p_data,deleted=coalesce(p_deleted,false),revision=revision+1,updated_at=now(),updated_by=auth.uid()::text
  where id=p_id and access_source_line_id=source_id and revision=p_revision and not deleted
  returning * into written;
 end if;
 if written.id is null then
  raise exception using errcode='40001',message='Dit planitem is intussen gewijzigd. Haal de actuele planning opnieuw op.';
 end if;
 return jsonb_build_object('ok',true,'id',written.id,'kind','plan','revision',written.revision,'data',written.data);
end;
$$;
revoke all on function public.portal_require_planning_owner() from public,anon,authenticated,service_role;
revoke all on function public.portal_read_workspace_planning(integer) from public,anon,authenticated,service_role;
revoke all on function public.portal_write_access_planning(text,integer,jsonb,boolean) from public,anon,authenticated,service_role;
grant execute on function public.portal_read_workspace_planning(integer), public.portal_write_access_planning(text,integer,jsonb,boolean) to authenticated;
notify pgrst,'reload schema';
