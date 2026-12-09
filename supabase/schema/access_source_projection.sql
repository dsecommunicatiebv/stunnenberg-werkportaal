alter table public.access_app_records add column customer_text text not null default '', add column description_text text not null default '';
create view public.access_source_data with (security_invoker=true) as
 select r.run_id,r.source,r.table_name,r.row_key,r.fingerprint,
 (select jsonb_object_agg(col.value,r.payload->(col.ordinality-1)::integer)
  from jsonb_array_elements_text(t.columns) with ordinality col(value,ordinality)) as data
 from public.access_import_rows r join public.access_import_tables t using(run_id,source,table_name);
revoke all on public.access_source_data from anon,authenticated;
grant select on public.access_source_data to service_role;
