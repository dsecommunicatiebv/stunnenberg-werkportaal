create or replace function public.portal_fleet_name_key(p_name text)
returns text language sql immutable set search_path = ''
as $$
  select regexp_replace(btrim(regexp_replace(lower(coalesce(p_name,'')),'[^[:alnum:]]+',' ','g')),
    ' (b ?v|n ?v|v ?o ?f|b ?v ?b ?a|b ?a)$','');
$$;

create or replace function public.portal_fleet_manager_key(p_name text)
returns text language sql immutable set search_path = ''
as $$
  select case name when 'bliq' then 'bliq mobility' when 'van leer' then 'van leer mobility' else name end
  from (select public.portal_fleet_name_key(p_name) as name) as key;
$$;

create or replace function public.portal_fleet_end_customer_key(p_name text)
returns text language sql immutable set search_path = ''
as $$
  select case name when 'ict concept' then 'ict conceet' when 'lifecheck robidusgroup' then 'lifecheck robidusgroep' else name end
  from (select public.portal_fleet_name_key(p_name) as name) as key;
$$;

create or replace function public.portal_order_fleet_pair_allowed(p_client text,p_manager text,p_customer text)
returns boolean language sql immutable set search_path = ''
as $$
  select exists (
    select 1 from jsonb_each('{
    "Bliq Mobility":["Orona","Peterson - TLR","A&D Post","Belfor","Tums - Censo","Control Union","Elite - van Noort",
      "Home made By","ICT Conceet","Lagaay","Lantmannen","Lifecheck - Robidusgroep","MES Liften","Q-park",
      "RIG Rail Innovation Group","Rollepaal","Solarge","Stadgenoot","TM Techniek","Tools 2 Grow"],
    "van Leer Mobility":["Hommerson","Basic Arbodiensten","Impact Personeel"]
  }'::jsonb) as fleet(manager,customers)
    cross join lateral jsonb_array_elements_text(fleet.customers) as member(customer)
    where public.portal_fleet_manager_key(p_manager)=public.portal_fleet_manager_key(fleet.manager)
      and public.portal_fleet_end_customer_key(p_customer)=public.portal_fleet_end_customer_key(member.customer)
      and (public.portal_fleet_manager_key(p_client)=public.portal_fleet_manager_key(fleet.manager)
        or public.portal_fleet_end_customer_key(p_client)=public.portal_fleet_end_customer_key(member.customer)
        or exists (select 1 from unnest(string_to_array(member.customer,' - ')) as alias(name)
          where public.portal_fleet_end_customer_key(p_client)=public.portal_fleet_end_customer_key(alias.name)))
  );
$$;

create or replace function public.portal_valid_order_line_vehicle_folder(p_path text)
returns boolean language sql immutable set search_path = ''
as $$
  select coalesce(length(p_path)<=450 and cardinality(parts)=6
    and parts[1:3]=array['P:','Projects','• Wagenparken'] and parts[6] !~ '^[0-9]{6}_' and not exists (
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
      and public.portal_order_fleet_pair_allowed(line.customer_number,result#>>'{header,client}',
        split_part(choice.path,chr(92),4),split_part(choice.path,chr(92),5))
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
  if p_id is null or p_revision is null or p_revision<1 or (p_path is distinct from '' and not public.portal_valid_order_line_vehicle_folder(p_path)) then
    raise exception using errcode='22023',message='Kies een geldige merk-typemap.';
  end if;
  update public.portal_app_order_lines as line set
    data=case when p_path='' then line.data-'vehicleFolderPath' else line.data||jsonb_build_object('vehicleFolderPath',p_path) end,
    revision=line.revision+1,updated_at=now(),updated_by=auth.uid()::text
  where line.id=p_id and line.revision=p_revision and not line.deleted and public.portal_is_order_vehicle_line(line.data)
    and (p_path='' or line.data->>'vehicleFolderCustomerPath' is null
      or starts_with(lower(p_path),lower((line.data->>'vehicleFolderCustomerPath')||chr(92))))
    and exists(select 1 from public.portal_app_order_headers as header where header.id=line.header_id and not header.deleted
      and (p_path='' or public.portal_order_fleet_pair_allowed(header.customer_number,header.data->>'client',split_part(p_path,chr(92),4),split_part(p_path,chr(92),5))))
  returning line.* into saved;
  if not found then raise exception using errcode='40001',message='De voertuigregel is intussen gewijzigd. Open de actuele orderregel opnieuw.'; end if;
  return jsonb_build_object('kind','orders','id',saved.id,'data',saved.data,'revision',saved.revision,'deleted',saved.deleted);
end;
$$;

revoke all on function public.portal_fleet_name_key(text),public.portal_fleet_manager_key(text),public.portal_fleet_end_customer_key(text),public.portal_order_fleet_pair_allowed(text,text,text),public.portal_valid_order_line_vehicle_folder(text),public.portal_is_order_vehicle_line(jsonb) from public,anon,authenticated,service_role;
revoke all on function public.portal_create_order_with_vehicle_folders(text,jsonb,jsonb,jsonb),public.portal_save_order_line_vehicle_folder(text,integer,text) from public,anon,authenticated,service_role;
grant execute on function public.portal_create_order_with_vehicle_folders(text,jsonb,jsonb,jsonb),public.portal_save_order_line_vehicle_folder(text,integer,text) to authenticated;
notify pgrst,'reload schema';
