-- Test workflow changes use the same status and locks as personal quote links.
create function public.portal_owner_quote_workflow_test(p_source text,p_expected jsonb,p_acceptance jsonb default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  line_ids text[];
  actual jsonb;
  records jsonb;
  head_record jsonb;
  old_snapshot jsonb;
  decision jsonb;
  acting_user text;
  label text;
  moment timestamptz:=now();
begin
  perform public.portal_require_planning_owner();
  acting_user:=auth.uid()::text;
  if coalesce(p_source,'') !~ '^(dossier|request):.{1,150}$'
    or jsonb_typeof(p_expected->'lines') is distinct from 'object'
    or (p_source like 'dossier:%' and coalesce(p_expected->>'header','') !~ '^[1-9][0-9]{0,8}$')
    or (p_acceptance is not null and (jsonb_typeof(p_acceptance) is distinct from 'object'
      or coalesce(length(btrim(p_acceptance->>'name')),0) not between 1 and 120
      or coalesce(length(p_acceptance->>'note'),0)>1000)) then
    raise exception using errcode='22023',message='Controleer de offerte en de gegevens van het testakkoord.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_source,8531));
  if p_source like 'dossier:%' then
    perform 1 from public.portal_request_groups
      where id=substr(p_source,9) and revision=(p_expected->>'header')::integer and not deleted for update;
    if not found then return null; end if;
  end if;
  select array_agg(id),jsonb_object_agg(id,revision) into line_ids,actual from (
    select id,revision from public.portal_request_lines
    where not deleted and status<>'declined' and data->'deleted' is distinct from 'true'::jsonb
      and nullif(data->>'deletedAt','') is null
      and (p_source='dossier:'||group_id or (p_source='request:'||id and group_id is null))
    order by id for update
  ) as lines;
  if actual is null or actual is distinct from p_expected->'lines' or exists (
    select 1 from public.portal_request_lines where id=any(line_ids)
      and (status not in ('ready','sent') or nullif(data->>'orderNumber','') is not null)
  ) then return null; end if;
  if p_acceptance is null then
    if not exists (select 1 from public.portal_request_lines where id=any(line_ids) and status='ready') then
      return jsonb_build_object('records','[]'::jsonb);
    end if;
    if exists (select 1 from public.portal_request_lines where id=any(line_ids) and status='sent'
        and nullif(data->>'quoteTestWaitingAt','') is null) then return null; end if;
    old_snapshot:=public.portal_quote_link_snapshot(p_source);
    label:='Testofferte op Wachten op fiat gezet';
    with changed as (
      update public.portal_request_lines set status='sent',revision=revision+1,updated_at=moment,updated_by=acting_user,
        data=data||jsonb_build_object('status','sent','quoteTestWaitingAt',moment,'statusStartedAt',moment,
          'history',coalesce(nullif(data->'history','null'::jsonb),'[]'::jsonb)||jsonb_build_array(label))
      where id=any(line_ids) and status='ready' returning id,data,deleted,revision
    )
    select jsonb_agg(to_jsonb(changed)||'{"kind":"requests"}'::jsonb) into records from changed;
    update public.portal_quote_links set source_snapshot=public.portal_quote_link_snapshot(p_source)
      where source_key=p_source and source_snapshot=old_snapshot
        and expires_at>moment and accepted_at is null and change_requested_at is null;
  else
    if exists (select 1 from public.portal_request_lines where id=any(line_ids)
       and (status<>'sent' or nullif(data->>'quoteTestWaitingAt','') is null
         or nullif(data->>'emailSentAt','') is not null)) then return null; end if;
    decision:=jsonb_build_object('method','test','source','workflow-test','name',btrim(p_acceptance->>'name'),
      'note',coalesce(btrim(p_acceptance->>'note'),''),'at',moment);
    label:='Testakkoord vastgelegd door '||(decision->>'name');
    with changed as (
      update public.portal_request_lines set status='approved',revision=revision+1,updated_at=moment,updated_by=acting_user,
        data=data||jsonb_build_object('status','approved','approvedAt',moment,'statusStartedAt',moment,
          'acceptance',decision||jsonb_build_object('version',data->'version'),
          'history',coalesce(nullif(data->'history','null'::jsonb),'[]'::jsonb)||jsonb_build_array(label))
      where id=any(line_ids) returning id,data,deleted,revision
    )
    select jsonb_agg(to_jsonb(changed)||'{"kind":"requests"}'::jsonb) into records from changed;
    if p_source like 'dossier:%' then
      update public.portal_request_groups set data=data||jsonb_build_object('acceptance',decision,'approvedAt',moment),
        revision=revision+1,updated_at=moment,updated_by=acting_user
      where id=substr(p_source,9)
      returning jsonb_build_object('kind','dossiers','id',id,'data',data,'revision',revision,'deleted',deleted) into head_record;
      records:=records||jsonb_build_array(head_record);
    end if;
  end if;
  return jsonb_build_object('records',records);
end;
$$;
revoke all on function public.portal_owner_quote_workflow_test(text,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.portal_owner_quote_workflow_test(text,jsonb,jsonb) to authenticated;
notify pgrst,'reload schema';
