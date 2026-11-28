import http from 'node:http';

/**
 * Tiny HTTP server so Render sees a web service, and so cron-job.org has
 * something to call every 10 minutes to keep the free instance awake.
 */
export function startHealthServer({ port, isDiscordReady }) {
  const server = http.createServer((req, res) => {
    if (req.method === 'GET' && (req.url === '/health' || req.url === '/')) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, discord: isDiscordReady() ? 'ready' : 'connecting' }));
      return;
    }
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
  });

  server.listen(port, '0.0.0.0');
  return server;
}
