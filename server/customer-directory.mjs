import {gunzipSync} from 'node:zlib';

const related = ['contacts', 'addresses', 'colors', 'billing'];

export async function publishedCustomerDirectory(config, fetcher = fetch) {
  const endpoint = new URL('/functions/v1/access-customer-directory', config.supabase);
  const response = await fetcher(endpoint, {
    headers: {
      apikey: config.publicKey,
      'x-personnel-gateway': config.workerEnv.PERSONNEL_GATEWAY_KEY
    },
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw Error('Published customer directory unavailable.');

  const payload = await response.text();
  if (payload.length > 4 * 1024 * 1024) throw Error('Published customer directory too large.');
  const directory = JSON.parse(gunzipSync(Buffer.from(payload, 'base64'), {maxOutputLength: 16 * 1024 * 1024}));
  if (!['customers', ...related].every(key => Array.isArray(directory[key])))
    throw Error('Invalid published customer directory.');
  return directory;
}

export function mergeCustomerDirectories(existing, published) {
  const publishedNumbers = new Set(published.customers.map(row => row.number));
  const result = {
    ...existing,
    ...published,
    customers: [...published.customers, ...existing.customers.filter(row => !publishedNumbers.has(row.number))]
  };
  for (const key of related) {
    result[key] = [...published[key], ...(existing[key] || []).filter(row => !publishedNumbers.has(row.customerNumber))];
  }
  return result;
}
