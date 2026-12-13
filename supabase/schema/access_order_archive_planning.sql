alter table public.portal_order_archive_snapshots
 add column kind text not null default 'orders' check (kind in ('orders','planning'));
