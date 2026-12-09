begin;
insert into public.portal_customer_mutations(id,customer_number,kind,data,updated_by) values('991001:company:default',991001,'company','{"customerNumber":991001,"kind":"company","values":{"poRequired":true}}','po-test');
insert into public.portal_request_groups(id,customer_number,title,data,updated_by) values('__test_po_group',991001,'PO test','{"id":"__test_po_group","customerNumber":991001,"title":"PO test","client":"Test","poRequired":false}','po-test');
insert into public.portal_request_lines(id,group_id,customer_number,title,route,status,data,updated_by) values('__test_po_line','__test_po_group',991001,'PO test','Belettering','approved','{"id":"__test_po_line","customerNumber":991001,"subject":"PO test","route":"Belettering","status":"approved","version":1,"calculation":{"reviewed":true},"calculationResult":{"final":100},"history":[]}','po-test');
set local role service_role;
do $test$
declare v jsonb; counter bigint;
begin
 select last_value into counter from public.portal_app_counters where name='order';
 begin
 perform public.portal_create_app_order('dossier:__test_po_group','{"header":1,"lines":{"__test_po_line":1}}','{"numberFloor":600000}','trusted-arnoud-gateway');
 raise exception 'Missing PO accepted without override';
 exception when invalid_parameter_value then null;end;
 begin
 perform public.portal_create_app_order('dossier:__test_po_group','{"header":1,"lines":{"__test_po_line":1}}','{"numberFloor":600000,"forceOrder":"yes","forceReason":""}','trusted-arnoud-gateway');
 raise exception 'Empty override reason accepted';
 exception when invalid_parameter_value then null;end;
 if (select last_value from public.portal_app_counters where name='order')<>counter then raise exception 'Failed PO consumed number';end if;
 v:=public.portal_create_app_order('dossier:__test_po_group','{"header":1,"lines":{"__test_po_line":1}}','{"numberFloor":600000,"forceOrder":"yes","forceReason":"Klant levert PO later"}','trusted-arnoud-gateway');
 if v->'header'->>'poRequired'<>'true' or v->'header'->'poWorkflow'->'orderOverride'->>'by'<>'Arnoud' or v->'header'->'poWorkflow'->'orderOverride'->>'reason'<>'Klant levert PO later' then raise exception 'Override or latest PO policy not persisted';end if;
end $test$;
rollback;
