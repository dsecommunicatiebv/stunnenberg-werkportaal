-- The signed-in Werkportaal owner can issue and read quote links using the existing quote workflow.
create or replace function public.portal_issue_owner_quote_link(p_payload jsonb, p_hash text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  offer jsonb := p_payload->'offer';
  expected jsonb := p_payload->'expected';
begin
  perform public.portal_require_planning_owner();
  if coalesce(p_hash,'') !~ '^[0-9a-f]{64}$'
     or coalesce(p_payload->>'sourceKey','') !~ '^(dossier|request):.{1,150}$'
     or jsonb_typeof(expected->'lines') is distinct from 'object'
     or expected->'lines' = '{}'::jsonb
     or (p_payload->>'sourceKey' like 'dossier:%' and
         coalesce(expected->>'header','') !~ '^[1-9][0-9]{0,8}$')
     or jsonb_typeof(offer->'number') is distinct from 'string'
     or coalesce(offer->>'number','') !~ '^([1-9][0-9]{0,5}|[BDC]off-[0-9]{2}-[0-9]{4})$'
     or jsonb_typeof(offer->'title') is distinct from 'string'
     or coalesce(length(btrim(offer->>'title')),0) not between 1 and 300
     or jsonb_typeof(offer->'version') is distinct from 'number'
     or coalesce(offer->>'version','') !~ '^[1-9][0-9]{0,14}$'
     or jsonb_typeof(offer->'pdf') is distinct from 'string'
     or coalesce(length(offer->>'pdf'),0) > 254000
     or coalesce(offer->>'pdf','') !~ '^JVBERi0[A-Za-z0-9+/]*={0,2}$' then
    raise exception using errcode = '22023', message = 'Sla de volledige offerte met offertenummer op voordat je een klantlink maakt.';
  end if;
  if exists(select from jsonb_each(expected->'lines') where jsonb_typeof(value) <> 'number' or value::text !~ '^[1-9][0-9]{0,8}$') then
    raise exception using errcode = '22023', message = 'Open de actuele offerte opnieuw voordat je een klantlink maakt.';
  end if;
  return public.portal_issue_quote_link(jsonb_build_object('sourceKey',p_payload->>'sourceKey','expected',expected,
    'offer',jsonb_build_object('number',offer->>'number','title',offer->>'title','version',offer->'version','pdf',offer->>'pdf')),p_hash);
end;
$$;

create or replace function public.portal_read_owner_quote_updates()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  perform public.portal_require_planning_owner();
  return jsonb_build_object('records',coalesce((
    select jsonb_agg(to_jsonb(changed) - 'updated_at' order by changed.updated_at desc, changed.id)
    from (
      (select 'requests' as kind,id,data,revision,deleted,updated_at from public.portal_request_lines
        where updated_by='klantlink' and not deleted order by updated_at desc,id limit 150)
      union all
      (select 'dossiers' as kind,id,data,revision,deleted,updated_at from public.portal_request_groups
        where updated_by='klantlink' and not deleted order by updated_at desc,id limit 150)
    ) changed
  ),'[]'::jsonb));
end;
$$;

revoke all on function public.portal_issue_owner_quote_link(jsonb,text) from public,anon,authenticated,service_role;
revoke all on function public.portal_read_owner_quote_updates() from public,anon,authenticated,service_role;
grant execute on function public.portal_issue_owner_quote_link(jsonb,text), public.portal_read_owner_quote_updates() to authenticated;
notify pgrst,'reload schema';
