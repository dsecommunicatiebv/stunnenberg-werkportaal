create table public.portal_order_archive_snapshots (
 digest text primary key check (digest ~ '^[0-9a-f]{64}$'),
 part_count integer not null check (part_count between 1 and 64),
 compressed_bytes integer not null check (compressed_bytes between 1 and 12582912),
 published_at timestamptz
);
create table public.portal_order_archive_parts (
 digest text not null references public.portal_order_archive_snapshots(digest),
 part integer not null check (part between 0 and 63),
 content text not null check (length(content) between 4 and 250000),
 primary key (digest,part)
);
alter table public.portal_order_archive_snapshots enable row level security;
alter table public.portal_order_archive_parts enable row level security;
revoke all on public.portal_order_archive_snapshots, public.portal_order_archive_parts from public, anon, authenticated, service_role;
grant select on public.portal_order_archive_snapshots, public.portal_order_archive_parts to service_role;
