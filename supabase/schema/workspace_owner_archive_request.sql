-- Keep the existing revision, status and dependency checks and use the signed-in owner.
create or replace function public.portal_archive_workspace_request(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
begin
  perform public.portal_require_planning_owner();
  if jsonb_typeof(p_payload) is distinct from 'object'
    or coalesce(length(p_payload->>'id'), 0) not between 1 and 150
    or jsonb_typeof(p_payload->'lines') is distinct from 'object' then
    raise exception using errcode = '22023', message = 'Ongeldige aanvraag om te verwijderen.';
  end if;
  return public.portal_archive_request(p_payload, auth.uid()::text);
end;
$$;
revoke all on function public.portal_archive_workspace_request(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.portal_archive_workspace_request(jsonb) to authenticated;
notify pgrst, 'reload schema';
