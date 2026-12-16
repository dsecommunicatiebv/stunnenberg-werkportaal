import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { loadConfig } from './server/config.mjs';
import { createAuth } from './server/auth.mjs';
import { createApp } from './server/app.mjs';
import { acceptsProjectConnector } from './server/project-connector.mjs';
import { previewResultLimit } from './server/project-preview.mjs';
import { createLogisticsStore } from './server/logistics-store.mjs';
import { loadFiles } from './server/files.mjs';
import { mergeCustomerDirectories, publishedCustomerDirectory } from './server/customer-directory.mjs';

const config = loadConfig();
const files = await loadFiles(import.meta.dirname, config.privateDir);
try {
  const directory = await publishedCustomerDirectory(config);
  files.data.directory = mergeCustomerDirectories(files.data.directory, directory);
  console.info('Loaded published customer directory:', directory.customers.length);
} catch (error) {
  console.warn('Published customer directory unavailable; using local customer directory.',
    Number.isInteger(error?.status) ? 'HTTP ' + error.status : '');
}


const app = createApp(config, {
  ...files,
  auth: createAuth(config)
});

const server = createServer(
  {
    maxHeaderSize: 16384,
    requestTimeout: 30000,
    headersTimeout: 15000
  },
  async (req, res) => {
    try {
      console.log('HOST:', req.headers.host);
      console.log('EXPECTED:', new URL(config.origin).host);

      if (
        req.headers.host !== new URL(config.origin).host &&
        req.url !== '/healthz'
      ) {
        res.writeHead(400);
        return res.end('Invalid host');
      }

      const largeConnectorResult =
        req.method === 'POST' && req.url === '/api/internal/project-connector/result' &&
        acceptsProjectConnector(config.projectsConnectorToken, req.headers.authorization);
      const bodyLimit = largeConnectorResult ? previewResultLimit : config.maxBody;
      const chunks = [];
      let size = 0;

      for await (const chunk of req) {
        size += chunk.length;

        if (size > bodyLimit) {
          res.writeHead(413);
          res.end('Request too large');
          req.destroy();
          return;
        }

        chunks.push(chunk);
      }

      const method = req.method || 'GET';

      console.log('APP CALLED:', req.url);

      const response = await app(
        new Request(
          new URL(req.url, config.origin),
          {
            method,
            headers: req.headers,
            body: ['GET', 'HEAD'].includes(method)
              ? undefined
              : Buffer.concat(chunks)
          }
        )
      );

      console.log('APP RESPONSE:', response.status);

      const headers = Object.fromEntries(response.headers);
      const cookies = response.headers.getSetCookie();
      const archive = req.url?.split('?')[0] === '/api/orders/archive' && response.ok;
      const stream = archive && method !== 'HEAD' && response.body;
      const body = stream || method === 'HEAD' || response.body === null
        ? undefined
        : Buffer.from(await response.arrayBuffer());

      if (cookies.length) {
        headers['set-cookie'] = cookies;
      }

      if (body !== undefined) headers['content-length'] = String(body.length);
      res.writeHead(response.status, headers);
      if (stream) await pipeline(Readable.fromWeb(stream),res);
      else res.end(body);
    } catch (err) {
      console.error('REQUEST ERROR:', err);

      if (!res.headersSent) {
        const api = req.url?.startsWith('/api/');
        res.writeHead(500, {
          'Cache-Control': 'no-store',
          'Content-Type': api ? 'application/json' : 'text/plain; charset=utf-8'
        });
        return res.end(api ? JSON.stringify({error:'Het portaal kon de aanvraag niet verwerken.'}) : 'Server error');
      }

      res.destroy();
    }
  }
);

server.listen(config.port, '0.0.0.0', () => {
  console.log('Stunnenberg server ready');
  if (config.logisticsGatewayKey) {
    void createLogisticsStore(config).read('order_proposals')
      .then(() => console.info('Production proposal storage check passed.'))
      .catch(error => console.warn('Production proposal storage check failed.',
        Number.isInteger(error?.status) ? 'HTTP ' + error.status : ''));
  }
});

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 20000).unref();
  });
}
