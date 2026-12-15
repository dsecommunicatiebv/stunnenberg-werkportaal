export function createWorkspaceAccess(config, fetcher = fetch) {
  const forbidden = () => Response.json({error: 'De centrale dossiers zijn alleen beschikbaar voor de interne beheerder.'}, {status: 403});
  const unavailable = () => Response.json({error: 'De centrale opslag reageert niet.'}, {status: 503});

  return async (request, session) => {
    const url = new URL(request.url);
    const kind = url.searchParams.get('kind');
    const read = request.method === 'GET' && url.pathname === '/api/cloud/read' && kind !== 'plan';
    const archive = request.method === 'POST' && url.pathname === '/api/cloud/archive-request';
    if (!read && !archive) return null;

    const origin = request.headers.get('origin');
    if (origin && origin !== url.origin) return forbidden();
    if (session.user?.email?.toLowerCase() !== 'arnoud@stunnenberg.nl' || !session.accessToken) return forbidden();

    const offset = Number(url.searchParams.get('offset') || 0);
    if (read && (!kind || !Number.isInteger(offset) || offset < 0 || offset > 100000)) {
      return Response.json({error: 'Ongeldige aanvraag voor centrale gegevens.'}, {status: 400});
    }

    const payload = archive ? await request.json().catch(() => null) : null;
    if (archive && (!payload || typeof payload !== 'object' || Array.isArray(payload))) {
      return Response.json({error: 'Ongeldige aanvraag om te verwijderen.'}, {status: 400});
    }
    const name = archive ? 'portal_archive_workspace_request' : 'portal_read_workspace_records';
    const args = archive ? {p_payload: payload} : {p_kind: kind, p_offset: offset};
    try {
      const response = await fetcher(new URL('/rest/v1/rpc/' + name, config.supabase), {
        method: 'POST',
        headers: {apikey: config.publicKey, Authorization: 'Bearer ' + session.accessToken, 'Content-Type': 'application/json'},
        body: JSON.stringify(args),
        signal: AbortSignal.timeout(12000)
      });
      const data = await response.json();
      if (response.status === 401 || response.status === 403 || data?.code === '42501') return forbidden();
      if (archive && data?.code === '40001') return Response.json({error: data.message, conflict: true}, {status: 409});
      if (archive && ['22023', '22P02'].includes(data?.code)) return Response.json({error: data.code === '22023' ? data.message : 'Ongeldige aanvraag om te verwijderen.'}, {status: 400});
      if (data?.code === '22023') return Response.json({error: 'Ongeldige aanvraag voor centrale gegevens.'}, {status: 400});
      if (!response.ok || !Array.isArray(data?.records) || (archive ? data.ok !== true : typeof data.more !== 'boolean')) return unavailable();
      return Response.json(data);
    } catch {
      return unavailable();
    }
  };
}
