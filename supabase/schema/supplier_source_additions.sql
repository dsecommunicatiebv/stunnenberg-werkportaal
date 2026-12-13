alter table public.portal_supplier_access
  add column if not exists source_additions jsonb not null default '[]'::jsonb
  check (jsonb_typeof(source_additions) = 'array');
