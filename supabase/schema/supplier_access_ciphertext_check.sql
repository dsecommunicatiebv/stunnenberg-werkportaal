alter table public.portal_supplier_access
  drop constraint if exists portal_supplier_access_sealed_check,
  add constraint portal_supplier_access_sealed_check
    check (char_length(sealed) between 38 and 7000 and sealed ~ '^[A-Za-z0-9_-]+$');
