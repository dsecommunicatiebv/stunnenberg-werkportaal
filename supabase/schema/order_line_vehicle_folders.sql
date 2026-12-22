create or replace function public.portal_valid_order_line_vehicle_folder(p_path text)
returns boolean language sql immutable set search_path = ''
as $$
  select coalesce(length(p_path)<=450 and cardinality(parts)=6
    and parts[1:3]=array['P:','Projects','• Wagenparken'] and not exists (
      select 1 from unnest(parts[4:6]) as entry(part)
      where part='' or part ~* '[<>:"|?*/[:cntrl:]]|[. ]$|^(CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])([.]|$)'
    ),false)
  from (select string_to_array(p_path,chr(92)) as parts) as path;
$$;

create or replace function public.portal_is_order_vehicle_line(p_data jsonb)
returns boolean language sql immutable set search_path = ''
as $$
  select coalesce(jsonb_typeof(p_data->'vehicleCalculation')='object',false) or exists (
    select 1 from unnest(array['type','werksoort','workType','workSoort','action']) as field(name)
    where lower(btrim(p_data->>name)) in ('voertuig','vehicle','voertuigbelettering','wrap')
  );
$$;

create or replace function public.portal_create_order_with_vehicle_folders(
  p_source text,p_expected jsonb,p_values jsonb,p_folders jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  result jsonb;
  updated jsonb;
  affected integer;
begin
  perform public.portal_require_planning_owner();
  if jsonb_typeof(p_folders) is distinct from 'array' or jsonb_array_length(p_folders) not between 1 and 1000 then
    raise exception using errcode='22023',message='Controleer de gekozen voertuigprojectmappen.';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_folders) as choice("sourceId" text,unit integer,path text)
    where length(coalesce(choice."sourceId",'')) not between 1 and 150 or choice.unit is null or choice.unit not between 1 and 1000
      or not public.portal_valid_order_line_vehicle_folder(choice.path)
  ) or exists (
    select 1 from jsonb_to_recordset(p_folders) as choice("sourceId" text,unit integer)
    group by choice."sourceId",choice.unit having count(*)>1
  ) then
    raise exception using errcode='22023',message='Controleer de gekozen voertuigregels en mappen.';
  end if;

  result:=public.portal_create_owner_order(p_source,p_expected,p_values);
  if result->'existing'='true'::jsonb then return result; end if;

  with changed as (
    update public.portal_app_order_lines as line set
      data=line.data||jsonb_build_object('vehicleFolderPath',choice.path),
      revision=line.revision+1,updated_at=now(),updated_by=auth.uid()::text
    from jsonb_to_recordset(p_folders) as choice("sourceId" text,unit integer,path text)
    where line.header_id=result#>>'{header,id}' and not line.deleted and line.source_request_id=choice."sourceId"
      and coalesce((line.data->>'vehicleSplitIndex')::integer,1)=choice.unit and public.portal_is_order_vehicle_line(line.data)
    returning line.*
  )
  select count(*), jsonb_object_agg(id,jsonb_build_object('kind','orders','id',id,'data',data,'revision',revision,'deleted',deleted))
    into affected,updated from changed;
  if affected<>jsonb_array_length(p_folders) then
    raise exception using errcode='22023',message='Een gekozen map hoort bij een voertuigregel die niet is aangemaakt.';
  end if;

  return jsonb_set(result,'{records}',(
    select jsonb_agg(case when record->>'kind'='orders' then coalesce(updated->(record->>'id'),record) else record end order by position)
      from jsonb_array_elements(result->'records') with ordinality as records(record,position)
  ));
end;
$$;

create or replace function public.portal_save_order_line_vehicle_folder(p_id text,p_revision integer,p_path text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  saved public.portal_app_order_lines%rowtype;
begin
  perform public.portal_require_planning_owner();
  if p_id is null or p_revision is null or p_revision<1 or not public.portal_valid_order_line_vehicle_folder(p_path) then
    raise exception using errcode='22023',message='Kies een geldige merk-typemap.';
  end if;
  update public.portal_app_order_lines as line set
    data=line.data||jsonb_build_object('vehicleFolderPath',p_path),
    revision=line.revision+1,updated_at=now(),updated_by=auth.uid()::text
  where line.id=p_id and line.revision=p_revision and not line.deleted and public.portal_is_order_vehicle_line(line.data)
    and exists(select 1 from public.portal_app_order_headers as header where header.id=line.header_id and not header.deleted)
  returning line.* into saved;
  if not found then raise exception using errcode='40001',message='De voertuigregel is intussen gewijzigd. Open de actuele orderregel opnieuw.'; end if;
  return jsonb_build_object('kind','orders','id',saved.id,'data',saved.data,'revision',saved.revision,'deleted',saved.deleted);
end;
$$;

revoke all on function public.portal_valid_order_line_vehicle_folder(text),public.portal_is_order_vehicle_line(jsonb) from public,anon,authenticated,service_role;
revoke all on function public.portal_create_order_with_vehicle_folders(text,jsonb,jsonb,jsonb),public.portal_save_order_line_vehicle_folder(text,integer,text) from public,anon,authenticated,service_role;
grant execute on function public.portal_create_order_with_vehicle_folders(text,jsonb,jsonb,jsonb),public.portal_save_order_line_vehicle_folder(text,integer,text) to authenticated;
notify pgrst,'reload schema';
