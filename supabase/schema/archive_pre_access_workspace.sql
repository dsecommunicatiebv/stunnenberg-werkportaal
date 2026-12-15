-- Move the pre-import Werkportaal work out of active lists. Keep the records and their numbering.
do $$
declare
  cutover constant timestamptz := '2026-12-13T20:08:00.864803+00';
  actor constant text := 'archive-pre-access-workspace-2026-12-15';
  marked jsonb := jsonb_build_object('retiredBeforeAccess', true, 'deleted', true, 'deletedAt', now());
  groups text[];
  requests text[];
  headers text[];
  lines text[];
begin
  select array(select g.id from public.portal_request_groups g
    where not g.deleted and g.updated_at < cutover
      and not (g.data ?| array['accessArchiveKey','accessSourceLineId','accessImportRunId'])
      and not exists(select from public.portal_request_lines l where l.group_id=g.id and not l.deleted
        and (l.updated_at >= cutover or l.data ?| array['accessArchiveKey','accessSourceLineId','accessImportRunId'])))
    into groups;
  select array(select id from public.portal_request_lines
    where not deleted and updated_at < cutover and (group_id is null or group_id=any(groups))
      and not (data ?| array['accessArchiveKey','accessSourceLineId','accessImportRunId']))
    into requests;
  select array(select h.id from public.portal_app_order_headers h
    where not h.deleted and h.updated_at < cutover
      and not (h.data ?| array['accessArchiveKey','accessSourceLineId','accessImportRunId'])
      and exists(select from public.portal_app_order_lines l where l.header_id=h.id and not l.deleted)
      and not exists(select from public.portal_app_order_lines l where l.header_id=h.id and not l.deleted
        and (l.source_request_id<>all(requests) or l.updated_at >= cutover
          or l.data ?| array['accessArchiveKey','accessSourceLineId','accessImportRunId'])))
    into headers;
  select array(select id from public.portal_app_order_lines where not deleted and header_id=any(headers)) into lines;

  if exists(select from public.portal_app_order_lines where not deleted and source_request_id=any(requests) and header_id<>all(headers))
    or exists(select from public.portal_app_order_headers h where h.id=any(headers) and (
      coalesce(h.data->>'invoiceNumber','')<>'' or h.data#>'{billingWorkflow,invoice}' is not null
      or coalesce(h.data#>'{billingWorkflow,registeredInvoices}','[]')<>'[]'
      or exists(select from public.portal_issued_invoices i where position(h.order_number::text in i.document::text)>0)))
    or exists(select from public.portal_app_plan_items p where (p.order_line_id=any(lines) or p.request_line_id=any(requests))
      and (p.access_source_line_id is not null or exists(select from public.portal_issued_invoice_lines i where i.plan_id=p.id))) then
    raise exception 'An old workspace record is linked to retained work, an invoice or Access planning.';
  end if;

  update public.portal_app_plan_items set deleted=true,data=data||marked,revision=revision+1,updated_at=now(),updated_by=actor
    where not deleted and access_source_line_id is null and (order_line_id=any(lines) or request_line_id=any(requests));
  update public.portal_app_plan_settings set deleted=true,data=data||marked,revision=revision+1,updated_at=now(),updated_by=actor
    where not deleted and header_id=any(headers);
  update public.portal_app_order_lines set deleted=true,data=data||marked,revision=revision+1,updated_at=now(),updated_by=actor
    where not deleted and id=any(lines);
  update public.portal_app_order_headers set deleted=true,data=data||marked,revision=revision+1,updated_at=now(),updated_by=actor
    where not deleted and id=any(headers);
  update public.portal_request_lines set deleted=true,data=data||marked,revision=revision+1,updated_at=now(),updated_by=actor
    where not deleted and id=any(requests);
  update public.portal_request_groups set deleted=true,data=data||marked,revision=revision+1,updated_at=now(),updated_by=actor
    where not deleted and id=any(groups);
  update public.portal_quote_links set expires_at=now() where expires_at>now() and (
    source_key=any(array(select 'dossier:'||id from unnest(groups) id))
    or source_key=any(array(select 'request:'||id from unnest(requests) id)));
end;
$$;
