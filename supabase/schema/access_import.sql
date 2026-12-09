create table public.access_import_runs(
 id text primary key, state text not null default 'loading' check(state in ('loading','verified','active','superseded')),
 sources jsonb not null, expected_rows bigint not null, expected_tables integer not null,
 created_at timestamptz not null default now(), verified_at timestamptz, activated_at timestamptz
);
create table public.access_import_tables(
 run_id text not null references public.access_import_runs(id), source text not null, table_name text not null,
 columns jsonb not null, key_columns jsonb not null, expected_rows bigint not null,
 fingerprint_digest text not null, metadata jsonb not null,
 primary key(run_id,source,table_name)
);
create table public.access_import_rows(
 run_id text not null, source text not null, table_name text not null, row_key text not null,
 payload jsonb not null check(jsonb_typeof(payload)='array'), fingerprint text not null,
 primary key(run_id,source,table_name,row_key),
 foreign key(run_id,source,table_name) references public.access_import_tables(run_id,source,table_name)
);
create table public.access_app_records(
 kind text not null, id text not null, customer_number bigint not null default 0, route text not null default '',
 parent_id text not null default '', number text not null default '', title text not null default '',
 search_text text not null default '', data jsonb not null, source_run_id text not null references public.access_import_runs(id),
 source_hash text not null, revision bigint not null default 1, locally_modified boolean not null default false,
 updated_at timestamptz not null default now(), primary key(kind,id)
);
create index access_app_customer on public.access_app_records(kind,customer_number);
create index access_app_parent on public.access_app_records(kind,parent_id);
create index access_app_number on public.access_app_records(kind,number);
create table public.access_import_conflicts(
 run_id text not null references public.access_import_runs(id), kind text not null,id text not null,
 reason text not null, incoming jsonb not null, created_at timestamptz not null default now(),
 primary key(run_id,kind,id)
);
alter table public.access_import_runs enable row level security;
alter table public.access_import_tables enable row level security;
alter table public.access_import_rows enable row level security;
alter table public.access_app_records enable row level security;
alter table public.access_import_conflicts enable row level security;
revoke all on public.access_import_runs,public.access_import_tables,public.access_import_rows,public.access_app_records,public.access_import_conflicts from anon,authenticated;
grant select,insert,update,delete on public.access_import_runs,public.access_import_tables,public.access_import_rows,public.access_app_records,public.access_import_conflicts to service_role;
