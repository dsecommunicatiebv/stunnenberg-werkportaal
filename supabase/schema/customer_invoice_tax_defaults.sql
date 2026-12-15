create or replace function public.portal_read_customer_billing_for_invoice(p_customer_number bigint)
returns jsonb language plpgsql security definer set search_path=''
as $$
begin
 perform public.portal_require_planning_owner();
 if p_customer_number is null or p_customer_number<=0 then
  raise exception using errcode='22023',message='Ongeldig relatienummer.';
 end if;
 return (
  select coalesce(jsonb_agg(entry order by changed_at),'[]'::jsonb) from (
   select jsonb_build_object('kind',kind,'id',data->>'id','values',data->'values',
    'created',coalesce(data->'created','false'::jsonb),'deleted',deleted) as entry, updated_at as changed_at
   from public.portal_customer_mutations
   where customer_number=p_customer_number and (kind='billing' or kind='company' and not deleted)
   union all
   select jsonb_build_object('kind','vat','id',data->>'invoiceId','values',data,'deleted',false),updated_at
   from public.portal_vat_mutations where customer_number=p_customer_number and not deleted
  ) records
 );
end;
$$;
notify pgrst,'reload schema';
