-- Test deliveries are separate from customer-facing invoice status.
create table public.portal_invoice_test_mail (
  invoice_number text primary key references public.portal_issued_invoices(number),
  state text not null default 'queued' check (state in ('queued','preparing','submitting','accepted','review')),
  available_at timestamptz not null default now(),
  claim uuid,
  accepted_at timestamptz
);
alter table public.portal_invoice_test_mail enable row level security;
revoke all on public.portal_invoice_test_mail from public,anon,authenticated,service_role;

create function public.portal_queue_invoice_test_mail()
returns trigger language plpgsql set search_path = ''
as $$
begin
  insert into public.portal_invoice_test_mail(invoice_number) values (new.number);
  return new;
end;
$$;
revoke all on function public.portal_queue_invoice_test_mail() from public,anon,authenticated,service_role;
create trigger portal_issued_invoice_test_mail
  after insert on public.portal_issued_invoices
  for each row execute function public.portal_queue_invoice_test_mail();

create function public.portal_claim_invoice_test_mail()
returns jsonb language sql security definer set search_path = ''
as $$
  with next_invoice as (
    select q.invoice_number from public.portal_invoice_test_mail q
    where q.state in ('queued','preparing') and q.available_at <= now()
    order by q.available_at,q.invoice_number limit 1 for update skip locked
  ), claimed as (
    update public.portal_invoice_test_mail q set
      state='preparing', available_at=now()+interval '15 minutes', claim=gen_random_uuid()
    from next_invoice n where q.invoice_number=n.invoice_number
    returning q.invoice_number,q.claim
  )
  select jsonb_build_object('invoice',i.document,'claim',c.claim)
  from claimed c join public.portal_issued_invoices i on i.number=c.invoice_number;
$$;

create function public.portal_update_invoice_test_mail(p_number text,p_claim uuid,p_state text)
returns boolean language sql security definer set search_path = ''
as $$
  with updated as (
    update public.portal_invoice_test_mail q set
      state=p_state,
      accepted_at=case when p_state='accepted' then now() else null end,
      available_at=case when p_state='queued' then now()+interval '1 hour' else q.available_at end
    where q.invoice_number=p_number and q.claim=p_claim and (
      q.state='preparing' and (p_state='queued' or p_state='submitting' and q.available_at>now())
      or q.state='submitting' and p_state in ('queued','accepted','review')
    )
    returning 1
  ) select exists (select 1 from updated);
$$;

revoke all on function public.portal_claim_invoice_test_mail(),public.portal_update_invoice_test_mail(text,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.portal_claim_invoice_test_mail(),public.portal_update_invoice_test_mail(text,uuid,text) to service_role;
notify pgrst,'reload schema';
