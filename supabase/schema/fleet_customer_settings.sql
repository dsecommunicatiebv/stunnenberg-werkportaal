create table if not exists public.portal_fleet_customer_settings (
  relation_number bigint primary key check(relation_number>0),
  relation_name text not null,
  enabled boolean not null,
  manager text not null default '',
  folder text not null default '',
  revision integer not null default 1
);
alter table public.portal_fleet_customer_settings enable row level security;
revoke all on public.portal_fleet_customer_settings from public,anon,authenticated,service_role;
create unique index if not exists portal_fleet_customer_folder_active
on public.portal_fleet_customer_settings(public.portal_fleet_manager_key(manager),public.portal_fleet_end_customer_key(folder)) where enabled;

create or replace function public.portal_read_fleet_customer_settings()
returns jsonb language plpgsql security definer set search_path = ''
as $$
begin
  perform public.portal_require_planning_owner();
  return coalesce((select jsonb_agg(jsonb_build_object('number',relation_number,'relationName',relation_name,
    'enabled',enabled,'manager',manager,'folder',folder,'revision',revision) order by relation_number)
    from public.portal_fleet_customer_settings),'[]'::jsonb);
end;
$$;

create or replace function public.portal_save_fleet_customer_settings(p_number bigint,p_name text,p_enabled boolean,
  p_manager text,p_folder text,p_revision integer)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  saved public.portal_fleet_customer_settings%rowtype;
begin
  perform public.portal_require_planning_owner();
  if p_number is null or p_number<1 or p_revision is null or p_revision<0 or p_enabled is null
    or length(coalesce(btrim(p_name),'')) not between 1 and 250
    or public.portal_fleet_manager_key(p_name) in ('bliq mobility','van leer mobility') then
    raise exception using errcode='22023',message='Controleer de wagenparkgegevens van de relatie.';
  end if;
  if p_enabled or coalesce(p_manager,'')<>'' or coalesce(p_folder,'')<>'' then
    if public.portal_fleet_manager_key(p_manager) not in ('bliq mobility','van leer mobility')
      or not public.portal_valid_order_line_vehicle_folder(array_to_string(array['P:','Projects','• Wagenparken',p_manager,p_folder,'Map'],chr(92))) then
      raise exception using errcode='22023',message='Kies een geldige klantmap bij de wagenparkbeheerder.';
    end if;
  end if;
  if p_revision=0 then
    insert into public.portal_fleet_customer_settings(relation_number,relation_name,enabled,manager,folder)
      values(p_number,p_name,p_enabled,coalesce(p_manager,''),coalesce(p_folder,''))
      on conflict (relation_number) do nothing returning * into saved;
  else
    update public.portal_fleet_customer_settings set relation_name=p_name,enabled=p_enabled,
      manager=coalesce(p_manager,''),folder=coalesce(p_folder,''),revision=revision+1
      where relation_number=p_number and revision=p_revision returning * into saved;
  end if;
  if not found then raise exception using errcode='40001',message='De wagenparkinstelling is gewijzigd. Open de relatie opnieuw.'; end if;
  return jsonb_build_object('number',saved.relation_number,'relationName',saved.relation_name,'enabled',saved.enabled,
    'manager',saved.manager,'folder',saved.folder,'revision',saved.revision);
end;
$$;

create or replace function public.portal_order_fleet_pair_allowed(p_number bigint,p_client text,p_manager text,p_customer text)
returns boolean language plpgsql stable set search_path = ''
as $$
declare
  configured public.portal_fleet_customer_settings%rowtype;
  manager_key text:=public.portal_fleet_manager_key(p_manager);
  folder_key text:=public.portal_fleet_end_customer_key(p_customer);
begin
  if manager_key not in ('bliq mobility','van leer mobility') or folder_key='' then return false; end if;
  if public.portal_fleet_manager_key(p_client)=manager_key then
    if exists(select 1 from public.portal_fleet_customer_settings s where s.enabled
      and public.portal_fleet_manager_key(s.manager)=manager_key and public.portal_fleet_end_customer_key(s.folder)=folder_key) then return true; end if;
    if exists(select 1 from public.portal_fleet_customer_settings s
      where (public.portal_fleet_manager_key(s.manager)=manager_key and public.portal_fleet_end_customer_key(s.folder)=folder_key)
       or public.portal_order_fleet_pair_allowed(s.relation_name,p_manager,p_customer)) then return false; end if;
  else
    select * into configured from public.portal_fleet_customer_settings where relation_number=p_number;
    if found then return configured.enabled and public.portal_fleet_manager_key(configured.manager)=manager_key
      and public.portal_fleet_end_customer_key(configured.folder)=folder_key; end if;
  end if;
  return public.portal_order_fleet_pair_allowed(p_client,p_manager,p_customer);
end;
$$;

revoke all on function public.portal_read_fleet_customer_settings(),public.portal_save_fleet_customer_settings(bigint,text,boolean,text,text,integer),
  public.portal_order_fleet_pair_allowed(bigint,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.portal_read_fleet_customer_settings(),public.portal_save_fleet_customer_settings(bigint,text,boolean,text,text,integer) to authenticated;
notify pgrst,'reload schema';
