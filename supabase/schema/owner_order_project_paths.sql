create or replace function public.portal_fleet_customer_allowed(manager text,customer text)
returns boolean language sql immutable set search_path = ''
as $$
  select coalesce((catalogue.customers->manager) ? customer,false)
  from (values ('{
    "Bliq Mobility":["Orona","Peterson - TLR","A&D Post","Belfor","Tums - Censo","Control Union","Elite - van Noort",
      "Home made By","ICT Conceet","Lagaay","Lantmannen","Lifecheck - Robidusgroep","MES Liften","Q-park",
      "RIG Rail Innovation Group","Rollepaal","Solarge","Stadgenoot","TM Techniek","Tools 2 Grow"],
    "van Leer Mobility":["Hommerson","Basic Arbodiensten","Impact Personeel"]
  }'::jsonb)) as catalogue(customers);
$$;
revoke all on function public.portal_fleet_customer_allowed(text,text) from public,anon,authenticated,service_role;

create or replace function public.portal_save_owner_order_projects(p_id text,p_revision integer,p_locations jsonb,p_root text default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  previous public.portal_app_order_headers%rowtype;
  saved public.portal_app_order_headers%rowtype;
  folder record;
  parts text[];
  component text;
  delimiter constant text:=chr(92);
  action jsonb;
begin
  perform public.portal_require_planning_owner();
  if coalesce(p_id,'') !~ '^order:[0-9]{6}$' or p_revision is null or p_revision<1
    or jsonb_typeof(p_locations) is distinct from 'object' then
    raise exception using errcode='22023',message='Controleer het ordernummer en de projectmappen.';
  end if;
  if (select count(*) from jsonb_each(p_locations))<>4 then
    raise exception using errcode='22023',message='Controleer de vier projectmappen.';
  end if;
  if p_root is not null then
    parts:=string_to_array(p_root,delimiter);
    if cardinality(parts)<>6 or upper(parts[1])<>'P:' or lower(parts[2])<>'projects'
      or substr(parts[6],1,7)<>(substr(p_id,7)||'_') or length(parts[6]) not between 8 and 107 then
      raise exception using errcode='22023',message='De projectmap past niet bij het ordernummer.';
    end if;
    if parts[3]='• Wagenparken' then
      if not public.portal_fleet_customer_allowed(parts[4],parts[5]) then
        raise exception using errcode='22023',message='Kies een geldige wagenparkbeheerder en klant.';
      end if;
    elsif parts[3] !~ '^• 20[0-9]{2}$' or parts[4]='' or parts[5]<>('• '||substr(p_id,7,3)) then
      raise exception using errcode='22023',message='De projectmap past niet bij het ordernummer.';
    end if;
  end if;
  for folder in select key,value from jsonb_each(p_locations) loop
    if folder.key not in ('supplied','photos','design','proofs') or jsonb_typeof(folder.value)<>'string' then
      raise exception using errcode='22023',message='Onbekende projectmap.';
    end if;
    component:=folder.value#>>'{}';
    if p_root is not null and component<>(p_root||delimiter||
      case folder.key when 'supplied' then 'aangeleverd' when 'photos' then 'foto''s'
        when 'design' then 'ontwerp' else 'proeven' end) then
      raise exception using errcode='22023',message='De submappen passen niet bij de projectmap.';
    end if;
    if component='' then continue; end if;
    parts:=string_to_array(component,delimiter);
    if length(component)>450 or cardinality(parts)<3 or upper(parts[1])<>'P:' or lower(parts[2])<>'projects' then
      raise exception using errcode='22023',message='Kies een map onder P:\Projects.';
    end if;
    foreach component in array parts[3:] loop
      if component='' or component ~* '[<>:"|?*/[:cntrl:]]|[. ]$|^(CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])([.]|$)' then
        raise exception using errcode='22023',message='Een projectmap bevat een ongeldige mapnaam.';
      end if;
    end loop;
  end loop;
  select * into previous from public.portal_app_order_headers where id=p_id and revision=p_revision and not deleted for update;
  if not found then
    raise exception using errcode='40001',message='De order is intussen gewijzigd. Open de actuele order opnieuw.';
  end if;
  action:=jsonb_build_object('action','orderProjectsChanged','locations',p_locations,'at',now(),'actor',auth.uid());
  if p_root is not null then action:=action||jsonb_build_object('root',p_root); end if;
  update public.portal_app_order_headers set
    data=previous.data||jsonb_build_object('workflowHistory',
      coalesce(nullif(previous.data->'workflowHistory','null'::jsonb),'[]'::jsonb)||jsonb_build_array(action)),
    revision=revision+1,updated_at=now(),updated_by=auth.uid()::text
  where id=p_id returning * into saved;
  return jsonb_build_object('kind','orderHeaders','id',saved.id,'data',saved.data,'deleted',saved.deleted,'revision',saved.revision);
end;
$$;
revoke all on function public.portal_save_owner_order_projects(text,integer,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.portal_save_owner_order_projects(text,integer,jsonb,text) to authenticated;
notify pgrst,'reload schema';
