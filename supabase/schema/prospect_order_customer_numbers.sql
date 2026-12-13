-- Preserve existing order behavior and enforce the two Access customer numbers.
CREATE OR REPLACE FUNCTION public.portal_create_app_order(p_source_key text, p_expected jsonb, p_values jsonb, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 h public.portal_app_order_headers%rowtype; g public.portal_request_groups%rowtype; r public.portal_request_lines%rowtype;
 source_data jsonb; source_id text; source_group boolean; ids text[]; current_rows jsonb:='[]'; results jsonb:='[]';
 n bigint; floor_value bigint; i integer:=0; total numeric:=0; amount numeric; model jsonb; calculated jsonb;
 hdr jsonb; line jsonb; units integer; unit_index integer; amount_cents bigint; converted_ids text[]; first_id text;
 individual_vehicle_fields text[]:=array['kenteken','plate','vehiclePlate','chassisnummer','chassinummer','vin','meldcode','voertuignummer','vehicleNumber','berijder','driver','driverName','contractnummer','contractNumber','voertuigid','voertuigId','vehicleId'];
 source_customer_number bigint; invoice jsonb; invoice_field text; invoice_vat text;
 approval jsonb:=null; now_text text:=to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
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
 source_customer_number:=coalesce((source_data->>'customerNumber')::bigint,0);
 if source_customer_number=3059 or (source_customer_number=0 and source_data->>'isProspect'='true') then
  raise exception using errcode='22023',message='Zet de prospect eerst om naar klant en vul de factuurgegevens aan.';
 end if;
 if source_customer_number not in (0,6859) and source_data->'prospectOrigin' is not null and source_data->'prospectOrigin'<>'null'::jsonb then
  invoice:=source_data->'invoiceAddress';
  foreach invoice_field in array array['name','street','postalCode','city','country'] loop
   if nullif(btrim(invoice->>invoice_field),'') is null then
    raise exception using errcode='22023',message='Vul de factuurgegevens en btw-regeling van de klant volledig in.';
   end if;
  end loop;
  invoice_vat:=upper(btrim(coalesce(invoice->>'vatId',invoice->>'btwId',invoice->>'BTWDefaultID_C','')));
  if invoice_vat not in ('1','2','5','6','7','O0','O9','OIBI','O21','OEXP') then
   invoice_vat:=upper(btrim(coalesce(invoice->>'vatCode',invoice->>'btwCode','')));
  end if;
  if coalesce(nullif(btrim(invoice->>'invoiceEmail'),''),btrim(invoice->>'mailAddress'),'') !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or invoice_vat not in ('1','2','5','6','7','O0','O9','OIBI','O21','OEXP')
    or (invoice_vat in ('5','OIBI') and nullif(btrim(invoice->>'vatNumber'),'') is null) then
   raise exception using errcode='22023',message='Vul de factuurgegevens en btw-regeling van de klant volledig in.';
  end if;
 end if;
 if source_data is null or coalesce(array_length(ids,1),0)=0 or source_customer_number<1 or coalesce(source_data->>'standalonePurpose','')<>'' then raise exception using errcode='22023',message='Koppel de complete calculatie eerst aan een klant.'; end if;
 if (select count(*) from jsonb_object_keys(coalesce(p_expected->'lines','{}'::jsonb)))<>array_length(ids,1) then raise exception using errcode='40001',message='De calculatieregels zijn gewijzigd.'; end if;
 for r in select * from public.portal_request_lines where id=any(ids) order by coalesce((data->>'lineNumber')::integer,2147483647),id for update loop
  if r.revision<>coalesce((p_expected->'lines'->>r.id)::integer,-1) or r.customer_number<>(source_data->>'customerNumber')::bigint or r.status not in('ready','sent','approved') or coalesce(r.data->>'standalonePurpose','')<>'' then raise exception using errcode='40001',message='De calculatie is gewijzigd of nog niet volledig gecontroleerd.'; end if;
  model:=coalesce(r.data->'printCalculation',r.data->'clothCalculation',r.data->'displayCalculation',r.data->'vehicleCalculation',r.data->'calculation');
  calculated:=case when r.data?'printCalculation' then r.data->'printResult' when r.data?'clothCalculation' then r.data->'clothResult' when r.data?'displayCalculation' then r.data->'displayResult' when r.data?'vehicleCalculation' then r.data->'vehicleResult' else r.data->'calculationResult' end;
  amount:=(calculated->>'final')::numeric;
  if model->>'reviewed' is distinct from 'true' or amount is null or amount<=0 or amount::text in('NaN','Infinity','-Infinity') or coalesce(jsonb_array_length(calculated->'errors'),0)>0 then raise exception using errcode='22023',message='Sla alle complete calculaties eerst op voor controle.'; end if;
  if p_values->'splitVehicles'='true'::jsonb and r.data->>'type'='voertuigbelettering' and r.data?'vehicleCalculation'
    and coalesce(r.data->'vehicleCalculation'->>'compactCut','false')<>'true'
    and (case when coalesce(r.data->>'qty','') ~ '^[0-9]+(\.0+)?$' then (r.data->>'qty')::numeric end)>1000 then
   raise exception using errcode='22023',message='Er kunnen maximaal 1000 voertuigen per calculatieregel worden omgezet.';
  end if;
  current_rows:=current_rows||jsonb_build_array(r.data);total:=total+round(amount,2);
 end loop;
 if exists(select 1 from jsonb_array_elements(current_rows) x where x->>'status'<>'approved') then
  if p_values->>'acceptanceConfirmed' is distinct from 'yes' or trim(coalesce(p_values->>'acceptedBy',''))='' or coalesce(p_values->>'acceptanceMethod','') not in('email','phone','in_person','internal') then raise exception using errcode='22023',message='Leg het ontvangen akkoord vast en bevestig de prijs.'; end if;
  approval:=jsonb_build_object('method',p_values->>'acceptanceMethod','name',p_values->>'acceptedBy','note',coalesce(p_values->>'acceptanceNote',''),'at',now_text,'versions',(select jsonb_agg(jsonb_build_object('id',x->>'id','version',x->'version')) from jsonb_array_elements(current_rows) x));
 end if;
 if coalesce(p_values->>'due','')<>'' then perform (p_values->>'due')::date; end if;

 -- PO requirement uses the latest saved customer preference. Only the authenticated owner gateway invokes this service-role RPC.
 source_data:=source_data||jsonb_build_object('poRequired',coalesce(
   (select c.data->'values'->'poRequired' from public.portal_customer_mutations c where c.id=(source_data->>'customerNumber')||':company:default' and not c.deleted and jsonb_typeof(c.data->'values'->'poRequired')='boolean'),
   source_data->'poRequired','false'::jsonb));
 if source_data->>'poRequired'='true' and btrim(coalesce(p_values->>'po',source_data->>'po','')) in('','0','—','-') then
  if p_values->>'forceOrder' is distinct from 'yes' or btrim(coalesce(p_values->>'forceReason',''))='' then
   raise exception using errcode='22023',message='PO vereist: alleen Arnoud kan de order met een reden forceren.';
  end if;
  source_data:=source_data||jsonb_build_object('poWorkflow',jsonb_build_object('orderOverride',jsonb_build_object('at',now_text,'by','Arnoud','actor',p_actor,'reason',btrim(p_values->>'forceReason'))));
 end if;

 floor_value:=greatest(600000,least(699998,coalesce((p_values->>'numberFloor')::bigint,600000)),coalesce((select max((data->>'orderNumber')::bigint) from public.portal_request_lines where data->>'orderNumber' ~ '^6[0-9]{5}$'),600000));
 update public.portal_app_counters set last_value=greatest(last_value,floor_value)+1 where name='order' returning last_value into n;
 if n is null or n>699999 then raise exception using errcode='22023',message='De app-orderreeks is vol.'; end if;
 hdr:=source_data||jsonb_build_object('id','order:'||n,'orderNumber',n::text,'sourceKey',p_source_key,'sourceDossierId',case when source_group then source_id else '' end,'sourceRequestIds',to_jsonb(ids),'title',coalesce(source_data->>'title',source_data->>'subject'),'po',coalesce(p_values->>'po',source_data->>'po',''),'dueISO',coalesce(nullif(p_values->>'due',''),source_data->>'dueISO',''),'instruction',coalesce(p_values->>'instruction',''),'routes',(select jsonb_agg(distinct x->>'route') from jsonb_array_elements(current_rows) x),'total',round(total,2),'createdAt',now_text,'status','ordered','central',true,'acceptance',approval,'origin',case when approval is null then 'acceptedQuote' else 'manualAcceptance' end);
 insert into public.portal_app_order_headers(id,source_key,order_number,customer_number,data,updated_by) values(hdr->>'id',p_source_key,n,(source_data->>'customerNumber')::bigint,hdr,p_actor) returning * into h;
 results:=jsonb_build_array(jsonb_build_object('kind','orderHeaders','id',h.id,'data',h.data,'revision',1,'deleted',false));
 for r in select * from public.portal_request_lines where id=any(ids) order by coalesce((data->>'lineNumber')::integer,2147483647),id loop
  calculated:=case when r.data?'printCalculation' then r.data->'printResult' when r.data?'clothCalculation' then r.data->'clothResult' when r.data?'displayCalculation' then r.data->'displayResult' when r.data?'vehicleCalculation' then r.data->'vehicleResult' else r.data->'calculationResult' end;
  units:=1;converted_ids:=array[]::text[];
  if p_values->'splitVehicles'='true'::jsonb and r.data->>'type'='voertuigbelettering' and r.data?'vehicleCalculation'
    and coalesce(r.data->'vehicleCalculation'->>'compactCut','false')<>'true'
    and (case when coalesce(r.data->>'qty','') ~ '^[0-9]+(\.0+)?$' then (r.data->>'qty')::numeric end) between 2 and 1000 then
   units:=(r.data->>'qty')::numeric::integer;
  end if;
  amount_cents:=round((calculated->>'final')::numeric*100)::bigint;
  for unit_index in 1..units loop
   i:=i+1;
  line:=(r.data-'emailDraft'-'deliveryPreview'-'deliveryResponse'-'standalonePurpose')||jsonb_build_object('id',n||'-'||i,'orderNumber',n::text,'lineNumber',i,'sourceRequestId',r.id,'sourceDossierId',case when source_group then source_id else '' end,'sourceVersion',r.data->'version','sourceStatus',r.status,'sourceHistory',r.data->'history','orderTitle',hdr->>'title','po',hdr->>'po','price',(amount_cents/units+case when unit_index<=amount_cents%units then 1 else 0 end)::numeric/100,'phase',0,'dates',jsonb_build_array('','','',''),'dueISO',coalesce(nullif(p_values->>'due',''),r.data->>'dueISO',source_data->>'dueISO',''),'delivery','Nog niet geleverd','invoice','—','last',left(now_text,10),'createdAt',now_text,'convertedAt',now_text,'status','ordered','central',true,'approvedSnapshot',r.data,'history',jsonb_build_array('Order centraal aangemaakt · '||now_text));
   if units>1 then
    line:=line||jsonb_build_object('qty',1,'vehicleSplitCount',units,'vehicleSplitIndex',unit_index,
     'subject',coalesce(r.data->>'subject','Voertuigbelettering')||' · Auto '||unit_index||' van '||units);
    if unit_index>1 then
     line:=line-individual_vehicle_fields;
     if jsonb_typeof(line->'vehicleData')='object' then
      line:=jsonb_set(line,'{vehicleData}',(line->'vehicleData')-individual_vehicle_fields);
     end if;
     if jsonb_typeof(line->'vehicleSpecs')='object' then
      line:=jsonb_set(line,'{vehicleSpecs}',(line->'vehicleSpecs')-individual_vehicle_fields);
     end if;
     if jsonb_typeof(line#>'{customerInput,vehicleSpecs}')='object' then
      line:=jsonb_set(line,'{customerInput,vehicleSpecs}',(line#>'{customerInput,vehicleSpecs}')-individual_vehicle_fields);
     end if;
    end if;
   end if;
  insert into public.portal_app_order_lines(id,header_id,source_request_id,customer_number,route,data,updated_by) values(line->>'id',h.id,r.id,r.customer_number,r.route,line,p_actor);
  results:=results||jsonb_build_array(jsonb_build_object('kind','orders','id',line->>'id','data',line,'revision',1,'deleted',false));
   converted_ids:=array_append(converted_ids,line->>'id');
  end loop;
  first_id:=converted_ids[1];
  update public.portal_request_lines set status='ordered',data=data||jsonb_build_object('status','ordered','orderNumber',n::text,'orderLineId',first_id,'orderLineIds',to_jsonb(converted_ids),'convertedAt',now_text,'history',coalesce(data->'history','[]'::jsonb)||jsonb_build_array('Omgezet naar order '||n||' · '||now_text)),revision=revision+1,updated_at=now(),updated_by=p_actor where id=r.id;
  results:=results||coalesce((select jsonb_agg(jsonb_build_object('kind','requests','id',q.id,'data',q.data,'revision',q.revision,'deleted',q.deleted)) from public.portal_request_lines q where q.id=r.id),'[]'::jsonb);
  update public.portal_app_plan_items set order_line_id=first_id,request_line_id=null,data=data||jsonb_build_object('orderNumber',n::text,'order',first_id,'sourceLineId',first_id,'orderregelid',first_id,'planningGroup',r.route||':'||n),revision=revision+1,updated_at=now(),updated_by=p_actor where request_line_id=r.id;
 end loop;
 if source_group then
  update public.portal_request_groups set data=data||jsonb_build_object('orderNumber',n::text,'convertedAt',now_text),revision=revision+1,updated_at=now(),updated_by=p_actor where id=source_id;
  results:=results||coalesce((select jsonb_agg(jsonb_build_object('kind','dossiers','id',q.id,'data',q.data,'revision',q.revision,'deleted',q.deleted)) from public.portal_request_groups q where q.id=source_id),'[]'::jsonb);
 end if;
 results:=results||coalesce((select jsonb_agg(jsonb_build_object('kind','plan','id',p.id,'data',p.data,'revision',p.revision,'deleted',p.deleted)) from public.portal_app_plan_items p where p.order_line_id in(select o.id from public.portal_app_order_lines o where o.header_id=h.id)),'[]'::jsonb);
 return jsonb_build_object('ok',true,'existing',false,'header',hdr,'records',results);
end $function$;

CREATE OR REPLACE FUNCTION public.portal_register_prospect(p_source text, p_values jsonb, p_actor text)
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare n bigint; v jsonb; contact jsonb; billing jsonb; k text; expected_rate numeric; standalone boolean; role_number text; begin
 if nullif(trim(p_actor),'') is null or p_source is null or length(p_source)>150 then raise exception 'invalid_actor'; end if;
 perform pg_advisory_xact_lock(hashtextextended('prospect:'||p_source,0));
 select customer_number into n from public.portal_customer_mutations where kind='company' and not deleted and data->>'sourceProspect'=p_source limit 1;
 if n is not null then return n; end if;
 standalone:=p_source ~ '^direct-customer:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
 if not standalone and not exists(select 1 from public.portal_request_groups where id=p_source and customer_number in (0,3059) and not deleted) and not exists(select 1 from public.portal_request_lines where id=p_source and customer_number in (0,3059) and not deleted) then raise exception 'prospect_missing'; end if;
 if standalone then
  if nullif(trim(p_values->>'name'),'') is null then raise exception 'missing_customer_fields'; end if;
  foreach k in array array['name','email','phone','street','postalCode','city','country'] loop
   if length(p_values->>k)>500 then raise exception 'invalid_customer_fields'; end if;
  end loop;
  if coalesce(p_values->>'email','')<>'' and (p_values->>'email')!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'invalid_email'; end if;
 else
  foreach k in array array['name','contactName','contactEmail','street','postalCode','city','country','invoiceEmail'] loop
   if nullif(trim(p_values->>k),'') is null or length(p_values->>k)>500 then raise exception 'missing_customer_fields'; end if;
  end loop;
  if (p_values->>'contactEmail')!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or (p_values->>'invoiceEmail')!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'invalid_email'; end if;
  expected_rate:=case p_values->>'vatId' when '1' then 0 when '2' then 9 when '5' then 0 when '6' then 21 when '7' then 0 else null end;
  if expected_rate is null or (p_values->>'vatPercentage')::numeric<>expected_rate then raise exception 'invalid_vat'; end if;
  if p_values->>'vatId'='5' and nullif(trim(p_values->>'vatNumber'),'') is null then raise exception 'missing_vat_number'; end if;
 end if;
 perform pg_advisory_xact_lock(hashtextextended('customer-name:'||lower(trim(p_values->>'name')),0));
 if exists(select 1 from public.portal_customer_mutations where kind='company' and not deleted and lower(trim(data->'values'->>'name'))=lower(trim(p_values->>'name'))) then raise exception 'duplicate_customer'; end if;
 update public.portal_app_counters set last_value=last_value+1 where name='customer' returning last_value into n;
 while n in (3059,6859) or exists(select 1 from public.portal_customers where access_customer_number=n) or exists(select 1 from public.portal_customer_mutations where customer_number=n) loop
  update public.portal_app_counters set last_value=last_value+1 where name='customer' returning last_value into n;
 end loop;
 if standalone then
  v=jsonb_build_object('name',trim(p_values->>'name'),'street',coalesce(p_values->>'street',''),'postalCode',coalesce(p_values->>'postalCode',''),'city',coalesce(p_values->>'city',''),'country',coalesce(p_values->>'country',''),'phone',coalesce(p_values->>'phone',''),'email',coalesce(p_values->>'email',''),'poRequired',false);
  foreach k in array array['Debtor','Creditor'] loop
   if p_values ? ('relation'||k||'Enabled') or p_values ? ('relation'||k||'Number') then
    if jsonb_typeof(p_values->('relation'||k||'Enabled')) is distinct from 'boolean'
       or jsonb_typeof(p_values->('relation'||k||'Number')) is distinct from 'string' then
     raise exception 'invalid_relation_role';
    end if;
    role_number:=trim(p_values->>('relation'||k||'Number'));
    if (p_values->>('relation'||k||'Enabled'))::boolean or role_number<>'' then
     if role_number!~'^[0-9]{1,30}$' or role_number!~'[1-9]' then raise exception 'invalid_relation_number'; end if;
    end if;
    v:=v||jsonb_build_object('relation'||k||'Enabled',p_values->('relation'||k||'Enabled'),'relation'||k||'Number',role_number);
   end if;
  end loop;
  insert into public.portal_customer_mutations(id,customer_number,kind,data,updated_by) values
  (n||':company:default',n,'company',jsonb_build_object('customerNumber',n,'kind','company','id','','created',true,'sourceProspect',p_source,'values',v),p_actor);
  return n;
 end if;
 v=jsonb_build_object('name',trim(p_values->>'name'),'street',p_values->>'street','postalCode',p_values->>'postalCode','city',p_values->>'city','country',p_values->>'country','phone',coalesce(p_values->>'contactPhone',''),'email',p_values->>'contactEmail','poRequired',false);
 contact=jsonb_build_object('name',p_values->>'contactName','email',p_values->>'contactEmail','phone',coalesce(p_values->>'contactPhone',''),'default',true,'invoiceContact',true);
 billing=v||jsonb_build_object('name',trim(p_values->>'name'),'contact',p_values->>'contactName','invoiceEmail',p_values->>'invoiceEmail','mailAddress',p_values->>'invoiceEmail','vatId',(p_values->>'vatId')::integer,'vatPercentage',expected_rate,'vatNumber',coalesce(p_values->>'vatNumber',''),'default',true,'blocked',false,'paymentDays',14);
 insert into public.portal_customer_mutations(id,customer_number,kind,data,updated_by) values
 (n||':company:default',n,'company',jsonb_build_object('customerNumber',n,'kind','company','id','','created',true,'sourceProspect',p_source,'values',v),p_actor),
 (n||':contacts:primary',n,'contacts',jsonb_build_object('customerNumber',n,'kind','contacts','id','primary','created',true,'values',contact),p_actor),
 (n||':billing:primary',n,'billing',jsonb_build_object('customerNumber',n,'kind','billing','id','primary','created',true,'values',billing),p_actor);
 return n;
end $function$;
