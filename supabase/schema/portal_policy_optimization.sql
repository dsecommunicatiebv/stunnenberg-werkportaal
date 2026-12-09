-- Consolidate equivalent permissive policies per action; preserve every predicate.
do $$
declare t record; p record; action text; q text; chk text; defs text[]; stmt text; col record;
begin
 for t in select tablename from pg_policies where schemaname='public' and tablename like 'portal_%' group by tablename loop
  defs=array[]::text[];
  foreach action in array array['SELECT','INSERT','UPDATE','DELETE'] loop
   select string_agg('('||coalesce(qual,'true')||')',' OR '),string_agg('('||coalesce(with_check,qual,'true')||')',' OR ')
   into q,chk from pg_policies where schemaname='public' and tablename=t.tablename and permissive='PERMISSIVE' and 'authenticated'=any(roles) and cmd in ('ALL',action);
   if q is not null then
    stmt=format('create policy %I on public.%I for %s to authenticated','portal_'||lower(action),t.tablename,action);
    if action in ('SELECT','UPDATE','DELETE') then stmt=stmt||' USING ('||q||')'; end if;
    if action in ('INSERT','UPDATE') then stmt=stmt||' WITH CHECK ('||chk||')'; end if;
    defs=array_append(defs,stmt);
   end if;
  end loop;
  for p in select policyname from pg_policies where schemaname='public' and tablename=t.tablename and permissive='PERMISSIVE' and 'authenticated'=any(roles) loop
   execute format('drop policy %I on public.%I',p.policyname,t.tablename);
  end loop;
  foreach stmt in array defs loop execute stmt; end loop;
 end loop;
 for col in select table_name,column_name from information_schema.columns where table_schema='public' and table_name like 'portal_%' and data_type='numeric' loop
  execute format('alter table public.%I add constraint %I check (%I < ''Infinity''::numeric)',col.table_name,'finite_'||col.column_name,col.column_name);
 end loop;
end $$;
create index portal_lines_order_customer_route_idx on public.portal_order_lines(order_id,customer_id,work_route);
create index portal_quote_responses_quote_customer_idx on public.portal_quote_responses(quote_id,customer_id);
create index portal_quotes_request_customer_idx on public.portal_quotes(request_id,customer_id);
