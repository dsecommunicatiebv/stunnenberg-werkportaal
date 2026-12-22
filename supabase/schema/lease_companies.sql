create table if not exists public.portal_lease_companies (
  relation_number bigint primary key check(relation_number>0),
  relation_name text not null check(length(btrim(relation_name)) between 1 and 250),
  enabled boolean not null,
  revision integer not null default 1,
  updated_at timestamptz not null default now(),
  updated_by text not null
);

alter table public.portal_lease_companies enable row level security;
revoke all on public.portal_lease_companies from public,anon,authenticated,service_role;

create or replace function public.portal_read_lease_companies()
returns jsonb language plpgsql security definer set search_path = ''
as $$
begin
  perform public.portal_require_planning_owner();
  return coalesce((select jsonb_agg(jsonb_build_object('number',relation_number,'name',relation_name,
    'enabled',enabled,'revision',revision) order by relation_name,relation_number) from public.portal_lease_companies),'[]'::jsonb);
end;
$$;

create or replace function public.portal_save_lease_company(p_number bigint,p_name text,p_enabled boolean,p_revision integer)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  saved public.portal_lease_companies%rowtype;
begin
  perform public.portal_require_planning_owner();
  if p_number is null or p_number<1 or p_revision is null or p_revision<0 or p_enabled is null
    or length(btrim(coalesce(p_name,''))) not between 1 and 250 then
    raise exception using errcode='22023',message='Controleer de relatie.';
  end if;
  if p_revision=0 then
    insert into public.portal_lease_companies(relation_number,relation_name,enabled,updated_by)
      values(p_number,p_name,p_enabled,auth.uid()::text)
      on conflict (relation_number) do nothing returning * into saved;
  else
    update public.portal_lease_companies set relation_name=p_name,enabled=p_enabled,
      revision=revision+1,updated_at=now(),updated_by=auth.uid()::text
      where relation_number=p_number and revision=p_revision returning * into saved;
  end if;
  if not found then
    raise exception using errcode='40001',message='De lease-instelling is inmiddels gewijzigd. Open de relatie opnieuw.';
  end if;
  return jsonb_build_object('number',saved.relation_number,'name',saved.relation_name,'enabled',saved.enabled,'revision',saved.revision);
end;
$$;

revoke all on function public.portal_read_lease_companies(),public.portal_save_lease_company(bigint,text,boolean,integer)
  from public,anon,authenticated,service_role;
grant execute on function public.portal_read_lease_companies(),public.portal_save_lease_company(bigint,text,boolean,integer)
  to authenticated;
notify pgrst,'reload schema';
