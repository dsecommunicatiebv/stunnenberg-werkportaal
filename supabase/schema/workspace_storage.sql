-- Transitional business records: individual requests/lines/customer mutations, never a browser database snapshot.
create table public.portal_request_groups(
 id text primary key check(length(id) between 1 and 150),customer_number bigint not null default 0 check(customer_number>=0),title text not null default '',
 data jsonb not null check(jsonb_typeof(data)='object'),revision integer not null default 1,deleted boolean not null default false,
 updated_at timestamptz not null default now(),updated_by text not null);
create table public.portal_request_lines(
 id text primary key check(length(id) between 1 and 150),group_id text references public.portal_request_groups(id),
 customer_number bigint not null default 0 check(customer_number>=0),title text not null default '',route text not null default '',status text not null default 'new',
 data jsonb not null check(jsonb_typeof(data)='object'),revision integer not null default 1,deleted boolean not null default false,
 updated_at timestamptz not null default now(),updated_by text not null);
create index portal_request_lines_group_idx on public.portal_request_lines(group_id);
create index portal_request_lines_customer_idx on public.portal_request_lines(customer_number);
create table public.portal_customer_mutations(
 id text primary key check(length(id) between 1 and 200),customer_number bigint not null check(customer_number>0),
 kind text not null check(kind in ('company','contacts','addresses','colors','billing')),
 data jsonb not null check(jsonb_typeof(data)='object'),revision integer not null default 1,deleted boolean not null default false,
 updated_at timestamptz not null default now(),updated_by text not null);
create index portal_customer_mutations_customer_idx on public.portal_customer_mutations(customer_number);
create table public.portal_billing_mutations(
 id text primary key check(length(id) between 1 and 200),customer_number bigint not null default 0 check(customer_number>=0),
 data jsonb not null check(jsonb_typeof(data)='object'),revision integer not null default 1,deleted boolean not null default false,
 updated_at timestamptz not null default now(),updated_by text not null);
create table public.portal_vat_mutations(
 id text primary key check(length(id) between 1 and 200),customer_number bigint not null default 0 check(customer_number>=0),
 data jsonb not null check(jsonb_typeof(data)='object'),revision integer not null default 1,deleted boolean not null default false,
 updated_at timestamptz not null default now(),updated_by text not null);
alter table public.portal_request_groups enable row level security;
alter table public.portal_request_lines enable row level security;
alter table public.portal_customer_mutations enable row level security;
alter table public.portal_billing_mutations enable row level security;
alter table public.portal_vat_mutations enable row level security;
revoke all on public.portal_request_groups,public.portal_request_lines,public.portal_customer_mutations,public.portal_billing_mutations,public.portal_vat_mutations from public,anon,authenticated;
grant select,insert,update on public.portal_request_groups,public.portal_request_lines,public.portal_customer_mutations,public.portal_billing_mutations,public.portal_vat_mutations to service_role;
