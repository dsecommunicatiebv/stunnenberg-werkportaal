export function createLogisticsStore(config, fetcher = fetch) {
  const endpoint = new URL('/functions/v1/logistics-portal', config.supabase);
  const headers = {
    'content-type': 'application/json',
    apikey: config.publicKey,
    'x-personnel-gateway': config.workerEnv.PERSONNEL_GATEWAY_KEY
  };
  async function send(body) {
    const response = await fetcher(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw Error('Logistics state unavailable.');
    return response.json();
  }
  return {
    read: kind => send({kind, action: 'read'}),
    write: async (kind, revision, entries) => (await send({kind, action: 'write', revision, entries})).changed
  };
}
