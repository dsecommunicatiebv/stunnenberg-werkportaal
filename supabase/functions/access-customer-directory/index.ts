const gatewayHash = '4df42b04e10fde4a9719c7784df7166547abd2e4d325a4c2c05cb3ebabb3a782';
const reply = (body: string | null, status: number) => new Response(body, {
  status,
  headers: {'cache-control': 'no-store', 'content-type': 'text/plain; charset=utf-8'}
});

export function createDirectoryHandler({
  env,
  fetcher = fetch,
  expectedHash = gatewayHash
}: {
  env: (key: string) => string;
  fetcher?: typeof fetch;
  expectedHash?: string;
}) {
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'GET') return reply(null, 405);
    const gateway = request.headers.get('x-personnel-gateway') || '';
    if (!gateway || gateway.length > 512) return reply(null, 403);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(gateway)));
    const hex = Array.from(digest, value => value.toString(16).padStart(2, '0')).join('');
    let difference = 0;
    for (let index = 0; index < hex.length; index++) difference |= hex.charCodeAt(index) ^ expectedHash.charCodeAt(index);
    if (difference) return reply(null, 403);

    try {
      const key = env('SUPABASE_SERVICE_ROLE_KEY');
      const endpoint = new URL('/rest/v1/portal_customer_directory_snapshots', env('SUPABASE_URL'));
      endpoint.search = new URLSearchParams({
        select: 'digest,part_count,parts',
        published_at: 'not.is.null',
        order: 'published_at.desc',
        limit: '1'
      }).toString();
      const response = await fetcher(endpoint, {headers: {apikey: key, Authorization: 'Bearer ' + key}});
      if (!response.ok) return reply(null, 503);
      const [snapshot] = await response.json();
      if (!snapshot) return reply(null, 404);
      const parts = Array.from({length: snapshot.part_count}, (_, i) => snapshot.parts[i]);
      if (parts.some(part => typeof part !== 'string' || !part)) return reply(null, 503);
      return reply(parts.join(''), 200);
    } catch {
      return reply(null, 503);
    }
  };
}

if (typeof Deno !== 'undefined') Deno.serve(createDirectoryHandler({env: key => Deno.env.get(key) || ''}));
