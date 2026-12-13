create table public.portal_customer_directory_snapshots (
  digest text primary key check (digest ~ '^[0-9a-f]{64}$'),
  part_count integer not null check (part_count between 1 and 1000),
  parts jsonb not null default '{}'::jsonb check (jsonb_typeof(parts) = 'object'),
  published_at timestamptz
);

alter table public.portal_customer_directory_snapshots enable row level security;
revoke all on public.portal_customer_directory_snapshots from public, anon, authenticated, service_role;
grant select on public.portal_customer_directory_snapshots to service_role;
