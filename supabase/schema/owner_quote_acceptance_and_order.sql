create function public.portal_record_owner_quote_acceptance(p_source text,p_expected jsonb,p_acceptance jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  line_ids text[];
  actual jsonb;
  records jsonb;
  head_record jsonb;
  decision jsonb;
  is_test boolean;
  actor text;
  label text;
  moment timestamptz:=now();
begin
  perform public.portal_require_planning_owner();
  actor:=auth.uid()::text;
  if coalesce(p_source,'') !~ '^(dossier|request):.{1,150}$'
    or jsonb_typeof(p_expected->'lines') is distinct from 'object'
    or (p_source like 'dossier:%' and coalesce(p_expected->>'header','') !~ '^[1-9][0-9]{0,8}$')
    or jsonb_typeof(p_acceptance) is distinct from 'object'
    or coalesce(length(btrim(p_acceptance->>'name')),0) not between 1 and 120
    or coalesce(length(p_acceptance->>'note'),0)>1000 then
    raise exception using errcode='22023',message='Controleer de offerte en de gegevens van het akkoord.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_source,8531));
  if p_source like 'dossier:%' then
    perform 1 from public.portal_request_groups
      where id=substr(p_source,9) and revision=(p_expected->>'header')::integer and not deleted for update;
    if not found then return null; end if;
  end if;
  select array_agg(id),jsonb_object_agg(id,revision),
    bool_and(nullif(data->>'quoteTestWaitingAt','') is not null and nullif(data->>'emailSentAt','') is null)
    into line_ids,actual,is_test from (
      select id,revision,data from public.portal_request_lines
      where not deleted and status<>'declined' and data->'deleted' is distinct from 'true'::jsonb
        and nullif(data->>'deletedAt','') is null
        and (p_source='dossier:'||group_id or (p_source='request:'||id and group_id is null))
      order by id for update
    ) as lines;
  if actual is null or actual is distinct from p_expected->'lines' or exists (
    select 1 from public.portal_request_lines where id=any(line_ids)
      and (status<>'sent' or nullif(data->>'orderNumber','') is not null)
  ) then return null; end if;
  if is_test then
    return public.portal_owner_quote_workflow_test(p_source,p_expected,p_acceptance);
  end if;
  decision:=jsonb_build_object('method','email','source','mail-return','name',btrim(p_acceptance->>'name'),
    'note',coalesce(btrim(p_acceptance->>'note'),''),'at',moment);
  label:='Akkoord per e-mail ontvangen van '||(decision->>'name');
  with changed as (
    update public.portal_request_lines set status='approved',revision=revision+1,updated_at=moment,updated_by=actor,
      data=data||jsonb_build_object('status','approved','approvedAt',moment,'statusStartedAt',moment,
        'acceptance',decision||jsonb_build_object('version',data->'version'),
        'history',coalesce(nullif(data->'history','null'::jsonb),'[]'::jsonb)||jsonb_build_array(label))
    where id=any(line_ids) returning id,data,deleted,revision
  )
  select jsonb_agg(to_jsonb(changed)||'{"kind":"requests"}'::jsonb) into records from changed;
  if p_source like 'dossier:%' then
    update public.portal_request_groups set data=data||jsonb_build_object('acceptance',decision,'approvedAt',moment),
      revision=revision+1,updated_at=moment,updated_by=actor
    where id=substr(p_source,9)
    returning jsonb_build_object('kind','dossiers','id',id,'data',data,'revision',revision,'deleted',deleted) into head_record;
    records:=records||jsonb_build_array(head_record);
  end if;
  return jsonb_build_object('records',records);
end;
$$;

create function public.portal_create_owner_order(p_source text,p_expected jsonb,p_values jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  field text;
begin
  perform public.portal_require_planning_owner();
  if coalesce(p_source,'') !~ '^(dossier|request):.{1,150}$'
    or jsonb_typeof(p_expected->'lines') is distinct from 'object'
    or p_expected->'lines'='{}'::jsonb
    or (p_source like 'dossier:%' and coalesce(p_expected->>'header','') !~ '^[1-9][0-9]{0,8}$')
    or jsonb_typeof(p_values) is distinct from 'object'
    or coalesce(p_values->>'numberFloor','') !~ '^6[0-9]{5}$'
    or coalesce(p_values->>'due','') !~ '^(20[0-9]{2}-[0-9]{2}-[0-9]{2})?$' then
    raise exception using errcode='22023',message='Controleer de ordergegevens en de bronversie.';
  end if;
  if (select count(*) from jsonb_each(p_expected->'lines'))>100 or exists (
    select 1 from jsonb_each(p_expected->'lines') where jsonb_typeof(value)<>'number' or value::text !~ '^[1-9][0-9]{0,8}$'
  ) then
    raise exception using errcode='22023',message='De orderregels of bronversie zijn ongeldig.';
  end if;
  foreach field in array array['po','instruction','acceptedBy','acceptanceNote','due','forceReason'] loop
    if p_values ? field and (jsonb_typeof(p_values->field)<>'string' or length(p_values->>field)>4000) then
      raise exception using errcode='22023',message='Controleer de ordergegevens.';
    end if;
  end loop;
  return public.portal_create_app_order(p_source,p_expected,p_values,auth.uid()::text);
end;
$$;

revoke all on function public.portal_record_owner_quote_acceptance(text,jsonb,jsonb),public.portal_create_owner_order(text,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.portal_record_owner_quote_acceptance(text,jsonb,jsonb),public.portal_create_owner_order(text,jsonb,jsonb) to authenticated;
notify pgrst,'reload schema';
