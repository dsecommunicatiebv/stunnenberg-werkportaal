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
  select m.route,m.table_name,r.payload,m.positions,r.payload->>(m.positions->>'orderid')::integer order_id,
   r.payload->>(m.positions->>'ordernummer')::integer order_number
  from maps m join public.access_import_rows r on (r.run_id,r.source,r.table_name)=(m.run_id,m.source,m.table_name)
  where r.table_name in ('t_belettering_orders','t_drij_orders')
   and (m.positions->>'orderid',m.positions->>'ordernummer')=('0','4')
   and (r.payload->>4=p_number
    or (r.payload->>0=split_part(p_key,':',4) and m.route=split_part(p_key,':',3)))
 ), lines as materialized (
  select h.route,h.order_id,r.payload,m.positions,r.payload->>(m.positions->>'orderregelid')::integer line_id
  from heads h join maps m on m.route=h.route and m.table_name=concat('t_',h.route,'_orderregels')
  join public.access_import_rows r on (r.run_id,r.source,r.table_name)=(m.run_id,m.source,m.table_name)
  where r.table_name in ('t_belettering_orderregels','t_drij_orderregels')
   and m.positions->>'orderid'='2' and r.payload->>2=h.order_id
   and coalesce(nullif(r.payload->>(m.positions->>'ordernummer')::integer,'0'),h.order_number) is not distinct from h.order_number
 ), articles as materialized (
  select l.route,l.order_id,l.line_id,r.payload,m.positions
  from lines l join maps m on m.route=l.route and m.table_name=concat('t_',l.route,'_artikelen')
  join public.access_import_rows r on (r.run_id,r.source,r.table_name)=(m.run_id,m.source,m.table_name)
  where r.table_name in ('t_belettering_artikelen','t_drij_artikelen')
   and m.positions->>'orderid'=case when r.table_name='t_belettering_artikelen' then '3' else '4' end
   and (case when r.table_name='t_belettering_artikelen' then r.payload->>3 else r.payload->>4 end)=l.order_id
   and r.payload->>(m.positions->>'orderregelid')::integer=l.line_id
 )
 select coalesce(jsonb_agg(jsonb_build_object('route',h.route,
  'header',(select jsonb_object_agg(c.key,h.payload->c.value::integer) from jsonb_each_text(h.positions) c
   where c.key in ('orderid','ordernummer','status','factuurnummer','orderdatum','datum_in','offertenummer',
    'ponummer','referentieklant','algemene_omschrijving','klantnaam','klantnummer','orderbedrag',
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
notify pgrst,'reload schema';
