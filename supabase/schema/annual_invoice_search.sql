create function public.portal_list_work_invoice_documents(p_year integer default null,p_route text default null,p_offset integer default 0)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare records jsonb;
begin
 perform public.portal_require_planning_owner();
 if p_year is not null and p_year not between 2000 and 2099 or
    p_route is not null and p_route not in ('Belettering','Drukwerk','Combi') or
    p_offset is null or p_offset not between 0 and 100000 then
  raise exception using errcode='22023',message='Controleer het factuurjaar en de werksoort.';
 end if;
 select coalesce(jsonb_agg(to_jsonb(row) order by row.invoice_date desc,row.created_at desc,row.number desc),'[]'::jsonb) into records
 from (
  select i.number,i.invoice_date,i.created_at,i.document->'address'->>'name' as customer,
   i.document->>'total' as total,i.document->>'documentRoute' as route
  from public.portal_issued_invoices i
  where (p_year is null or i.invoice_date>=make_date(p_year,1,1) and i.invoice_date<make_date(p_year+1,1,1))
   and (p_route is null or i.document->>'documentRoute'=p_route)
  order by i.invoice_date desc,i.created_at desc,i.number desc
  limit 101 offset p_offset
 ) row;
 return jsonb_build_object('records',records-100,'more',jsonb_array_length(records)>100);
end;
$$;
revoke all on function public.portal_list_work_invoice_documents(integer,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.portal_list_work_invoice_documents(integer,text,integer) to authenticated;
notify pgrst,'reload schema';
