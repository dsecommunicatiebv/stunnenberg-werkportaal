const gatewayHash = '661f29bde3d37dff8e203b12ad9b5c5e883200e003ea155fbf413a3012df167c';
const reply = (value: unknown, status = 200) =>
  Response.json(value, {status, headers: {'cache-control': 'no-store'}});

export function createLogisticsHandler({
  env,
  fetcher = fetch,
  expectedHash = gatewayHash
}: {
  env: (key: string) => string;
  fetcher?: typeof fetch;
  expectedHash?: string;
}) {
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') return reply({error: 'Method not allowed'}, 405);
    const gateway = request.headers.get('x-personnel-gateway') || '';
    if (!gateway || gateway.length > 512) return reply({error: 'Forbidden'}, 403);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(gateway)));
    const hex = Array.from(digest, value => value.toString(16).padStart(2, '0')).join('');
    let difference = 0;
    for (let index = 0; index < hex.length; index++) difference |= hex.charCodeAt(index) ^ expectedHash.charCodeAt(index);
    if (difference) return reply({error: 'Forbidden'}, 403);

    try {
      const raw = await request.text();
      if (raw.length > 1000000) return reply({error: 'Request too large'}, 413);
      let input;
      try { input = JSON.parse(raw); } catch { return reply({error: 'Invalid input'}, 400); }
      const {kind, action, revision, entries} = input || {};
      if (!['priority', 'order_proposals'].includes(kind)) return reply({error: 'Invalid state kind'}, 400);

      const secret = env('SUPABASE_SERVICE_ROLE_KEY');
      const path = new URL('/rest/v1/logistics_portal_state', env('SUPABASE_URL'));
      path.searchParams.set('kind', 'eq.' + kind);
      path.searchParams.set('select', 'revision,entries');
      const headers = {apikey: secret, Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json'};

      if (action === 'read') {
        const response = await fetcher(path, {headers});
        if (!response.ok) return reply({error: 'State unavailable'}, 503);
        const data = await response.json();
        return reply(data[0] ?? {revision: 0, entries: []});
      }
      if (action !== 'write' || !Number.isSafeInteger(revision) || revision < 0 ||
          revision >= Number.MAX_SAFE_INTEGER || !Array.isArray(entries))
        return reply({error: 'Invalid state update'}, 400);

      const writeHeaders = {...headers, Prefer: 'return=representation'};
      if (revision === 0) {
        path.searchParams.delete('kind');
        path.searchParams.set('on_conflict', 'kind');
        writeHeaders.Prefer += ',resolution=ignore-duplicates';
      } else {
        path.searchParams.set('revision', 'eq.' + revision);
      }
      const response = await fetcher(path, {
        method: revision === 0 ? 'POST' : 'PATCH',
        headers: writeHeaders,
        body: JSON.stringify({kind, revision: revision + 1, entries})
      });
      if (!response.ok) return reply({error: 'State unavailable'}, 503);
      return reply({changed: (await response.json()).length === 1});
    } catch {
      return reply({error: 'State unavailable'}, 503);
    }
  };
}

if (typeof Deno !== 'undefined') Deno.serve(createLogisticsHandler({env: key => Deno.env.get(key) || ''}));
