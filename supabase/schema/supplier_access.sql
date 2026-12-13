create table public.portal_supplier_access (
  relation_number bigint primary key check (relation_number > 0),
  sealed text not null check (char_length(sealed) between 38 and 7000 and sealed ~ '^[A-Za-z0-9_-]+$'),
  revision bigint not null check (revision > 0),
  updated_at timestamptz not null default now()
);

alter table public.portal_supplier_access enable row level security;
revoke all on public.portal_supplier_access from public, anon, authenticated, service_role;
grant select, insert, update on public.portal_supplier_access to service_role;
