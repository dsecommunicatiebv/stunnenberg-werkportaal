-- Owner-gateway storage. No client table/RPC grants; all operations use the existing checked workspace endpoint.
create table public.portal_app_counters(name text primary key,last_value bigint not null);
insert into public.portal_app_counters values('order',600000);
create table public.portal_app_order_headers(
 id text primary key,source_key text not null unique,order_number bigint not null unique check(order_number between 600001 and 699999),
 customer_number bigint not null check(customer_number>0),data jsonb not null check(jsonb_typeof(data)='object'),
 revision integer not null default 1,deleted boolean not null default false,updated_at timestamptz not null default now(),updated_by text not null);
create table public.portal_app_order_lines(
 id text primary key,header_id text not null references public.portal_app_order_headers(id),source_request_id text not null references public.portal_request_lines(id),
 customer_number bigint not null check(customer_number>0),route text not null,data jsonb not null check(jsonb_typeof(data)='object'),
 revision integer not null default 1,deleted boolean not null default false,updated_at timestamptz not null default now(),updated_by text not null);
create index portal_app_order_lines_header on public.portal_app_order_lines(header_id);
create table public.portal_app_plan_items(
 id text primary key,order_line_id text references public.portal_app_order_lines(id),request_line_id text references public.portal_request_lines(id),
 customer_number bigint not null check(customer_number>0),data jsonb not null check(jsonb_typeof(data)='object'),
 revision integer not null default 1,deleted boolean not null default false,updated_at timestamptz not null default now(),updated_by text not null,
 check((order_line_id is null)<>(request_line_id is null)));
create index portal_app_plan_order on public.portal_app_plan_items(order_line_id);
create index portal_app_plan_request on public.portal_app_plan_items(request_line_id);
create table public.portal_app_plan_settings(
 id text primary key,header_id text not null references public.portal_app_order_headers(id),customer_number bigint not null check(customer_number>0),
 data jsonb not null check(jsonb_typeof(data)='object'),revision integer not null default 1,deleted boolean not null default false,updated_at timestamptz not null default now(),updated_by text not null);
alter table public.portal_app_counters enable row level security;
alter table public.portal_app_order_headers enable row level security;
alter table public.portal_app_order_lines enable row level security;
alter table public.portal_app_plan_items enable row level security;
alter table public.portal_app_plan_settings enable row level security;
revoke all on public.portal_app_counters,public.portal_app_order_headers,public.portal_app_order_lines,public.portal_app_plan_items,public.portal_app_plan_settings from public,anon,authenticated;
grant select,insert,update on public.portal_app_counters,public.portal_app_order_headers,public.portal_app_order_lines,public.portal_app_plan_items,public.portal_app_plan_settings to service_role;

create function public.portal_create_app_order(p_source_key text,p_expected jsonb,p_values jsonb,p_actor text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 h public.portal_app_order_headers%rowtype; g public.portal_request_groups%rowtype; r public.portal_request_lines%rowtype;
 source_data jsonb; source_id text; source_group boolean; ids text[]; current_rows jsonb:='[]'; results jsonb:='[]';
 n bigint; floor_value bigint; i integer:=0; total numeric:=0; amount numeric; model jsonb; calculated jsonb;
 hdr jsonb; line jsonb; approval jsonb:=null; now_text text:=to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
 if p_actor is null or length(p_actor)<1 or length(p_actor)>200 or p_source_key is null or length(p_source_key)>200 then raise exception using errcode='22023',message='Ongeldige bron of medewerker.'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('st-order:'||p_source_key,0));
 select * into h from public.portal_app_order_headers where source_key=p_source_key;
 if found then
  select jsonb_build_array(jsonb_build_object('kind','orderHeaders','id',h.id,'data',h.data,'revision',h.revision,'deleted',h.deleted)) ||
  coalesce((select jsonb_agg(jsonb_build_object('kind','orders','id',o.id,'data',o.data,'revision',o.revision,'deleted',o.deleted)) from public.portal_app_order_lines o where o.header_id=h.id),'[]'::jsonb) ||
  coalesce((select jsonb_agg(jsonb_build_object('kind','requests','id',q.id,'data',q.data,'revision',q.revision,'deleted',q.deleted)) from public.portal_request_lines q where q.id in(select o.source_request_id from public.portal_app_order_lines o where o.header_id=h.id)),'[]'::jsonb)
  into results;
  if p_source_key like 'dossier:%' then
   results:=results||coalesce((select jsonb_agg(jsonb_build_object('kind','dossiers','id',q.id,'data',q.data,'revision',q.revision,'deleted',q.deleted)) from public.portal_request_groups q where q.id=substr(p_source_key,9)),'[]'::jsonb);
  end if;
  results:=results||coalesce((select jsonb_agg(jsonb_build_object('kind','plan','id',p.id,'data',p.data,'revision',p.revision,'deleted',p.deleted)) from public.portal_app_plan_items p where p.order_line_id in(select o.id from public.portal_app_order_lines o where o.header_id=h.id)),'[]'::jsonb);
  return jsonb_build_object('ok',true,'existing',true,'header',h.data,'records',results);
 end if;
 source_group:=p_source_key like 'dossier:%';
 if source_group then
  source_id:=substr(p_source_key,9);select * into g from public.portal_request_groups where id=source_id and not deleted for update;
  if not found or g.revision<>coalesce((p_expected->>'header')::integer,-1) then raise exception using errcode='40001',message='De aanvraag is gewijzigd. Haal de centrale gegevens opnieuw op.'; end if;
  source_data:=g.data;select array_agg(id order by id) into ids from public.portal_request_lines where group_id=source_id and not deleted;
 elsif p_source_key like 'request:%' then
  source_id:=substr(p_source_key,9);select data into source_data from public.portal_request_lines where id=source_id and not deleted;ids:=array[source_id];
 else raise exception using errcode='22023',message='Onbekende orderbron.';
 end if;
 if source_data is null or coalesce(array_length(ids,1),0)=0 or coalesce((source_data->>'customerNumber')::bigint,0)<1 or coalesce(source_data->>'standalonePurpose','')<>'' then raise exception using errcode='22023',message='Koppel de complete calculatie eerst aan een klant.'; end if;
 if (select count(*) from jsonb_object_keys(coalesce(p_expected->'lines','{}'::jsonb)))<>array_length(ids,1) then raise exception using errcode='40001',message='De calculatieregels zijn gewijzigd.'; end if;
 for r in select * from public.portal_request_lines where id=any(ids) order by coalesce((data->>'lineNumber')::integer,2147483647),id for update loop
  if r.revision<>coalesce((p_expected->'lines'->>r.id)::integer,-1) or r.customer_number<>(source_data->>'customerNumber')::bigint or r.status not in('ready','sent','approved') or coalesce(r.data->>'standalonePurpose','')<>'' then raise exception using errcode='40001',message='De calculatie is gewijzigd of nog niet volledig gecontroleerd.'; end if;
  model:=coalesce(r.data->'printCalculation',r.data->'clothCalculation',r.data->'displayCalculation',r.data->'vehicleCalculation',r.data->'calculation');
  calculated:=case when r.data?'printCalculation' then r.data->'printResult' when r.data?'clothCalculation' then r.data->'clothResult' when r.data?'displayCalculation' then r.data->'displayResult' when r.data?'vehicleCalculation' then r.data->'vehicleResult' else r.data->'calculationResult' end;
  amount:=(calculated->>'final')::numeric;
  if model->>'reviewed' is distinct from 'true' or amount is null or amount<=0 or amount::text in('NaN','Infinity','-Infinity') or coalesce(jsonb_array_length(calculated->'errors'),0)>0 then raise exception using errcode='22023',message='Sla alle complete calculaties eerst op voor controle.'; end if;
  current_rows:=current_rows||jsonb_build_array(r.data);total:=total+amount;
 end loop;
 if exists(select 1 from jsonb_array_elements(current_rows) x where x->>'status'<>'approved') then
  if p_values->>'acceptanceConfirmed' is distinct from 'yes' or trim(coalesce(p_values->>'acceptedBy',''))='' or coalesce(p_values->>'acceptanceMethod','') not in('email','phone','in_person','internal') then raise exception using errcode='22023',message='Leg het ontvangen akkoord vast en bevestig de prijs.'; end if;
  approval:=jsonb_build_object('method',p_values->>'acceptanceMethod','name',p_values->>'acceptedBy','note',coalesce(p_values->>'acceptanceNote',''),'at',now_text,'versions',(select jsonb_agg(jsonb_build_object('id',x->>'id','version',x->'version')) from jsonb_array_elements(current_rows) x));
 end if;
 if coalesce(p_values->>'due','')<>'' then perform (p_values->>'due')::date; end if;
 floor_value:=greatest(600000,least(699998,coalesce((p_values->>'numberFloor')::bigint,600000)),coalesce((select max((data->>'orderNumber')::bigint) from public.portal_request_lines where data->>'orderNumber' ~ '^6[0-9]{5}$'),600000));
 update public.portal_app_counters set last_value=greatest(last_value,floor_value)+1 where name='order' returning last_value into n;
 if n is null or n>699999 then raise exception using errcode='22023',message='De app-orderreeks is vol.'; end if;
 hdr:=source_data||jsonb_build_object('id','order:'||n,'orderNumber',n::text,'sourceKey',p_source_key,'sourceDossierId',case when source_group then source_id else '' end,'sourceRequestIds',to_jsonb(ids),'title',coalesce(source_data->>'title',source_data->>'subject'),'po',coalesce(p_values->>'po',source_data->>'po',''),'dueISO',coalesce(nullif(p_values->>'due',''),source_data->>'dueISO',''),'instruction',coalesce(p_values->>'instruction',''),'routes',(select jsonb_agg(distinct x->>'route') from jsonb_array_elements(current_rows) x),'total',round(total,2),'createdAt',now_text,'status','ordered','central',true,'acceptance',approval,'origin',case when approval is null then 'acceptedQuote' else 'manualAcceptance' end);
 insert into public.portal_app_order_headers(id,source_key,order_number,customer_number,data,updated_by) values(hdr->>'id',p_source_key,n,(source_data->>'customerNumber')::bigint,hdr,p_actor) returning * into h;
 results:=jsonb_build_array(jsonb_build_object('kind','orderHeaders','id',h.id,'data',h.data,'revision',1,'deleted',false));
 for r in select * from public.portal_request_lines where id=any(ids) order by coalesce((data->>'lineNumber')::integer,2147483647),id loop
  i:=i+1;
  calculated:=case when r.data?'printCalculation' then r.data->'printResult' when r.data?'clothCalculation' then r.data->'clothResult' when r.data?'displayCalculation' then r.data->'displayResult' when r.data?'vehicleCalculation' then r.data->'vehicleResult' else r.data->'calculationResult' end;
  line:=(r.data-'emailDraft'-'deliveryPreview'-'deliveryResponse'-'standalonePurpose')||jsonb_build_object('id',n||'-'||i,'orderNumber',n::text,'lineNumber',i,'sourceRequestId',r.id,'sourceDossierId',case when source_group then source_id else '' end,'sourceVersion',r.data->'version','sourceStatus',r.status,'sourceHistory',r.data->'history','orderTitle',hdr->>'title','po',hdr->>'po','price',(calculated->>'final')::numeric,'phase',0,'dates',jsonb_build_array('','','',''),'dueISO',coalesce(nullif(p_values->>'due',''),r.data->>'dueISO',source_data->>'dueISO',''),'delivery','Nog niet geleverd','invoice','—','last',left(now_text,10),'createdAt',now_text,'convertedAt',now_text,'status','ordered','central',true,'approvedSnapshot',r.data,'history',jsonb_build_array('Order centraal aangemaakt · '||now_text));
  insert into public.portal_app_order_lines(id,header_id,source_request_id,customer_number,route,data,updated_by) values(line->>'id',h.id,r.id,r.customer_number,r.route,line,p_actor);
  results:=results||jsonb_build_array(jsonb_build_object('kind','orders','id',line->>'id','data',line,'revision',1,'deleted',false));
  update public.portal_request_lines set status='ordered',data=data||jsonb_build_object('status','ordered','orderNumber',n::text,'orderLineId',line->>'id','convertedAt',now_text,'history',coalesce(data->'history','[]'::jsonb)||jsonb_build_array('Omgezet naar order '||n||' · '||now_text)),revision=revision+1,updated_at=now(),updated_by=p_actor where id=r.id;
  results:=results||coalesce((select jsonb_agg(jsonb_build_object('kind','requests','id',q.id,'data',q.data,'revision',q.revision,'deleted',q.deleted)) from public.portal_request_lines q where q.id=r.id),'[]'::jsonb);
  update public.portal_app_plan_items set order_line_id=line->>'id',request_line_id=null,data=data||jsonb_build_object('orderNumber',n::text,'order',line->>'id','sourceLineId',line->>'id','orderregelid',line->>'id','planningGroup',r.route||':'||n),revision=revision+1,updated_at=now(),updated_by=p_actor where request_line_id=r.id;
 end loop;
 if source_group then
  update public.portal_request_groups set data=data||jsonb_build_object('orderNumber',n::text,'convertedAt',now_text),revision=revision+1,updated_at=now(),updated_by=p_actor where id=source_id;
  results:=results||coalesce((select jsonb_agg(jsonb_build_object('kind','dossiers','id',q.id,'data',q.data,'revision',q.revision,'deleted',q.deleted)) from public.portal_request_groups q where q.id=source_id),'[]'::jsonb);
 end if;
 results:=results||coalesce((select jsonb_agg(jsonb_build_object('kind','plan','id',p.id,'data',p.data,'revision',p.revision,'deleted',p.deleted)) from public.portal_app_plan_items p where p.order_line_id in(select o.id from public.portal_app_order_lines o where o.header_id=h.id)),'[]'::jsonb);
 return jsonb_build_object('ok',true,'existing',false,'header',hdr,'records',results);
end $$;
revoke all on function public.portal_create_app_order(text,jsonb,jsonb,text) from public,anon,authenticated;
grant execute on function public.portal_create_app_order(text,jsonb,jsonb,text) to service_role;
