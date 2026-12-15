-- Retire only identified Werkportaal tests. Keep numbering and historical rows for recovery.
do $$
declare
  demo_groups text[] := array[
    'D-5e54cae1-5668-4b1d-97b9-277d5ac4c109', -- volant test
    'D-a22ac7ff-9062-4d61-a9af-d6e578268b4a', -- test prints
    'D-bc6c918f-748f-4207-ad72-402c9a0f17ca', -- test 2 calc prints
    'D-9dbd042c-a7ff-463b-a174-05dcce473562', -- testorder peesdoek
    'D-12884c2b-04ea-4f19-996b-82dac6b08305', -- ATAG TEST OPSLAG 16-11
    'D-a073f11e-39d3-446a-acf5-672158860431', -- IN-100001 test
    'D-116d8b95-e1ed-4344-b53f-760abc1e5376', -- IN-100002 testorder prospect
    'D-814532f0-0886-4ceb-8717-2179006bb5ff', -- IN-100003 test drukwerk
    'D-b312b311-0317-4fce-a669-470f0a5a78bb', -- IN-100004 test keukenwrap
    'D-ff1a95d4-d3b6-4177-b466-7f253b2a7a6a', -- testorder werk derden
    'D-33e975a9-1b16-4410-b31b-ffbee5c116a5', -- testorder calc
    'D-1e54fde9-dbf4-4478-aff7-b5e31f4326e6', -- testorder artikelinvoer
    'D-a1109451-292d-4a9c-8e60-01b6145ed0a9'  -- testofferte drukwerk Damen
  ];
  demo_requests text[] := array[
    'A-1043','A-1059','qa-montage-afmelden-20261126',
    'proefmail-direct-10bf097a5b9aef9c','proefmail-584-9984d99559278568',
    'proefmail-knoppen-c51e62b48604e664','proefmail-3be99b1c414c0a8e',
    'proefmail-knoppen-2af4ac874630d8db','proefmail-handtekening-a2610976384138a1'
  ];
  demo_headers text[];
  demo_order_lines text[];
  marked jsonb := jsonb_build_object('retiredDemo', true, 'deleted', true, 'deletedAt', now());
  actor text := 'retire-workspace-examples-2026-12-15';
begin
  select coalesce(array_agg(id), '{}'::text[]) into demo_headers
    from public.portal_app_order_headers
    where (order_number, source_key) in (
      (600002, 'dossier:D-9dbd042c-a7ff-463b-a174-05dcce473562'),
      (600004, 'request:A-1043'),
      (600006, 'request:qa-montage-afmelden-20261126')
    );
  select coalesce(array_agg(id), '{}'::text[]) into demo_order_lines
    from public.portal_app_order_lines where header_id = any(demo_headers);
  demo_requests := demo_requests || array(select id from public.portal_request_lines where group_id = any(demo_groups));

  if exists (
    select from public.portal_app_order_lines l
    where not l.deleted and l.source_request_id = any(demo_requests) and l.header_id <> all(demo_headers)
  ) or exists (
    select from public.portal_app_order_headers h where h.id = any(demo_headers) and not h.deleted and (
      coalesce(h.data->>'invoiceNumber','') <> '' or h.data#>'{billingWorkflow,invoice}' is not null
      or coalesce(h.data#>'{billingWorkflow,registeredInvoices}', '[]'::jsonb) <> '[]'::jsonb
    )
  ) or exists (
    select from public.portal_app_plan_items p
    where (p.order_line_id = any(demo_order_lines) or p.request_line_id = any(demo_requests)) and (
      p.access_source_line_id is not null or exists(select from public.portal_issued_invoice_lines i where i.plan_id = p.id)
    )
  ) then
    raise exception 'A test dossier now has a non-test order, invoice or Access planning link.';
  end if;

  update public.portal_app_plan_items
    set deleted=true, data=data||marked, revision=revision+1, updated_at=now(), updated_by=actor
    where not deleted and access_source_line_id is null and (order_line_id = any(demo_order_lines) or request_line_id = any(demo_requests));
  update public.portal_app_plan_settings
    set deleted=true, data=data||marked, revision=revision+1, updated_at=now(), updated_by=actor
    where not deleted and header_id = any(demo_headers);
  update public.portal_app_order_lines
    set deleted=true, data=data||marked, revision=revision+1, updated_at=now(), updated_by=actor
    where not deleted and id = any(demo_order_lines);
  update public.portal_app_order_headers
    set deleted=true, data=data||marked, revision=revision+1, updated_at=now(), updated_by=actor
    where not deleted and id = any(demo_headers);
  update public.portal_request_lines
    set deleted=true, data=data||marked, revision=revision+1, updated_at=now(), updated_by=actor
    where not deleted and id = any(demo_requests);
  update public.portal_request_groups
    set deleted=true, data=data||marked, revision=revision+1, updated_at=now(), updated_by=actor
    where not deleted and id = any(demo_groups);
  update public.portal_quote_links
    set expires_at=now()
    where expires_at>now() and (
      source_key = any(array(select 'dossier:'||id from unnest(demo_groups) id))
      or source_key = any(array(select 'request:'||id from unnest(demo_requests) id))
    );
end;
$$;
