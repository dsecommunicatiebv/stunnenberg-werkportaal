-- Private-by-policy personnel records: only the trusted server function has table access.
create table public.hr_profiles(
 id text primary key,name text not null,surname text not null default '',department text not null,
 job_title text not null default '',work_email text not null default '',mobile text not null default '',
 address text not null default '',postal_code text not null default '',city text not null default '',
 start_date date,end_date date,in_service boolean not null default true,out_of_service boolean not null default false,
 removed boolean not null default false,roster jsonb not null default '[0,0,0,0,0,0,0]'::jsonb check(jsonb_typeof(roster)='array' and jsonb_array_length(roster)=7),
 capacity_percentage numeric not null default 100 check(capacity_percentage between 0 and 100),
 version integer not null default 1,updated_at timestamptz not null default now());
create table public.hr_accounts(employee_id text primary key references public.hr_profiles(id),username text not null unique,
 role text not null check(role in ('manager','employee')),pin_hash text,pin_salt text,
 enabled boolean not null default false,failed_count integer not null default 0,locked_until timestamptz,updated_at timestamptz not null default now());
create table public.hr_sessions(token_hash text primary key,employee_id text not null references public.hr_accounts(employee_id),site_user_id text not null,expires_at timestamptz not null,created_at timestamptz not null default now());
create table public.hr_audit(id bigint generated always as identity primary key,actor text not null,employee_id text not null,action text not null,changed_fields jsonb not null default '[]'::jsonb,created_at timestamptz not null default now());
alter table public.hr_profiles enable row level security;
alter table public.hr_accounts enable row level security;
alter table public.hr_sessions enable row level security;
alter table public.hr_audit enable row level security;
revoke all on public.hr_profiles,public.hr_accounts,public.hr_sessions,public.hr_audit from anon,authenticated;
grant select,insert,update,delete on public.hr_profiles,public.hr_accounts,public.hr_sessions,public.hr_audit to service_role;
grant usage,select on sequence public.hr_audit_id_seq to service_role;
