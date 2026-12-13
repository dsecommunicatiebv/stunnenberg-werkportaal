create table public.portal_issued_invoices (
 number text primary key,
 request_id uuid not null unique,
 customer_number bigint not null check(customer_number>0),
 invoice_date date not null,
 document jsonb not null check(jsonb_typeof(document)='object'),
 created_at timestamptz not null default now(),created_by uuid not null
);
create table public.portal_issued_invoice_lines (
 access_source_line_id text primary key references public.portal_access_plan_sources(id),
 invoice_number text not null references public.portal_issued_invoices(number),
 plan_id text not null references public.portal_app_plan_items(id)
);
alter table public.portal_issued_invoices enable row level security;
alter table public.portal_issued_invoice_lines enable row level security;
revoke all on public.portal_issued_invoices,public.portal_issued_invoice_lines from public,anon,authenticated,service_role;

create function public.portal_access_invoice_candidates(p_ids text[])
returns jsonb language plpgsql security definer set search_path=''
as $$
begin
 perform public.portal_require_planning_owner();
 if coalesce(cardinality(p_ids),0) not between 1 and 50 then
  raise exception using errcode='22023',message='Selecteer één tot en met vijftig orderregels.';
 end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'revision',p.revision,'data',p.data,
   'sourceKey',p.access_source_line_id,'invoiceNumber',i.invoice_number)),'[]'::jsonb)
  from public.portal_app_plan_items p left join public.portal_issued_invoice_lines i using(access_source_line_id)
  where p.id=any(p_ids) and p.access_source_line_id is not null and not p.deleted);
end;
$$;

create function public.portal_read_issued_work_invoice(p_number text default null,p_request uuid default null)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare found_document jsonb;
begin
 perform public.portal_require_planning_owner();
 if p_number is not null or p_request is not null then
  select document into found_document from public.portal_issued_invoices i
  where case when p_request is not null then i.request_id=p_request else i.number=p_number end;
  return found_document;
 end if;
 return (select coalesce(jsonb_agg(to_jsonb(i)),'[]'::jsonb) from (
  select number,invoice_date as date,document->'address'->>'name' as customer,document->>'total' as total
  from public.portal_issued_invoices order by created_at desc,number desc limit 100
 ) i);
end;
$$;

create function public.portal_issue_access_invoice(p_request uuid,p_customer bigint,p_items jsonb,p_document jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 item jsonb; plan public.portal_app_plan_items%rowtype; existing jsonb;
 issue_date date:=(clock_timestamp() at time zone 'Europe/Amsterdam')::date;
 series text:='invoice-wp:'||extract(year from issue_date)::integer;
 sequence_number bigint; assigned text; issued jsonb; edit_revision integer;
begin
 perform public.portal_require_planning_owner();
 if p_request is null or p_customer is null or p_customer<=0 or
    jsonb_typeof(p_items) is distinct from 'array' or jsonb_typeof(p_document) is distinct from 'object' then
  raise exception using errcode='22023',message='Controleer de factuurgegevens.';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('wp-invoice:'||p_request::text,0));
 select document into existing from public.portal_issued_invoices where request_id=p_request;
 if existing is not null then return existing; end if;
 if jsonb_array_length(p_items) not between 1 and 50 or
    jsonb_array_length(p_items)<>(select count(distinct value->>'sourceKey') from jsonb_array_elements(p_items)) or
    jsonb_array_length(p_items) is distinct from jsonb_array_length(p_document->'lines') or
    coalesce(p_document->>'total','') !~ '^[1-9][0-9]{0,12}$' then
  raise exception using errcode='22023',message='Controleer de factureerbare orderregels en het totaal.';
 end if;
 for item in select value from jsonb_array_elements(p_items) order by value->>'sourceKey' loop
  perform pg_advisory_xact_lock(hashtextextended('wp-invoice-line:'||(item->>'sourceKey'),0));
  select * into plan from public.portal_app_plan_items where id=item->>'id' and not deleted for update;
  if not found or plan.revision is distinct from (item->>'revision')::integer or
     plan.access_source_line_id is distinct from item->>'sourceKey' or
     plan.customer_number<>p_customer or plan.data->>'done' is distinct from 'true' then
   raise exception using errcode='40001',message='De gereedmelding of orderregel is gewijzigd. Open een nieuw factuurconcept.';
  end if;
  if exists(
   select from public.portal_app_plan_items sibling
   where sibling.access_source_line_id=plan.access_source_line_id and not sibling.deleted
    and coalesce(sibling.data->>'status','') not in ('cancelled','canceled','vervallen','geannuleerd')
    and sibling.data->>'done' is distinct from 'true'
    and (sibling.data->>'dept'='Montage' and coalesce(sibling.data->>'workCode','')<>'delivery'
      or not exists(select from public.portal_app_plan_items montage
       where montage.access_source_line_id=plan.access_source_line_id and not montage.deleted
        and montage.data->>'dept'='Montage' and coalesce(montage.data->>'workCode','')<>'delivery'
        and coalesce(montage.data->>'status','') not in ('cancelled','canceled','vervallen','geannuleerd')))
  ) then
   raise exception using errcode='40001',message='Er staat nog werk open op deze orderregel.';
  end if;
  select revision into edit_revision from public.portal_access_order_edits where archive_key=plan.data->>'accessArchiveKey';
  if coalesce(edit_revision,0) is distinct from (item->>'editRevision')::integer then
   raise exception using errcode='40001',message='De PO of klantreferentie is gewijzigd. Open een nieuw factuurconcept.';
  end if;
  if exists(select from public.portal_issued_invoice_lines where access_source_line_id=plan.access_source_line_id) then
   raise exception using errcode='23505',message='Een geselecteerde orderregel staat al op een Werkportaalfactuur.';
  end if;
 end loop;

 insert into public.portal_app_counters(name,last_value) values(series,1)
  on conflict(name) do update set last_value=public.portal_app_counters.last_value+1 returning last_value into sequence_number;
 if sequence_number>999999 then raise exception using errcode='22023',message='Deze factuurnummerreeks is vol.';end if;
 assigned:='WP-'||extract(year from issue_date)::integer||'-'||lpad(sequence_number::text,6,'0');
 issued:=p_document||jsonb_build_object('number',assigned,'date',issue_date,'customerNumber',p_customer);
 insert into public.portal_issued_invoices(number,request_id,customer_number,invoice_date,document,created_by)
  values(assigned,p_request,p_customer,issue_date,issued,auth.uid());
 insert into public.portal_issued_invoice_lines(access_source_line_id,invoice_number,plan_id)
  select value->>'sourceKey',assigned,value->>'id' from jsonb_array_elements(p_items);
 return issued;
end;
$$;
create or replace function public.portal_read_workspace_planning(p_offset integer default 0)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare records jsonb;
begin
 perform public.portal_require_planning_owner();
 if p_offset is null or p_offset<0 or p_offset>100000 then
  raise exception using errcode='22023',message='Ongeldige pagina.';
 end if;
 select coalesce(jsonb_agg(to_jsonb(p) order by p.id),'[]'::jsonb) into records
 from (select item.id,
  case when i.invoice_number is null then item.data else item.data||jsonb_build_object('invoiceNumber',i.invoice_number) end as data,
  item.revision,item.deleted
  from public.portal_app_plan_items item left join public.portal_issued_invoice_lines i using(access_source_line_id)
  order by item.id limit 50 offset p_offset) p;
 return jsonb_build_object('records',records,'more',jsonb_array_length(records)=50);
end;
$$;

revoke all on function public.portal_access_invoice_candidates(text[]),public.portal_read_issued_work_invoice(text,uuid),
 public.portal_issue_access_invoice(uuid,bigint,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.portal_access_invoice_candidates(text[]),public.portal_read_issued_work_invoice(text,uuid),
 public.portal_issue_access_invoice(uuid,bigint,jsonb,jsonb) to authenticated;
notify pgrst,'reload schema';
