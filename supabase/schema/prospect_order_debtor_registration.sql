insert into public.portal_app_counters(name,last_value) values('debtor',206919) on conflict (name) do nothing;

CREATE OR REPLACE FUNCTION public.portal_register_prospect(p_source text, p_values jsonb, p_actor text)
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare n bigint; v jsonb; contact jsonb; billing jsonb; k text; expected_rate numeric; standalone boolean; role_number text; debtor bigint; begin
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
  foreach k in array array['contactMobile','invoiceName','invoiceStreet','invoicePostalCode','invoiceCity','invoiceCountry'] loop
   if length(p_values->>k)>500 then raise exception 'invalid_customer_fields'; end if;
  end loop;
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
 -- The debtor counter starts above the highest number in the Access relationship and billing exports.
 update public.portal_app_counters set last_value=last_value+1 where name='debtor' returning last_value into debtor;
 while exists(
  select 1 from public.portal_customer_mutations m
   cross join lateral (values (m.data->'values'->>'relationDebtorNumber'),(m.data->'values'->>'debtorNumber')) d(val)
   where ltrim(btrim(d.val),'0')=debtor::text
 ) loop
  update public.portal_app_counters set last_value=last_value+1 where name='debtor' returning last_value into debtor;
 end loop;
 contact=jsonb_build_object('name',p_values->>'contactName','email',p_values->>'contactEmail','phone',coalesce(p_values->>'contactPhone',''),'mobile',coalesce(p_values->>'contactMobile',''),'default',true,'invoiceContact',true);
 billing=v||jsonb_build_object(
  'name',coalesce(nullif(btrim(p_values->>'invoiceName'),''),btrim(p_values->>'name')),
  'street',coalesce(nullif(btrim(p_values->>'invoiceStreet'),''),p_values->>'street'),
  'postalCode',coalesce(nullif(btrim(p_values->>'invoicePostalCode'),''),p_values->>'postalCode'),
  'city',coalesce(nullif(btrim(p_values->>'invoiceCity'),''),p_values->>'city'),
  'country',coalesce(nullif(btrim(p_values->>'invoiceCountry'),''),p_values->>'country'),
  'debtorNumber',debtor::text,'contact',p_values->>'contactName','invoiceEmail',p_values->>'invoiceEmail','mailAddress',p_values->>'invoiceEmail','vatId',(p_values->>'vatId')::integer,'vatPercentage',expected_rate,'vatNumber',coalesce(p_values->>'vatNumber',''),'default',true,'blocked',false,'paymentDays',14);
 insert into public.portal_customer_mutations(id,customer_number,kind,data,updated_by) values
 (n||':company:default',n,'company',jsonb_build_object('customerNumber',n,'kind','company','id','','created',true,'sourceProspect',p_source,'values',v||jsonb_build_object('relationDebtorEnabled',true,'relationDebtorNumber',debtor::text)),p_actor),
 (n||':contacts:primary',n,'contacts',jsonb_build_object('customerNumber',n,'kind','contacts','id','primary','created',true,'values',contact),p_actor),
 (n||':billing:primary',n,'billing',jsonb_build_object('customerNumber',n,'kind','billing','id','primary','created',true,'values',billing),p_actor);
 return n;
end $function$;
