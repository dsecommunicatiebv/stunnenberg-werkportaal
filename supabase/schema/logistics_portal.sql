create table public.logistics_portal_state (
  kind text primary key check (kind in ('priority', 'order_proposals')),
  revision bigint not null check (revision between 1 and 9007199254740991),
  entries jsonb not null check (jsonb_typeof(entries) = 'array')
);

alter table public.logistics_portal_state enable row level security;
revoke all on public.logistics_portal_state from public, anon, authenticated;
grant select, insert, update on public.logistics_portal_state to service_role;
