begin;
insert into public.portal_request_groups(id,customer_number,title,data,updated_by) values('__test_order_group',100,'Integration fixture','{"id":"__test_order_group","customerNumber":100,"title":"Integration fixture","client":"Test","contactName":"Test"}','integration-test');
insert into public.portal_request_lines(id,group_id,customer_number,title,route,status,data,updated_by) values('__test_order_line','__test_order_group',100,'Test','Belettering','ready','{"id":"__test_order_line","dossierId":"__test_order_group","customerNumber":100,"subject":"Test","client":"Test","route":"Belettering","status":"ready","version":1,"calculation":{"reviewed":true},"calculationResult":{"final":123.45},"history":[]}','integration-test');
insert into public.portal_app_plan_items(id,request_line_id,customer_number,data,updated_by) values('9999999999000','__test_order_line',100,'{"id":9999999999000,"sourceLineId":"__test_order_line","date":"2026-12-01","hours":1,"worked":0.25,"people":["Luc"],"logs":[{"hours":0.25}],"central":true}','integration-test');
set local role service_role;
do $test$
declare a jsonb;b jsonb;counter bigint;
begin
 select last_value into counter from public.portal_app_counters where name='order';
 begin
  perform public.portal_create_app_order('dossier:__test_order_group','{"header":999,"lines":{"__test_order_line":1}}','{"numberFloor":600000}','integration-test');
  raise exception 'Stale source accepted';
 exception when serialization_failure then null;end;
 begin
  perform public.portal_create_app_order('dossier:__test_order_group','{"header":1,"lines":{"__test_order_line":1}}','{"numberFloor":600000}','integration-test');
  raise exception 'Missing acceptance accepted';
 exception when invalid_parameter_value then null;end;
 if (select last_value from public.portal_app_counters where name='order')<>counter then raise exception 'Failed conversion consumed number';end if;
 a:=public.portal_create_app_order('dossier:__test_order_group','{"header":1,"lines":{"__test_order_line":1}}','{"numberFloor":600000,"acceptanceConfirmed":"yes","acceptanceMethod":"phone","acceptedBy":"Test","due":"2026-12-01"}','integration-test');
 if (a->'header'->>'total')::numeric<>123.45 or a->'header'->>'central'<>'true' or a->'header'->'acceptance'->>'method'<>'phone' then raise exception 'Invalid order snapshot';end if;
 b:=public.portal_create_app_order('dossier:__test_order_group','{"header":1,"lines":{"__test_order_line":1}}','{"numberFloor":600000}','integration-test');
 if not exists(select 1 from public.portal_app_plan_items where id='9999999999000' and request_line_id is null and order_line_id=a->'header'->>'orderNumber'||'-1' and data->>'worked'='0.25' and jsonb_array_length(data->'logs')=1) then raise exception 'Planning or actuals lost during conversion';end if;
 if not exists(select 1 from jsonb_array_elements(b->'records') x where x->>'kind'='plan') then raise exception 'Retry omitted existing plan';end if;
 if b->>'existing'<>'true' or b->'header'->>'orderNumber'<>a->'header'->>'orderNumber' then raise exception 'Retry duplicated order'; end if;
 if (select count(*) from public.portal_app_order_lines where source_request_id='__test_order_line')<>1 then raise exception 'Invalid line count';end if;
 if (select status from public.portal_request_lines where id='__test_order_line')<>'ordered' then raise exception 'Source not transitioned'; end if;
 if has_table_privilege('anon','public.portal_app_order_headers','SELECT') or has_function_privilege('authenticated','public.portal_create_app_order(text,jsonb,jsonb,text)','EXECUTE') then raise exception 'Client access exposed';end if;
end $test$;
rollback;
select 'PASS: atomic snapshot, manual acceptance, price, source transition, retry idempotency and client permissions; all fixtures rolled back' as verification;
