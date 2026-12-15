-- The Render app uses the signed-in owner's Supabase token for workspace reads.
create or replace function public.portal_read_workspace_records(p_kind text, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  source_table text;
  records jsonb;
begin
  perform public.portal_require_planning_owner();
  source_table := case p_kind
    when 'dossiers' then 'portal_request_groups'
    when 'requests' then 'portal_request_lines'
    when 'customerRecords' then 'portal_customer_mutations'
    when 'billingFinance' then 'portal_billing_mutations'
    when 'customerVatRates' then 'portal_vat_mutations'
    when 'orderHeaders' then 'portal_app_order_headers'
    when 'orders' then 'portal_app_order_lines'
    when 'orderPlanningSettings' then 'portal_app_plan_settings'
  end;
  if source_table is null or p_offset is null or p_offset < 0 or p_offset > 100000 then
    raise exception using errcode = '22023', message = 'Ongeldige aanvraag voor centrale gegevens.';
  end if;
  execute format(
    'select coalesce(jsonb_agg(to_jsonb(page) order by page.id), ''[]''::jsonb)
      from (select id, data, revision, deleted from public.%I order by id limit 50 offset $1) page',
    source_table
  ) into records using p_offset;
  return jsonb_build_object('records', records, 'more', jsonb_array_length(records) = 50);
end;
$$;
revoke all on function public.portal_read_workspace_records(text, integer) from public, anon, authenticated, service_role;
grant execute on function public.portal_read_workspace_records(text, integer) to authenticated;
notify pgrst, 'reload schema';
