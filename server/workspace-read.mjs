export function createWorkspaceReader(config, fetcher = fetch) {
  const forbidden = () => Response.json({error: 'De centrale dossiers zijn alleen beschikbaar voor de interne beheerder.'}, {status: 403});
  const unavailable = () => Response.json({error: 'De centrale opslag reageert niet.'}, {status: 503});

  return async (request, session) => {
    const url = new URL(request.url);
    const kind = url.searchParams.get('kind');
    if (request.method !== 'GET' || url.pathname !== '/api/cloud/read' || kind === 'plan') return null;

    const origin = request.headers.get('origin');
    if (origin && origin !== url.origin) return forbidden();
    if (session.user?.email?.toLowerCase() !== 'arnoud@stunnenberg.nl' || !session.accessToken) return forbidden();

    const offset = Number(url.searchParams.get('offset') || 0);
    if (!kind || !Number.isInteger(offset) || offset < 0 || offset > 100000) {
      return Response.json({error: 'Ongeldige aanvraag voor centrale gegevens.'}, {status: 400});
    }

    try {
      const response = await fetcher(new URL('/rest/v1/rpc/portal_read_workspace_records', config.supabase), {
        method: 'POST',
        headers: {apikey: config.publicKey, Authorization: 'Bearer ' + session.accessToken, 'Content-Type': 'application/json'},
        body: JSON.stringify({p_kind: kind, p_offset: offset}),
        signal: AbortSignal.timeout(12000)
      });
      const data = await response.json();
      if (response.status === 401 || response.status === 403 || data?.code === '42501') return forbidden();
      if (data?.code === '22023') return Response.json({error: 'Ongeldige aanvraag voor centrale gegevens.'}, {status: 400});
      if (!response.ok || !Array.isArray(data?.records) || typeof data.more !== 'boolean') return unavailable();
      return Response.json(data);
    } catch {
      return unavailable();
    }
  };
}
