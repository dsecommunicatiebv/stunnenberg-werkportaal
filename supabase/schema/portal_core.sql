-- Stunnenberg Werkportaal: first schema. No Access import, real users or sample orders.
create schema if not exists portal_private;
revoke all on schema portal_private from public, anon, authenticated;
grant usage on schema portal_private to authenticated, service_role;

create table public.portal_customers (
 id uuid primary key default gen_random_uuid(), name text not null check (length(trim(name)) > 0),
 access_customer_number bigint unique, contact_email text, active boolean not null default true,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), revision bigint not null default 1
);
create table public.portal_members (
 user_id uuid primary key references auth.users(id), display_name text not null,
 role text not null check (role in ('admin','office','studio','logistiek','montage','customer')),
 customer_id uuid references public.portal_customers(id), active boolean not null default true,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), revision bigint not null default 1,
 check ((role='customer' and customer_id is not null) or (role<>'customer' and customer_id is null))
);
create index portal_members_customer_idx on public.portal_members(customer_id);

-- Internal membership lookups prevent recursive RLS. No user-editable JWT metadata is trusted.
create function portal_private.has_role(roles text[]) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from public.portal_members m where m.user_id=auth.uid() and m.active and m.role=any(roles))
$$;
create function portal_private.customer_id() returns uuid language sql stable security definer set search_path='' as $$
 select m.customer_id from public.portal_members m join public.portal_customers c on c.id=m.customer_id and c.active where auth.uid() is not null and m.user_id=auth.uid() and m.active and m.role='customer'
$$;
revoke all on function portal_private.has_role(text[]) from public, anon;
revoke all on function portal_private.customer_id() from public, anon;
grant execute on function portal_private.has_role(text[]),portal_private.customer_id() to authenticated;

create table public.portal_employees (
 id uuid primary key default gen_random_uuid(), name text not null, user_id uuid unique references auth.users(id),
 department text not null check(department in ('studio','logistiek','montage')),
 capacity_percentage numeric(5,2) not null default 100 check(capacity_percentage between 0 and 100),
 monday_hours numeric(5,2) not null default 0 check(monday_hours between 0 and 24),
 tuesday_hours numeric(5,2) not null default 0 check(tuesday_hours between 0 and 24),
 wednesday_hours numeric(5,2) not null default 0 check(wednesday_hours between 0 and 24),
 thursday_hours numeric(5,2) not null default 0 check(thursday_hours between 0 and 24),
 friday_hours numeric(5,2) not null default 0 check(friday_hours between 0 and 24),
 saturday_hours numeric(5,2) not null default 0 check(saturday_hours between 0 and 24),
 active boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), revision bigint not null default 1
);
create table public.portal_capacity_adjustments (
 id uuid primary key default gen_random_uuid(), employee_id uuid not null references public.portal_employees(id), work_date date not null,
 kind text not null check(kind in ('unavailable','extra')), hours numeric(6,2) not null check(hours>0 and hours<=24),
 note text not null default '', created_at timestamptz not null default now(), updated_at timestamptz not null default now(), revision bigint not null default 1
);
create index portal_capacity_employee_day_idx on public.portal_capacity_adjustments(employee_id,work_date);
create table public.portal_requests (
 id uuid primary key default gen_random_uuid(), request_no bigint generated always as identity (start with 1000) unique,
 customer_id uuid not null references public.portal_customers(id), title text not null check(length(trim(title))>0),
 work_route text not null check(work_route in ('belettering','drukwerk')), brand text not null default 'Algemeen' check(brand in ('Algemeen','ATAG','ETNA','Pelgrim','ASKO','Hisense')),
 specifications jsonb not null default '{}' check(jsonb_typeof(specifications)='object'), quantity integer not null check(quantity>0),
 description text not null default '', desired_delivery_date date, po_number text,
 status text not null default 'new' check(status in ('new','calculating','review','quoted','approved','declined','closed')),
 created_by uuid default auth.uid() references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), revision bigint not null default 1,
 unique(id,customer_id)
);
create index portal_requests_customer_idx on public.portal_requests(customer_id,created_at desc);
create index portal_requests_status_idx on public.portal_requests(status,created_at desc);
create index portal_requests_creator_idx on public.portal_requests(created_by);
create table public.portal_calculations (
 id uuid primary key default gen_random_uuid(), request_id uuid not null unique references public.portal_requests(id),
 material_cost numeric(12,2) not null default 0 check(material_cost>=0), production_cost numeric(12,2) not null default 0 check(production_cost>=0),
 labour_hours numeric(9,2) not null default 0 check(labour_hours>=0), hourly_rate numeric(9,2) not null default 0 check(hourly_rate>=0),
 margin_percent numeric(5,2) not null default 0 check(margin_percent>=0 and margin_percent<100), internal_note text not null default '',
 selling_price numeric(14,2) generated always as (round((material_cost+production_cost+labour_hours*hourly_rate)/(1-margin_percent/100),2)) stored,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), revision bigint not null default 1
);
create table public.portal_quotes (
 id uuid primary key default gen_random_uuid(), request_id uuid not null, customer_id uuid not null,
 version integer not null check(version>0), status text not null default 'draft' check(status in ('draft','sent','approved','declined','withdrawn')),
 title text not null, description text not null default '', specifications jsonb not null default '{}' check(jsonb_typeof(specifications)='object'),
 total_excl_vat numeric(14,2) not null check(total_excl_vat>=0), vat_percent numeric(5,2) not null default 21 check(vat_percent between 0 and 100),
 published_at timestamptz, valid_until date, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), revision bigint not null default 1,
 foreign key(request_id,customer_id) references public.portal_requests(id,customer_id), unique(request_id,version), unique(id,customer_id),
 check(status='draft' or published_at is not null)
);
create index portal_quotes_customer_idx on public.portal_quotes(customer_id,published_at desc);
create index portal_quotes_response_idx on public.portal_quotes(status,valid_until);
create table public.portal_quote_responses (
 id uuid primary key default gen_random_uuid(), quote_id uuid not null, customer_id uuid not null,
 response text not null check(response in ('approved','declined','change_requested')), note text not null default '',
 responded_by uuid not null default auth.uid() references auth.users(id), responded_at timestamptz not null default now(),
 foreign key(quote_id,customer_id) references public.portal_quotes(id,customer_id), unique(quote_id)
);
create index portal_quote_responses_customer_idx on public.portal_quote_responses(customer_id);
create index portal_quote_responses_actor_idx on public.portal_quote_responses(responded_by);
create table public.portal_orders (
 id uuid primary key default gen_random_uuid(), customer_id uuid not null references public.portal_customers(id),
 work_route text not null check(work_route in ('belettering','drukwerk')), access_order_id bigint, order_number text,
 title text not null, po_number text, status text not null default 'order', quote_id uuid references public.portal_quotes(id),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), revision bigint not null default 1,
 unique(id,customer_id,work_route), unique(work_route,access_order_id)
);
create index portal_orders_customer_idx on public.portal_orders(customer_id);
create index portal_orders_quote_idx on public.portal_orders(quote_id);
create table public.portal_order_lines (
 id uuid primary key default gen_random_uuid(), order_id uuid not null, customer_id uuid not null,
 work_route text not null check(work_route in ('belettering','drukwerk')), access_orderregelid bigint, sequence_number integer not null default 1 check(sequence_number>0),
 description text not null, article_type text, quantity integer not null check(quantity>0), specifications jsonb not null default '{}' check(jsonb_typeof(specifications)='object'),
 price_excl_vat numeric(14,2) check(price_excl_vat>=0), desired_delivery_date date, delivery_date date, invoice_number text,
 status text not null default 'order', status_date date, last_changed_by text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), revision bigint not null default 1,
 foreign key(order_id,customer_id,work_route) references public.portal_orders(id,customer_id,work_route),
 unique(work_route,access_orderregelid)
);
create index portal_order_lines_order_idx on public.portal_order_lines(order_id);
create index portal_order_lines_customer_idx on public.portal_order_lines(customer_id);
create table public.portal_planning_items (
 id uuid primary key default gen_random_uuid(), order_line_id uuid not null references public.portal_order_lines(id), access_planitemid bigint unique,
 department text not null check(department in ('studio','logistiek','montage')), work_code text not null, activity text not null,
 description text not null default '', instructions text not null default '', work_date date,
 planned_hours numeric(9,2) not null check(planned_hours>0), machine text, sort_number bigint not null default 0,
 hard_deadline boolean not null default false, deadline_at timestamptz, start_at timestamptz, end_at timestamptz,
 location_kind text check(location_kind in ('werkplaats','locatie')), location_address text, vehicle_reference text,
 parked boolean not null default false, parked_since timestamptz, done boolean not null default false, completed_at timestamptz,
 proof_status text not null default 'geen proef' check(proof_status in ('geen proef','in proef','proef OK')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), revision bigint not null default 1,
 check(end_at is null or start_at is null or end_at>start_at)
);
create index portal_planning_day_idx on public.portal_planning_items(department,work_date,sort_number);
create index portal_planning_order_line_idx on public.portal_planning_items(order_line_id);
create table public.portal_planning_assignments (
 planning_item_id uuid not null references public.portal_planning_items(id), employee_id uuid not null references public.portal_employees(id),
 reserved_hours numeric(9,2) not null check(reserved_hours>0), created_at timestamptz not null default now(),
 primary key(planning_item_id,employee_id)
);
create index portal_assignments_employee_idx on public.portal_planning_assignments(employee_id);
create table public.portal_time_entries (
 id uuid primary key default gen_random_uuid(), planning_item_id uuid not null references public.portal_planning_items(id),
 employee_id uuid not null references public.portal_employees(id), work_date date not null, hours numeric(9,2) not null check(hours>0 and hours<=24),
 note text not null default '', recorded_by uuid default auth.uid() references auth.users(id), started_at timestamptz, stopped_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), revision bigint not null default 1,
 check(stopped_at is null or started_at is null or stopped_at>=started_at)
);
create index portal_time_plan_idx on public.portal_time_entries(planning_item_id);
create index portal_time_employee_date_idx on public.portal_time_entries(employee_id,work_date);
create index portal_time_actor_idx on public.portal_time_entries(recorded_by);
create table public.portal_customer_stages (
 order_line_id uuid not null references public.portal_order_lines(id), phase text not null check(phase in ('DTP/opmaak','productie','montage/afwerken','afleveren')),
 planned_date date, completed_date date, updated_at timestamptz not null default now(), revision bigint not null default 1,
 primary key(order_line_id,phase)
);
create table public.portal_followups (
 id uuid primary key default gen_random_uuid(), quote_id uuid not null references public.portal_quotes(id), due_at timestamptz not null,
 status text not null default 'pending' check(status in ('pending','paused','completed','cancelled')), note text not null default '',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), revision bigint not null default 1
);
create index portal_followups_due_idx on public.portal_followups(status,due_at);
create index portal_followups_quote_idx on public.portal_followups(quote_id);
create table public.portal_audit_log (
 id bigint generated always as identity primary key, entity_table text not null, entity_id text not null, operation text not null,
 actor_id uuid, occurred_at timestamptz not null default now(), before_data jsonb, after_data jsonb
);
create index portal_audit_entity_idx on public.portal_audit_log(entity_table,entity_id,occurred_at desc);

create function portal_private.touch_row() returns trigger language plpgsql security invoker set search_path='' as $$
begin new.updated_at=now(); new.revision=old.revision+1; return new; end $$;
revoke all on function portal_private.touch_row() from public,anon,authenticated;
create function portal_private.audit_row() returns trigger language plpgsql security definer set search_path='' as $$
declare b jsonb; a jsonb;
begin
 if tg_op<>'INSERT' then b=to_jsonb(old); end if;
 if tg_op<>'DELETE' then a=to_jsonb(new); end if;
 insert into public.portal_audit_log(entity_table,entity_id,operation,actor_id,before_data,after_data)
 values(tg_table_name,coalesce(a->>'id',b->>'id',a->>'user_id',b->>'user_id',a->>'order_line_id',b->>'order_line_id',a->>'planning_item_id',b->>'planning_item_id'),tg_op,auth.uid(),b,a);
 return null;
end $$;
revoke all on function portal_private.audit_row() from public,anon,authenticated;

-- One immutable response per published version. It is validated again within the write transaction.
create function portal_private.quote_response_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare q public.portal_quotes; own_customer uuid; rid uuid;
begin
 if auth.uid() is null then raise exception 'Aanmelden is vereist.'; end if;
 select customer_id into own_customer from public.portal_members where user_id=auth.uid() and active and role='customer';
 if own_customer is null or own_customer<>new.customer_id then raise exception 'Geen toegang tot deze klant.'; end if;
 select request_id into rid from public.portal_quotes where id=new.quote_id;
 perform 1 from public.portal_requests where id=rid for update;
 select * into q from public.portal_quotes where id=new.quote_id for update;
 if q.id is null or q.customer_id<>own_customer or q.status<>'sent' or q.published_at is null then raise exception 'Deze offerte kan niet worden beantwoord.'; end if;
 if q.valid_until is not null and q.valid_until < (now() at time zone 'Europe/Amsterdam')::date then raise exception 'Deze offerte is verlopen.'; end if;
 if exists(select 1 from public.portal_quotes where request_id=q.request_id and version>q.version) then raise exception 'Er is een nieuwere offerteversie.'; end if;
 new.responded_by=auth.uid(); new.responded_at=now();
 if new.response in ('approved','declined') then
  update public.portal_quotes set status=new.response where id=q.id;
  update public.portal_requests set status=new.response where id=q.request_id;
 else
  update public.portal_quotes set status='withdrawn' where id=q.id;
  update public.portal_requests set status='calculating' where id=q.request_id;
 end if;
 update public.portal_followups set status=case when new.response='change_requested' then 'paused' else 'cancelled' end where quote_id=q.id and status in ('pending','paused');
 return new;
end $$;
revoke all on function portal_private.quote_response_guard() from public,anon,authenticated;
create trigger quote_response_guard before insert on public.portal_quote_responses for each row execute function portal_private.quote_response_guard();
create function portal_private.frozen_quote_guard() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if old.status<>'draft' and (to_jsonb(new)-array['status','revision','updated_at']) is distinct from (to_jsonb(old)-array['status','revision','updated_at']) then raise exception 'Een aangeboden offerte is onveranderlijk. Maak een nieuwe versie.'; end if;
 if old.status<>'draft' and new.status='draft' then raise exception 'Een aangeboden offerte kan geen concept worden.'; end if;
 return new;
end $$;
revoke all on function portal_private.frozen_quote_guard() from public,anon,authenticated;
create trigger frozen_quote_guard before update on public.portal_quotes for each row execute function portal_private.frozen_quote_guard();

-- RLS + explicit grants. Unknown users receive no access and cannot assign their own role.
do $$
declare t text;
begin
 foreach t in array array['portal_customers','portal_members','portal_employees','portal_capacity_adjustments','portal_requests','portal_calculations','portal_quotes','portal_quote_responses','portal_orders','portal_order_lines','portal_planning_items','portal_planning_assignments','portal_time_entries','portal_customer_stages','portal_followups','portal_audit_log'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('grant all on public.%I to service_role',t);
  if t<>'portal_audit_log' then
   execute format('create trigger portal_audit after insert or update or delete on public.%I for each row execute function portal_private.audit_row()',t);
  end if;
  if t not in ('portal_quote_responses','portal_planning_assignments','portal_audit_log') then
   execute format('create trigger portal_touch before update on public.%I for each row execute function portal_private.touch_row()',t);
  end if;
 end loop;
end $$;
grant usage,select on all sequences in schema public to authenticated,service_role;
revoke all on public.portal_audit_log from authenticated;
grant select on public.portal_audit_log to authenticated;
create policy audit_admin_read on public.portal_audit_log for select to authenticated using((select portal_private.has_role(array['admin'])));
grant insert,update,delete on public.portal_members to authenticated;
create policy member_read on public.portal_members for select to authenticated using(user_id=(select auth.uid()) or (select portal_private.has_role(array['admin'])));
create policy member_admin on public.portal_members for all to authenticated using((select portal_private.has_role(array['admin']))) with check((select portal_private.has_role(array['admin'])));

do $$
declare t text;
begin
 foreach t in array array['portal_customers','portal_requests','portal_orders','portal_order_lines'] loop
  execute format('grant insert,update on public.%I to authenticated',t);
  execute format($policy$create policy office_write on public.%I for all to authenticated using((select portal_private.has_role(array['admin','office']))) with check((select portal_private.has_role(array['admin','office'])))$policy$,t);
  execute format($policy$create policy staff_read on public.%I for select to authenticated using((select portal_private.has_role(array['admin','office','studio','logistiek','montage'])))$policy$,t);
 end loop;
end $$;
create policy own_customer_read on public.portal_customers for select to authenticated using(id=(select portal_private.customer_id()) and active);
create policy customer_requests_read on public.portal_requests for select to authenticated using(customer_id=(select portal_private.customer_id()));
create policy customer_request_insert on public.portal_requests for insert to authenticated with check(customer_id=(select portal_private.customer_id()) and created_by=(select auth.uid()) and status='new');
create policy customer_orders_read on public.portal_orders for select to authenticated using(customer_id=(select portal_private.customer_id()));
create policy customer_lines_read on public.portal_order_lines for select to authenticated using(customer_id=(select portal_private.customer_id()));

do $$
declare t text;
begin
 foreach t in array array['portal_calculations','portal_quotes','portal_followups'] loop
  execute format('grant insert,update on public.%I to authenticated',t);
  execute format($policy$create policy office_access on public.%I for all to authenticated using((select portal_private.has_role(array['admin','office']))) with check((select portal_private.has_role(array['admin','office'])))$policy$,t);
 end loop;
end $$;
create policy customer_quotes_read on public.portal_quotes for select to authenticated using(customer_id=(select portal_private.customer_id()) and status<>'draft' and published_at is not null);
grant insert on public.portal_quote_responses to authenticated;
create policy response_read on public.portal_quote_responses for select to authenticated using(customer_id=(select portal_private.customer_id()) or (select portal_private.has_role(array['admin','office'])));
create policy response_insert on public.portal_quote_responses for insert to authenticated with check(customer_id=(select portal_private.customer_id()) and responded_by=(select auth.uid()));

do $$
declare t text;
begin
 foreach t in array array['portal_employees','portal_capacity_adjustments'] loop
  execute format('grant insert,update on public.%I to authenticated',t);
  execute format($policy$create policy staffing_admin on public.%I for all to authenticated using((select portal_private.has_role(array['admin','office']))) with check((select portal_private.has_role(array['admin','office'])))$policy$,t);
  execute format($policy$create policy staff_read on public.%I for select to authenticated using((select portal_private.has_role(array['admin','office','studio','logistiek','montage'])))$policy$,t);
 end loop;
end $$;
grant insert,update on public.portal_planning_items to authenticated;
create policy planning_staff_read on public.portal_planning_items for select to authenticated using((select portal_private.has_role(array['admin','office','studio','logistiek','montage'])));
create policy planning_department_write on public.portal_planning_items for all to authenticated using(portal_private.has_role(array['admin','office',department])) with check(portal_private.has_role(array['admin','office',department]));
grant insert,update,delete on public.portal_planning_assignments to authenticated;
create policy assignments_staff_read on public.portal_planning_assignments for select to authenticated using((select portal_private.has_role(array['admin','office','studio','logistiek','montage'])));
create policy assignments_department_write on public.portal_planning_assignments for all to authenticated using(exists(select 1 from public.portal_planning_items p where p.id=planning_item_id and portal_private.has_role(array['admin','office',p.department]))) with check(exists(select 1 from public.portal_planning_items p where p.id=planning_item_id and portal_private.has_role(array['admin','office',p.department])));
grant insert,update on public.portal_time_entries to authenticated;
create policy time_staff_read on public.portal_time_entries for select to authenticated using((select portal_private.has_role(array['admin','office','studio','logistiek','montage'])));
create policy time_office_write on public.portal_time_entries for all to authenticated using((select portal_private.has_role(array['admin','office']))) with check((select portal_private.has_role(array['admin','office'])));
create policy time_own_insert on public.portal_time_entries for insert to authenticated with check(recorded_by=(select auth.uid()) and (select portal_private.has_role(array['studio','logistiek','montage'])) and exists(select 1 from public.portal_employees e where e.id=employee_id and e.user_id=(select auth.uid()) and e.active));
grant insert,update on public.portal_customer_stages to authenticated;
create policy stages_staff_write on public.portal_customer_stages for all to authenticated using((select portal_private.has_role(array['admin','office','studio','logistiek','montage']))) with check((select portal_private.has_role(array['admin','office','studio','logistiek','montage'])));
create policy stages_customer_read on public.portal_customer_stages for select to authenticated using(exists(select 1 from public.portal_order_lines l where l.id=order_line_id and l.customer_id=(select portal_private.customer_id())));
