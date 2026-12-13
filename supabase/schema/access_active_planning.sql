create table public.portal_access_plan_sources (
 id text primary key,
 customer_number bigint not null check (customer_number>0),
 order_number text not null,
 route text not null check (route in ('Belettering','Drukwerk')),
 archive_key text not null,
 data jsonb not null
);
alter table public.portal_access_plan_sources enable row level security;
revoke all on public.portal_access_plan_sources from public, anon, authenticated, service_role;
grant select on public.portal_access_plan_sources to service_role;
alter table public.portal_app_plan_items add column access_source_line_id text references public.portal_access_plan_sources(id);
alter table public.portal_app_plan_items drop constraint portal_app_plan_items_check;
alter table public.portal_app_plan_items add constraint portal_app_plan_items_source_check
 check (num_nonnulls(order_line_id,request_line_id,access_source_line_id)=1);
create index portal_app_plan_access_line on public.portal_app_plan_items(access_source_line_id)
 where access_source_line_id is not null;
create table public.portal_mdb102_plan_backup (
 digest text primary key, created_at timestamptz not null default now(), records jsonb not null
);
alter table public.portal_mdb102_plan_backup enable row level security;
revoke all on public.portal_mdb102_plan_backup from public, anon, authenticated, service_role;
