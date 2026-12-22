create table if not exists public.portal_fleet_vehicles (
  id uuid primary key default gen_random_uuid(),
  relation_number bigint not null check (relation_number>0),
  plate text not null,
  vehicle jsonb not null,
  revision integer not null default 1,
  updated_at timestamptz not null default now(),
  unique(relation_number,plate)
);
alter table public.portal_fleet_vehicles enable row level security;
revoke all on public.portal_fleet_vehicles from public,anon,authenticated,service_role;

create or replace function public.portal_read_fleet_vehicles(p_relation bigint)
returns jsonb language plpgsql security definer set search_path = ''
as $$
begin
  perform public.portal_require_planning_owner();
  if p_relation is null or p_relation<1 then raise exception using errcode='22023',message='Kies een relatie.'; end if;
  return coalesce((select jsonb_agg(vehicle||jsonb_build_object('id',id,'revision',revision) order by plate)
    from public.portal_fleet_vehicles where relation_number=p_relation),'[]'::jsonb);
end;
$$;

create or replace function public.portal_save_fleet_vehicle(p_relation bigint,p_id uuid,p_revision integer,p_vehicle jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  plate_value text:=p_vehicle->>'plate';
  location text:=coalesce(p_vehicle->>'path','');
  parts text[];
  part text;
  saved public.portal_fleet_vehicles%rowtype;
begin
  perform public.portal_require_planning_owner();
  if p_relation is null or p_relation<1 or jsonb_typeof(p_vehicle) is distinct from 'object'
    or coalesce(plate_value,'') !~ '^[A-Z0-9]{2,12}$' or coalesce(p_vehicle->>'year','') !~ '^((19|20)[0-9]{2})?$'
    or length(coalesce(btrim(p_vehicle->>'make'),'')) not between 1 and 80
    or length(coalesce(btrim(p_vehicle->>'model'),'')) not between 1 and 80
    or not public.portal_fleet_customer_allowed(p_vehicle->>'manager',p_vehicle->>'customer') then
    raise exception using errcode='22023',message='Ongeldige voertuiggegevens.';
  end if;
  p_vehicle:=jsonb_build_object('plate',plate_value,'make',p_vehicle->>'make','model',p_vehicle->>'model',
    'year',p_vehicle->>'year','manager',p_vehicle->>'manager','customer',p_vehicle->>'customer','path',location);
  if location<>'' then
    parts:=string_to_array(location,chr(92));
    if length(location)>450 or cardinality(parts)<6 or parts[1:5]<>array['P:','Projects','• Wagenparken',p_vehicle->>'manager',p_vehicle->>'customer'] then
      raise exception using errcode='22023',message='De voertuigmap past niet bij de gekozen klant.';
    end if;
    foreach part in array parts[6:] loop
      if part='' or part ~* '[<>:"|?*/[:cntrl:]]|[. ]$|^(CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])([.]|$)' then
        raise exception using errcode='22023',message='De voertuigmap bevat een ongeldige mapnaam.';
      end if;
    end loop;
  end if;
  if p_id is null then
    insert into public.portal_fleet_vehicles(relation_number,plate,vehicle) values(p_relation,plate_value,p_vehicle)
    returning * into saved;
  else
    update public.portal_fleet_vehicles set plate=plate_value,vehicle=p_vehicle,revision=revision+1,updated_at=now()
      where relation_number=p_relation and id=p_id and revision=p_revision returning * into saved;
    if not found then raise exception using errcode='40001',message='Het voertuig is intussen gewijzigd.'; end if;
  end if;
  return saved.vehicle||jsonb_build_object('id',saved.id,'revision',saved.revision);
end;
$$;

revoke all on function public.portal_read_fleet_vehicles(bigint) from public,anon,authenticated,service_role;
grant execute on function public.portal_read_fleet_vehicles(bigint) to authenticated;
revoke all on function public.portal_save_fleet_vehicle(bigint,uuid,integer,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.portal_save_fleet_vehicle(bigint,uuid,integer,jsonb) to authenticated;
notify pgrst,'reload schema';
