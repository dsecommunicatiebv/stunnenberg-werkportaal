alter table public.portal_supplier_access
  add column if not exists key_version text not null default 'primary'
  check (key_version in ('primary', 'access-import'));
