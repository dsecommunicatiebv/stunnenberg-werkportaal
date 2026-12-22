create or replace function public.portal_repeat_owner_vehicle_line(p_source text,p_revision integer,p_draft jsonb,p_line jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  source_line public.portal_app_order_lines%rowtype;
  draft public.portal_request_groups%rowtype;
  line public.portal_request_lines%rowtype;
  draft_id text:=p_draft->>'id';
  line_id text:=p_line->>'id';
  customer bigint;
  title text:=btrim(coalesce(p_draft->>'title',''));
  route text:=p_line->>'route';
  id_pattern constant text:='[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
begin
  perform public.portal_require_planning_owner();
  if coalesce(draft_id,'') !~ ('^D-'||id_pattern) or coalesce(line_id,'') !~ ('^A-R'||id_pattern)
    or p_line->>'dossierId' is distinct from draft_id or p_line#>>'{copySource,lineId}' is distinct from p_source
    or p_line->>'status' is distinct from 'calc' or coalesce(route,'') not in ('Belettering','Drukwerk')
    or coalesce(p_draft->>'customerNumber','') !~ '^[1-9][0-9]{0,15}$'
    or p_line->>'customerNumber' is distinct from p_draft->>'customerNumber'
    or p_line->>'client' is distinct from p_draft->>'client'
    or length(title) not between 1 and 500 or length(btrim(coalesce(p_line->>'subject',''))) not between 1 and 4000
    or length(p_draft::text)>100000 or length(p_line::text)>200000
    or p_line ?| array['price','invoice','invoiceNumber','orderNumber','productionDone','vehicleFolderPath']
    or p_draft ?| array['invoice','invoiceNumber','orderNumber','productionDone'] then
    raise exception using errcode='22023',message='Controleer het herhaalconcept.';
  end if;
  customer:=(p_draft->>'customerNumber')::bigint;
  perform pg_advisory_xact_lock(hashtextextended('vehicle-repeat:'||draft_id,0));
  select * into draft from public.portal_request_groups where id=draft_id and not deleted;
  if found then
    select * into line from public.portal_request_lines where id=line_id and group_id=draft_id and not deleted;
    if not found or line.data#>>'{copySource,lineId}' is distinct from p_source then
      raise exception using errcode='40001',message='Het herhaalconcept is gewijzigd. Open de actuele gegevens.';
    end if;
  else
    select l.* into source_line from public.portal_app_order_lines l
    join public.portal_app_order_headers h on h.id=l.header_id and not h.deleted
    where l.id=p_source and l.revision=p_revision and not l.deleted
      and lower(coalesce(l.data->>'status','')) not in ('vervallen','verwijderen','verloren','cancelled','archived')
      and (public.portal_is_order_vehicle_line(l.data) or l.data?'vehicleFolderPath'
        or nullif(coalesce(l.data#>>'{vehicleData,kenteken}',l.data->>'kenteken'),'') is not null);
    if not found then
      raise exception using errcode='40001',message='De voertuigregel is intussen gewijzigd. Open de order opnieuw.';
    end if;
    if p_line?'repeatVehicleFolderPath' and (source_line.customer_number<>customer
      or p_line->>'repeatVehicleFolderPath' is distinct from source_line.data->>'vehicleFolderPath') then
      raise exception using errcode='22023',message='Controleer de bronmap van de herhaalregel.';
    end if;
    insert into public.portal_request_groups(id,customer_number,title,data,updated_by)
      values(draft_id,customer,title,p_draft,auth.uid()::text) returning * into draft;
    insert into public.portal_request_lines(id,group_id,customer_number,title,route,status,data,updated_by)
      values(line_id,draft_id,customer,p_line->>'subject',route,'calc',p_line,auth.uid()::text) returning * into line;
  end if;
  return jsonb_build_array(
    jsonb_build_object('kind','dossiers','id',draft.id,'data',draft.data,'revision',draft.revision,'deleted',false),
    jsonb_build_object('kind','requests','id',line.id,'data',line.data,'revision',line.revision,'deleted',false)
  );
end;
$$;

revoke all on function public.portal_repeat_owner_vehicle_line(text,integer,jsonb,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.portal_repeat_owner_vehicle_line(text,integer,jsonb,jsonb) to authenticated;
notify pgrst,'reload schema';
