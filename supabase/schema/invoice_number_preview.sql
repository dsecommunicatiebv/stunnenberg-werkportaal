alter table public.portal_invoice_registrations add column if not exists number_request_id uuid;
create unique index if not exists portal_invoice_registrations_number_request
 on public.portal_invoice_registrations(number_request_id) where number_request_id is not null;

create or replace function public.portal_invoice_number_series(p_routes text[], p_date date)
returns table(counter_key text,prefix text,width integer,max_value integer)
language plpgsql stable set search_path=''
as $$
declare yr integer:=extract(year from p_date)::integer; category text;
begin
 if p_date is null or yr>=2100 or coalesce(cardinality(p_routes),0) not between 1 and 2 or
  exists(select from unnest(p_routes) as route where route is null or route not in ('Belettering','Drukwerk')) then
  raise exception using errcode='22023',message='Controleer de werksoort en het jaar voor het factuurnummer.';
 end if;
 if yr<2027 then
  return query select 'invoice-wp:'||yr,'WP-'||yr||'-',6,999999;
  return;
 end if;
 select case when count(distinct route)=2 then 'C' else left(min(route),1) end into category from unnest(p_routes) route;
 return query select 'document:'||category||'fac:'||yr,category||'fac-'||right(yr::text,2)||'-',4,9999;
end;
$$;

create or replace function public.portal_preview_work_invoice_number(p_routes text[])
returns jsonb language plpgsql security definer set search_path=''
as $$
declare series record; candidate bigint; proposed text;
begin
 perform public.portal_require_planning_owner();
 select * into series from public.portal_invoice_number_series(p_routes,public.portal_document_day());
 select coalesce((select last_value from public.portal_app_counters where name=series.counter_key),0)+1 into candidate;
 while candidate<=series.max_value loop
  proposed:=series.prefix||lpad(candidate::text,series.width,'0');
  if not exists(select from public.portal_invoice_registrations where invoice_key=upper(proposed))
    and not exists(select from public.portal_issued_invoices where number=proposed) then
   return jsonb_build_object('number',proposed);
  end if;
  candidate:=candidate+1;
 end loop;
 raise exception using errcode='22023',message='Deze factuurnummerreeks is vol.';
end;
$$;

create or replace function public.portal_register_owner_invoice(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare request_id uuid; issue_date date:=public.portal_document_day(); items jsonb:=p_payload->'items';
 invoice_no text:=trim(coalesce(p_payload->>'number','')); p_routes text[];
 series record; assigned_index bigint; registered jsonb;
begin
 perform public.portal_require_planning_owner();
 if invoice_no<>'' then
  if exists(select from public.portal_issued_invoices where upper(number)=upper(invoice_no)) then
   raise exception using errcode='23505',message='Dit nummer is al uitgegeven op een Werkportaalfactuur.';
  end if;
  return public.portal_register_invoice(p_payload,auth.uid()::text);
 end if;
 if jsonb_typeof(items) is distinct from 'array' or coalesce(p_payload->>'requestId','') !~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then
  raise exception using errcode='22023',message='Open eerst een nieuw factuurconcept.';
 end if;
 if jsonb_array_length(items) not between 1 and 100 or
  exists(select from jsonb_array_elements(items) i where i->>'kind' is distinct from 'line') or
  p_payload->'sent'='true'::jsonb or p_payload->'booked'='true'::jsonb then
  raise exception using errcode='22023',message='Controleer de geselecteerde orderregels voor het Werkportaalnummer.';
 end if;
 request_id:=(p_payload->>'requestId')::uuid;
 perform pg_advisory_xact_lock(hashtextextended('st-numbered-invoice:'||request_id::text,0));
 select invoice_number into invoice_no from public.portal_invoice_registrations where number_request_id=request_id;
 if found then
  return public.portal_register_invoice(p_payload||jsonb_build_object('number',invoice_no),auth.uid()::text);
 end if;
 select array_agg(distinct l.route) into p_routes from jsonb_array_elements(items) i
 join public.portal_app_order_lines l on l.id=i->>'id' and not l.deleted;
 select * into series from public.portal_invoice_number_series(p_routes,issue_date);
 loop
  insert into public.portal_app_counters(name,last_value) values(series.counter_key,1)
  on conflict(name) do update set last_value=public.portal_app_counters.last_value+1 returning last_value into assigned_index;
  if assigned_index>series.max_value then
   raise exception using errcode='22023',message='Deze factuurnummerreeks is vol.';
  end if;
  invoice_no:=series.prefix||lpad(assigned_index::text,series.width,'0');
  exit when not exists(select from public.portal_invoice_registrations where invoice_key=upper(invoice_no))
   and not exists(select from public.portal_issued_invoices where number=invoice_no);
 end loop;
 registered:=public.portal_register_invoice(p_payload||jsonb_build_object('number',invoice_no),auth.uid()::text);
 update public.portal_invoice_registrations set number_request_id=request_id where invoice_key=upper(invoice_no);
 return registered;
end;
$$;

revoke all on function public.portal_invoice_number_series(text[],date),
 public.portal_preview_work_invoice_number(text[]),public.portal_register_owner_invoice(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.portal_preview_work_invoice_number(text[]),public.portal_register_owner_invoice(jsonb) to authenticated;
