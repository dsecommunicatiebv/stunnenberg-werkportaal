create or replace function public.portal_save_owner_order_details(p_kind text,p_id text,p_revision integer,p_values jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  result jsonb;
  entry jsonb;
  lease_number text;
  lease_name text;
begin
  perform public.portal_require_planning_owner();
  if p_id is null or length(p_id) not between 1 and 150 or p_revision is null or p_revision<1
    or jsonb_typeof(p_values) is distinct from 'object' or length(p_values::text)>100000 then
    raise exception using errcode='22023',message='Controleer de ordergegevens.';
  end if;
  if p_kind='orderHeaders' then
    if jsonb_typeof(p_values->'billingSetup') is distinct from 'object'
      or p_values - 'billingSetup' <> '{}'::jsonb then
      raise exception using errcode='22023',message='Controleer de factuur- en relatiegegevens.';
    end if;
    entry:=jsonb_build_object('action','orderBillingSetupChanged','setup',p_values->'billingSetup','at',now(),'actor',auth.uid());
    update public.portal_app_order_headers h set
      data=h.data||jsonb_build_object('workflowHistory',
        coalesce(nullif(h.data->'workflowHistory','null'::jsonb),'[]'::jsonb)||jsonb_build_array(entry)),
      revision=h.revision+1,updated_at=now(),updated_by=auth.uid()::text
    where h.id=p_id and h.revision=p_revision and not h.deleted
      and lower(coalesce(h.data->>'status','')) not in ('vervallen','verwijderen','verloren','cancelled','archived')
    returning jsonb_build_object('kind',p_kind,'id',h.id,'data',h.data,'revision',h.revision) into result;
  elsif p_kind='orders' then
    if p_values - array['subject','description','productSpecification','invoiceAdjustments','vehicleData','kenteken'] <> '{}'::jsonb
      or jsonb_typeof(p_values->'vehicleData') is distinct from 'object'
      or length(p_values->>'subject') not between 1 and 4000
      or length(p_values->>'description')>4000
      or exists(select from jsonb_each(p_values->'vehicleData') f where length(f.value#>>'{}')>4000) then
      raise exception using errcode='22023',message='Controleer de omschrijving en voertuiggegevens.';
    end if;
    if p_values?'invoiceAdjustments' then
      if jsonb_typeof(p_values->'invoiceAdjustments') is distinct from 'array' or jsonb_array_length(p_values->'invoiceAdjustments')>2 then
        raise exception using errcode='22023',message='Controleer de aanvullende factuurregels.';
      end if;
      if exists(select from jsonb_array_elements(p_values->'invoiceAdjustments') a
        where coalesce(a->>'kind','') not in ('debit','credit')
          or length(btrim(coalesce(a->>'description',''))) not between 1 and 200
          or coalesce(a->>'cents','') !~ '^[1-9][0-9]{0,14}$') then
        raise exception using errcode='22023',message='Controleer de aanvullende factuurregels.';
      end if;
    end if;
    lease_number:=p_values#>>'{vehicleData,leaseCompanyNumber}';
    if lease_number is not null then
      if lease_number !~ '^[1-9][0-9]{0,15}$' then
        raise exception using errcode='22023',message='Kies een geldige leasemaatschappij.';
      end if;
      select relation_name into lease_name from public.portal_lease_companies
        where relation_number=lease_number::bigint and enabled;
      if lease_name is not null then
        p_values:=jsonb_set(p_values,'{vehicleData,leasemaatschappij}',to_jsonb(lease_name));
      elsif not exists(select from public.portal_app_order_lines l where l.id=p_id and not l.deleted
        and l.data#>>'{vehicleData,leaseCompanyNumber}'=lease_number
        and l.data#>>'{vehicleData,leasemaatschappij}' is not distinct from p_values#>>'{vehicleData,leasemaatschappij}') then
        raise exception using errcode='22023',message='Kies een actieve leasemaatschappij.';
      end if;
    end if;
    update public.portal_app_order_lines l set data=l.data||p_values,
      revision=l.revision+1,updated_at=now(),updated_by=auth.uid()::text
    from public.portal_app_order_headers h
    where l.id=p_id and l.revision=p_revision and not l.deleted and h.id=l.header_id and not h.deleted
      and lower(coalesce(l.data->>'status','')) not in (
        'vervallen','verwijderen','verloren','cancelled','archived','invoiced','invoice','invoicepending','factuur','gefactureerd','billed')
      and lower(coalesce(h.data->>'status','')) not in ('vervallen','verwijderen','verloren','cancelled','archived')
      and l.data->>'invoiced' is distinct from 'true' and nullif(l.data->>'invoicedAt','') is null
      and coalesce(l.data->>'invoiceNumber','') in ('','0','—','-')
      and coalesce(l.data->>'factuurnummer','') in ('','0','—','-')
      and coalesce(l.data->>'invoice','') in ('','0','—','-')
      and (public.portal_is_order_vehicle_line(l.data) or l.data?'vehicleFolderPath'
        or nullif(coalesce(l.data#>>'{vehicleData,kenteken}',l.data->>'kenteken'),'') is not null)
    returning jsonb_build_object('kind',p_kind,'id',l.id,'data',l.data,'revision',l.revision) into result;
  else
    raise exception using errcode='22023',message='Controleer het type ordergegeven.';
  end if;
  if result is null then
    raise exception using errcode='40001',message='De order is gewijzigd of kan niet meer worden bewerkt. Open de actuele order opnieuw.';
  end if;
  return result;
end;
$$;

revoke all on function public.portal_save_owner_order_details(text,text,integer,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.portal_save_owner_order_details(text,text,integer,jsonb) to authenticated;
notify pgrst,'reload schema';
