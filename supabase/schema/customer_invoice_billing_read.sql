create function public.portal_read_customer_billing_for_invoice(p_customer_number bigint)
returns jsonb language plpgsql security definer set search_path=''
as $$
begin
 perform public.portal_require_planning_owner();
 if p_customer_number is null or p_customer_number<=0 then
  raise exception using errcode='22023',message='Ongeldig relatienummer.';
 end if;
 return (
  select coalesce(jsonb_agg(jsonb_build_object('id',data->>'id','values',data->'values',
   'created',coalesce(data->'created','false'::jsonb),'deleted',deleted) order by updated_at),'[]'::jsonb)
  from public.portal_customer_mutations where customer_number=p_customer_number and kind='billing'
 );
end;
$$;
revoke all on function public.portal_read_customer_billing_for_invoice(bigint) from public,anon,authenticated,service_role;
grant execute on function public.portal_read_customer_billing_for_invoice(bigint) to authenticated;
notify pgrst,'reload schema';
