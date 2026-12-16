create index if not exists access_import_order_lookup_number_idx
 on public.access_import_rows(run_id,source,table_name,(payload->>4))
 where table_name in ('t_belettering_orders','t_drij_orders');
create index if not exists access_import_order_lookup_id_idx
 on public.access_import_rows(run_id,source,table_name,(payload->>0))
 where table_name in ('t_belettering_orders','t_drij_orders');
create index if not exists access_import_order_lookup_lines_idx
 on public.access_import_rows(run_id,source,table_name,(payload->>2))
 where table_name in ('t_belettering_orderregels','t_drij_orderregels');
create index if not exists access_import_order_lookup_articles_idx
 on public.access_import_rows(run_id,source,table_name,
  (case when table_name='t_belettering_artikelen' then payload->>3 else payload->>4 end))
 where table_name in ('t_belettering_artikelen','t_drij_artikelen');

create or replace function public.portal_lookup_imported_orders(p_number text default null, p_key text default null)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare result jsonb;
begin
 perform public.portal_require_planning_owner();
 if (p_number is null)=(p_key is null)
  or (p_number is not null and p_number !~ '^[1-9][0-9]{0,14}$')
  or (p_key is not null and p_key !~ '^access:102:(drij|belettering):[1-9][0-9]{0,14}$') then
  raise exception using errcode='22023',message='Ongeldig ordernummer.';
 end if;

 with active as (
  select id from public.access_import_runs where state='active' order by activated_at desc limit 1
 ), maps as materialized (
  select t.run_id,t.source,t.table_name,substring(t.table_name from '^t_(drij|belettering)_') route,
   jsonb_object_agg(lower(c.name),c.pos::integer-1) positions
  from public.access_import_tables t join active a on a.id=t.run_id
  cross join lateral jsonb_array_elements_text(to_jsonb(t.columns)) with ordinality c(name,pos)
  where t.source='StunDat_102' and t.table_name in (
   't_belettering_orders','t_drij_orders','t_belettering_orderregels','t_drij_orderregels',
   't_belettering_artikelen','t_drij_artikelen')
  group by t.run_id,t.source,t.table_name
 ), heads as materialized (
  select m.route,r.payload,m.positions,r.payload->>0 order_id,r.payload->>4 order_number
  from maps m cross join lateral (
   select x.payload from public.access_import_rows x
   where p_number is not null and (x.run_id,x.source,x.table_name)=(m.run_id,m.source,m.table_name)
    and x.table_name in ('t_belettering_orders','t_drij_orders') and x.payload->>4=p_number
   union all
   select x.payload from public.access_import_rows x
   where p_key is not null and m.route=split_part(p_key,':',3)
    and (x.run_id,x.source,x.table_name)=(m.run_id,m.source,m.table_name)
    and x.table_name in ('t_belettering_orders','t_drij_orders') and x.payload->>0=split_part(p_key,':',4)
   offset 0
  ) r
  where m.table_name=concat('t_',m.route,'_orders')
   and (m.positions->>'orderid',m.positions->>'ordernummer')=('0','4')
 ), lines as materialized (
  select h.route,h.order_id,r.payload,m.positions,r.payload->>(m.positions->>'orderregelid')::integer line_id
  from heads h join maps m on m.route=h.route and m.table_name=concat('t_',h.route,'_orderregels')
  cross join lateral (
   select x.payload from public.access_import_rows x
   where (x.run_id,x.source,x.table_name)=(m.run_id,m.source,m.table_name)
    and x.table_name in ('t_belettering_orderregels','t_drij_orderregels') and x.payload->>2=h.order_id
   offset 0
  ) r
  where m.positions->>'orderid'='2'
   and coalesce(nullif(r.payload->>(m.positions->>'ordernummer')::integer,'0'),h.order_number) is not distinct from h.order_number
 ), articles as materialized (
  select h.route,h.order_id,r.payload->>(m.positions->>'orderregelid')::integer line_id,r.payload,m.positions
  from heads h join maps m on m.route=h.route and m.table_name=concat('t_',h.route,'_artikelen')
  cross join lateral (
   select x.payload from public.access_import_rows x
   where (x.run_id,x.source,x.table_name)=(m.run_id,m.source,m.table_name)
    and x.table_name in ('t_belettering_artikelen','t_drij_artikelen')
    and (case when x.table_name='t_belettering_artikelen' then x.payload->>3 else x.payload->>4 end)=h.order_id
   offset 0
  ) r
  where m.positions->>'orderid'=case when m.route='belettering' then '3' else '4' end
 )
 select coalesce(jsonb_agg(jsonb_build_object('route',h.route,
  'header',(select jsonb_object_agg(c.key,h.payload->c.value::integer) from jsonb_each_text(h.positions) c
   where c.key in ('orderid','ordernummer','status','factuurnummer','orderdatum','datum_in','offertenummer',
    'ponummer','referentieklant','algemene_omschrijving','klantnaam','klantnummer','orderbedrag','contactpersoon','contactgsm',
    'locaangeleverd','locfotos','locontwerp','locproeven')),
  'lines',(select coalesce(jsonb_agg(jsonb_build_object(
   'line',(select jsonb_object_agg(c.key,l.payload->c.value::integer) from jsonb_each_text(l.positions) c
    where c.key in ('orderregelid','ordernummer','orderregelomschrijving','orderregelmemo','volgnr','aantal','oplage',
     'status','factuurnummer','orderregelbedrag','gewenste_leverdatum','kenteken','chassisnummer','meldcode','contractnummer')),
   'articles',(select coalesce(jsonb_agg((select jsonb_object_agg(c.key,a.payload->c.value::integer)
    from jsonb_each_text(a.positions) c where c.key in ('artikelnummer','artikel_omschrijving','werksoort','artikelkosten','tijd'))),'[]'::jsonb)
    from articles a where (a.route,a.order_id,a.line_id)=(l.route,l.order_id,l.line_id))
   ) order by l.line_id),'[]'::jsonb) from lines l where (l.route,l.order_id)=(h.route,h.order_id)),
  'edit',(select jsonb_build_object('key',e.archive_key,'po',e.po,'description',e.description,
    'customerReference',e.customer_reference,'revision',e.revision)
   from public.portal_access_order_edits e where e.archive_key=concat('access:102:',h.route,':',h.order_id))
 ) order by h.route,h.order_id),'[]'::jsonb) into result from heads h;
 return result;
end
$$;
revoke all on function public.portal_lookup_imported_orders(text,text) from public,anon,authenticated,service_role;
grant execute on function public.portal_lookup_imported_orders(text,text) to authenticated;

create or replace function public.portal_lookup_imported_order_batch(p_keys text[])
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare result jsonb;
begin
 perform public.portal_require_planning_owner();
 if p_keys is null or cardinality(p_keys)>50 then
  raise exception using errcode='22023',message='Ongeldige orderselectie.';
 end if;
 select coalesce(jsonb_agg(item),'[]'::jsonb) into result
 from (select distinct key from unnest(p_keys) input(key)) keys
 cross join lateral jsonb_array_elements(public.portal_lookup_imported_orders(null,keys.key)) matched(item);
 return result;
end
$$;
revoke all on function public.portal_lookup_imported_order_batch(text[]) from public,anon,authenticated,service_role;
grant execute on function public.portal_lookup_imported_order_batch(text[]) to authenticated;
notify pgrst,'reload schema';
