-- Save only the mail confirmation on a current, centrally stored order.
create or replace function public.portal_save_order_confirmation(p_id text, p_revision integer, p_confirmation jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  previous public.portal_app_order_headers%rowtype;
  saved public.portal_app_order_headers%rowtype;
  confirmation jsonb;
  sent boolean;
  event jsonb;
begin
  perform public.portal_require_planning_owner();
  if coalesce(p_id,'') !~ '^order:[0-9]{6}$' or p_revision is null or p_revision < 1
    or jsonb_typeof(p_confirmation) is distinct from 'object'
    or coalesce(p_confirmation->>'to','') !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
    or coalesce(length(btrim(p_confirmation->>'body')),0) not between 1 and 20000
    or coalesce(length(p_confirmation->>'subject'),0) not between 1 and 300
    or jsonb_typeof(p_confirmation->'sent') is distinct from 'boolean' then
    raise exception using errcode='22023', message='Controleer het e-mailadres en de tekst van de opdrachtbevestiging.';
  end if;
  select * into previous from public.portal_app_order_headers where id=p_id and revision=p_revision and not deleted for update;
  if not found then
    raise exception using errcode='40001', message='Deze order is intussen gewijzigd. Open de actuele order opnieuw.';
  end if;
  sent:=(p_confirmation->>'sent')::boolean;
  if sent and (p_confirmation#>>'{fulfilment,complete}' is distinct from 'true'
    or coalesce(length(btrim(p_confirmation->>'reference')),0) not between 1 and 200) then
    raise exception using errcode='22023', message='Vul de levergegevens en verzendreferentie in.';
  end if;
  confirmation:=(p_confirmation-'sent'-'sentAt'-'updatedAt')||jsonb_build_object(
    'sentAt',case when sent then coalesce(nullif(previous.data#>>'{billingWorkflow,confirmation,sentAt}',''),now()::text) else '' end,
    'reference',case when sent then btrim(p_confirmation->>'reference') else '' end,'updatedAt',now());
  event:=jsonb_build_object('action','orderConfirmationRecorded','sent',sent,'reference',confirmation->>'reference','at',now(),'actor',auth.uid());
  update public.portal_app_order_headers set
    data=previous.data||jsonb_build_object('billingWorkflow',coalesce(nullif(previous.data->'billingWorkflow','null'::jsonb),'{}'::jsonb)||jsonb_build_object('confirmation',confirmation),
      'workflowHistory',coalesce(nullif(previous.data->'workflowHistory','null'::jsonb),'[]'::jsonb)||jsonb_build_array(event)),
    revision=revision+1,updated_at=now(),updated_by=auth.uid()::text
  where id=p_id returning * into saved;
  return jsonb_build_object('kind','orderHeaders','id',saved.id,'data',saved.data,'deleted',saved.deleted,'revision',saved.revision);
end;
$$;
revoke all on function public.portal_save_order_confirmation(text,integer,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.portal_save_order_confirmation(text,integer,jsonb) to authenticated;
notify pgrst,'reload schema';
