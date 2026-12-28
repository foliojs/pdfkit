const { defineConfig } = require('vite');
const { canProxyAsset } = require('./src/asset-proxy.js');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');

module.exports = defineConfig({
  base: './',
  plugins: [
    {
      name: 'playground-asset-proxy',
      configureServer(server) {
        server.middlewares.use('/__assets', async (req, res) => {
          const url = new URLSearchParams(req.url.split('?')[1]).get('url');
          if (req.method !== 'GET' || !canProxyAsset(url)) {
            res.writeHead(403).end();
            return;
          }

          try {
            // Never forward browser headers or follow redirects off the approved host.
            const response = await fetch(url, { redirect: 'error' });
            res.writeHead(response.status, {
              'Content-Type': 'application/octet-stream',
              'X-Content-Type-Options': 'nosniff',
            });
            if (response.body) {
              await pipeline(Readable.fromWeb(response.body), res);
            } else {
              res.end();
            }
          } catch {
            if (!res.headersSent) res.writeHead(502).end();
          }
        });
      },
    },
  ],
});
