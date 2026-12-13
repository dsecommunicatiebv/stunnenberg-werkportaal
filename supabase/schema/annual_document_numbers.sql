create function public.portal_document_day()
returns date language sql volatile set search_path=''
as $$ select (clock_timestamp() at time zone 'Europe/Amsterdam')::date $$;

create function public.portal_next_document(p_kind text,p_routes text[],p_date date)
returns jsonb language plpgsql set search_path=''
as $$
declare work text; prefix text; yr integer; counter bigint;
begin
 if p_kind not in ('off','ord','fac') or p_date is null or p_date<date '2027-01-01' or p_date>=date '2100-01-01'
    or coalesce(cardinality(p_routes),0)=0
    or exists(select from unnest(p_routes) as r where r is null or r not in ('Belettering','Drukwerk')) then
  raise exception using errcode='22023',message='Controleer de werksoort en het jaar voor het documentnummer.';
 end if;
 select case when count(distinct r)=2 then 'Combi' else min(r) end into work from unnest(p_routes) as r;
 prefix:=left(work,1)||p_kind;
 yr:=extract(year from p_date)::integer;
 insert into public.portal_app_counters(name,last_value) values('document:'||prefix||':'||yr,1)
  on conflict(name) do update set last_value=public.portal_app_counters.last_value+1 returning last_value into counter;
 if counter>9999 then raise exception using errcode='22023',message='De nummerreeks voor dit jaar is vol.';end if;
 return jsonb_build_object('documentNumber',prefix||'-'||right(yr::text,2)||'-'||lpad(counter::text,4,'0'),
  'documentType',p_kind,'documentRoute',work,'documentYear',yr);
end;
$$;

create table public.portal_quote_document_numbers (
 source_key text primary key,
 number text not null unique,
 document jsonb not null
);
alter table public.portal_quote_document_numbers enable row level security;
revoke all on public.portal_quote_document_numbers from public,anon,authenticated,service_role;

create function public.portal_reserve_quote_document(p_id text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare today date:=public.portal_document_day(); source jsonb; quote_key text; routes text[]; result jsonb; old_number text;
begin
 perform public.portal_require_planning_owner();
 if p_id is null or length(p_id) not between 1 and 150 then
  raise exception using errcode='22023',message='Offerte ontbreekt.';
 end if;
 select data into source from public.portal_request_groups where id=p_id and not deleted for update;
 if found then
  quote_key:='dossier:'||p_id;
  select array_agg(distinct route) into routes from public.portal_request_lines
  where group_id=p_id and not deleted and coalesce(status,'') not in ('cancelled','canceled','vervallen','deleted','geannuleerd');
 else
  select data,array[route] into source,routes from public.portal_request_lines
   where id=p_id and group_id is null and not deleted for update;
  if not found then raise exception using errcode='22023',message='Sla de offerte eerst centraal op.'; end if;
  quote_key:='request:'||p_id;
 end if;
 select document into result from public.portal_quote_document_numbers q where q.source_key=quote_key;
 if result is not null then return result; end if;
 select n into old_number from (values (source->>'quoteNumber'),(source->>'offertenummer')) as numbers(n)
 where n ~ '^[1-9][0-9]{0,5}$' limit 1;
 if old_number is not null then return jsonb_build_object('documentNumber',old_number); end if;
 result:=public.portal_next_document('off',routes,today);
 insert into public.portal_quote_document_numbers(source_key,number,document)
 values(quote_key,result->>'documentNumber',result);
 return result;
end;
$$;

create function public.portal_number_order_document()
returns trigger language plpgsql security definer set search_path=''
as $$
declare today date:=public.portal_document_day(); fields jsonb;
begin
 if today>=date '2027-01-01' then
  fields:=public.portal_next_document('ord',array(select jsonb_array_elements_text(new.data->'routes')),today);
  new.data:=new.data||fields;
 end if;
 return new;
end;
$$;

create trigger portal_order_document_number before insert on public.portal_app_order_headers
for each row execute function public.portal_number_order_document();

create function public.portal_preserve_order_number()
returns trigger language plpgsql set search_path=''
as $$
begin
 if old.data ? 'documentNumber' then
  new.data:=new.data||jsonb_build_object('documentNumber',old.data->'documentNumber','documentType',old.data->'documentType',
   'documentRoute',old.data->'documentRoute','documentYear',old.data->'documentYear');
 end if;
 return new;
end;
$$;

create trigger portal_order_document_immutable before update on public.portal_app_order_headers
for each row execute function public.portal_preserve_order_number();

create unique index portal_order_document_number_unique on public.portal_app_order_headers ((data->>'documentNumber'))
where data ? 'documentNumber';

revoke all on function public.portal_document_day(),public.portal_next_document(text,text[],date),
 public.portal_reserve_quote_document(text),public.portal_number_order_document(),public.portal_preserve_order_number()
from public,anon,authenticated,service_role;
grant execute on function public.portal_reserve_quote_document(text) to authenticated;

create or replace function public.portal_issue_access_invoice(p_request uuid,p_customer bigint,p_items jsonb,p_document jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 item jsonb; plan public.portal_app_plan_items%rowtype; existing jsonb;
 issue_date date:=public.portal_document_day();
 series text:='invoice-wp:'||extract(year from issue_date)::integer;
 sequence_number bigint; assigned text; issued jsonb; edit_revision integer; document_number jsonb;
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

 if issue_date>=date '2027-01-01' then
  document_number:=public.portal_next_document('fac',array(
   select distinct source.route from jsonb_array_elements(p_items) as input
   join public.portal_access_plan_sources source on source.id=input.value->>'sourceKey'
  ),issue_date);
  assigned:=document_number->>'documentNumber';
 else
  insert into public.portal_app_counters(name,last_value) values(series,1)
   on conflict(name) do update set last_value=public.portal_app_counters.last_value+1 returning last_value into sequence_number;
  if sequence_number>999999 then raise exception using errcode='22023',message='Deze factuurnummerreeks is vol.';end if;
  assigned:='WP-'||extract(year from issue_date)::integer||'-'||lpad(sequence_number::text,6,'0');
 end if;
 issued:=p_document||coalesce(document_number,'{}'::jsonb)||jsonb_build_object('number',assigned,'date',issue_date,'customerNumber',p_customer);
 insert into public.portal_issued_invoices(number,request_id,customer_number,invoice_date,document,created_by)
  values(assigned,p_request,p_customer,issue_date,issued,auth.uid());
 insert into public.portal_issued_invoice_lines(access_source_line_id,invoice_number,plan_id)
  select value->>'sourceKey',assigned,value->>'id' from jsonb_array_elements(p_items);
 return issued;
end;
$$;
notify pgrst,'reload schema';
