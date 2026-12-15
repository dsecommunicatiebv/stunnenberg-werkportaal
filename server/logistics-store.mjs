export function createLogisticsStore(config, fetcher = fetch) {
  const endpoint = new URL('/functions/v1/logistics-portal', config.supabase);
  const headers = {
    'content-type': 'application/json',
    apikey: config.publicKey,
    'x-personnel-gateway': config.logisticsGatewayKey||config.workerEnv.PERSONNEL_GATEWAY_KEY
  };
  async function send(body) {
    const response = await fetcher(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw Object.assign(Error('Logistics state unavailable.'), {status: response.status});
    return response.json();
  }
  return {
    async read(kind) {
      const state = await send({kind, action: 'read'});
      if (!Number.isSafeInteger(state.revision) || state.revision < 0 || !Array.isArray(state.entries)) {
        throw Error('Invalid logistics state response.');
      }
      return state;
    },
    write: async (kind, revision, entries) => (await send({kind, action: 'write', revision, entries})).changed
  };
}
