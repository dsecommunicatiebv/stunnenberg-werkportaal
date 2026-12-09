-- Transactional fixtures: every user, record and audit event below is rolled back.
begin;
create temporary table check_ids(key text primary key,id uuid not null default gen_random_uuid());
insert into check_ids(key) values('admin'),('a'),('b'),('studio'),('unknown'),('customer_a'),('customer_b'),('request_a'),('request_b'),('request_draft'),('quote_a'),('quote_b'),('quote_draft'),('order_a'),('line_a'),('plan_a'),('employee_a'),('employee_b');
grant select on check_ids to authenticated;
insert into auth.users(id,email,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
select id,'portal-test-'||id||'@example.invalid','{}','{}',now(),now() from check_ids where key in ('admin','a','b','studio','unknown');
insert into public.portal_customers(id,name) select id,'Transactional fixture '||key from check_ids where key in ('customer_a','customer_b');
insert into public.portal_members(user_id,display_name,role,customer_id) values
((select id from check_ids where key='admin'),'Test admin','admin',null),
((select id from check_ids where key='studio'),'Test studio','studio',null),
((select id from check_ids where key='a'),'Test A','customer',(select id from check_ids where key='customer_a')),
((select id from check_ids where key='b'),'Test B','customer',(select id from check_ids where key='customer_b'));
insert into public.portal_requests(id,customer_id,title,work_route,quantity,specifications)
select i.id,(select id from check_ids where key=case when i.key='request_b' then 'customer_b' else 'customer_a' end),i.key,'drukwerk',100,'{"aantal_paginas":"60+4"}'::jsonb from check_ids i where key in ('request_a','request_b','request_draft');
insert into public.portal_calculations(request_id,material_cost,production_cost,labour_hours,hourly_rate,margin_percent)
values((select id from check_ids where key='request_a'),100,50,2,75,25);
insert into public.portal_quotes(id,request_id,customer_id,version,status,title,total_excl_vat,published_at,valid_until)
select q.id,(select id from check_ids where key=case q.key when 'quote_a' then 'request_a' when 'quote_b' then 'request_b' else 'request_draft' end),
(select id from check_ids where key=case q.key when 'quote_b' then 'customer_b' else 'customer_a' end),1,
case when q.key='quote_draft' then 'draft' else 'sent' end,q.key,400,case when q.key='quote_draft' then null else now() end,current_date+14
from check_ids q where key in ('quote_a','quote_b','quote_draft');
insert into public.portal_orders(id,customer_id,work_route,title) values((select id from check_ids where key='order_a'),(select id from check_ids where key='customer_a'),'drukwerk','Test order');
insert into public.portal_order_lines(id,order_id,customer_id,work_route,description,quantity) values((select id from check_ids where key='line_a'),(select id from check_ids where key='order_a'),(select id from check_ids where key='customer_a'),'drukwerk','Test line',100);
insert into public.portal_planning_items(id,order_line_id,department,work_code,activity,planned_hours,work_date) values((select id from check_ids where key='plan_a'),(select id from check_ids where key='line_a'),'studio','a_dtp','DTP',2,current_date);
insert into public.portal_employees(id,name,department,user_id) values((select id from check_ids where key='employee_a'),'Test A','studio',(select id from check_ids where key='studio')),((select id from check_ids where key='employee_b'),'Test B','montage',null);
insert into public.portal_planning_assignments(planning_item_id,employee_id,reserved_hours) values((select id from check_ids where key='plan_a'),(select id from check_ids where key='employee_a'),2),((select id from check_ids where key='plan_a'),(select id from check_ids where key='employee_b'),2);
select set_config('request.jwt.claims',jsonb_build_object('sub',(select id from check_ids where key='a'),'role','authenticated')::text,true);
set local role authenticated;
do $$ declare n integer; blocked boolean=false; begin
 select count(*) into n from public.portal_customers; if n<>1 then raise exception 'Customer isolation failed: %',n; end if;
 select count(*) into n from public.portal_requests; if n<>2 then raise exception 'Customer request isolation failed: %',n; end if;
 select count(*) into n from public.portal_quotes; if n<>1 then raise exception 'Draft or foreign quote exposed: %',n; end if;
 select count(*) into n from public.portal_calculations; if n<>0 then raise exception 'Internal costs exposed'; end if;
 select count(*) into n from public.portal_planning_items; if n<>0 then raise exception 'Internal planning exposed'; end if;
 if (select specifications->>'aantal_paginas' from public.portal_requests where id=(select id from check_ids where key='request_a'))<>'60+4' then raise exception 'Page specification changed'; end if;
 begin update public.portal_members set role='admin',customer_id=null where user_id=auth.uid(); exception when insufficient_privilege then blocked=true; end;
 if portal_private.has_role(array['admin']) then raise exception 'Customer escalated role'; end if;
 insert into public.portal_quote_responses(quote_id,customer_id,response) values((select id from check_ids where key='quote_a'),(select id from check_ids where key='customer_a'),'approved');
 if (select status from public.portal_quotes where id=(select id from check_ids where key='quote_a'))<>'approved' then raise exception 'Approval transition failed'; end if;
end $$;
reset role;
select set_config('request.jwt.claims',jsonb_build_object('sub',(select id from check_ids where key='b'),'role','authenticated')::text,true);
set local role authenticated;
do $$ declare blocked boolean=false; begin
 begin insert into public.portal_quote_responses(quote_id,customer_id,response) values((select id from check_ids where key='quote_a'),(select id from check_ids where key='customer_a'),'approved'); exception when raise_exception or insufficient_privilege then blocked=true; end;
 if not blocked then raise exception 'Foreign approval accepted'; end if;
end $$;
reset role;
select set_config('request.jwt.claims',jsonb_build_object('sub',(select id from check_ids where key='studio'),'role','authenticated')::text,true);
set local role authenticated;
do $$ declare n integer; blocked boolean=false; begin
 update public.portal_planning_items set instructions='Changed by studio' where id=(select id from check_ids where key='plan_a') and revision=1;
 if (select revision from public.portal_planning_items where id=(select id from check_ids where key='plan_a'))<>2 then raise exception 'Revision control failed'; end if;
 update public.portal_planning_items set instructions='Stale write' where id=(select id from check_ids where key='plan_a') and revision=1;
 get diagnostics n=row_count; if n<>0 then raise exception 'Stale revision accepted'; end if;
 begin update public.portal_planning_items set department='montage' where id=(select id from check_ids where key='plan_a'); exception when insufficient_privilege then blocked=true; end;
 if not blocked then raise exception 'Department boundary bypassed'; end if;
 insert into public.portal_time_entries(planning_item_id,employee_id,work_date,hours) values((select id from check_ids where key='plan_a'),(select id from check_ids where key='employee_a'),current_date,1.25);
 select count(*) into n from public.portal_planning_assignments where planning_item_id=(select id from check_ids where key='plan_a'); if n<>2 then raise exception 'Multiple employees failed'; end if;
end $$;
reset role;
select set_config('request.jwt.claims',jsonb_build_object('sub',(select id from check_ids where key='unknown'),'role','authenticated')::text,true);
set local role authenticated;
do $$ declare n integer; begin
 select count(*) into n from public.portal_customers; if n<>0 then raise exception 'Unassigned account has access'; end if;
 select count(*) into n from public.portal_planning_items; if n<>0 then raise exception 'Unassigned account sees planning'; end if;
end $$;
reset role;
do $$ begin
 if has_table_privilege('anon','public.portal_requests','SELECT') then raise exception 'Anonymous read privilege present'; end if;
 if (select selling_price from public.portal_calculations where request_id=(select id from check_ids where key='request_a'))<>400 then raise exception 'Server calculation incorrect'; end if;
 if not exists(select 1 from public.portal_audit_log where actor_id=(select id from check_ids where key='a') and entity_table='portal_quotes' and after_data->>'status'='approved') then raise exception 'Approval audit missing'; end if;
end $$;
select 'PASS: customer isolation, hidden draft/cost/planning, approval, foreign access, no self-escalation, department restriction, time registration, multi-assignment, revision checks and audit' as result;
rollback;
