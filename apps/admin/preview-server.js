const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, 'public');
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml; charset=utf-8' };
const port = Number(process.env.PORT || 4174);
const upstream = new URL(process.env.API_UPSTREAM || 'http://127.0.0.1:3000');
const publicOrigin = process.env.PUBLIC_ADMIN_ORIGIN ? new URL(process.env.PUBLIC_ADMIN_ORIGIN).origin : null;

http.createServer((req, res) => {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); }
  catch { res.writeHead(400).end('Invalid URL'); return; }
  if (pathname === '/api' || pathname.startsWith('/api/')) {
    const expectedOrigin = `http://${req.headers.host}`;
    const quickTunnelOrigin = req.headers.origin && /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/i.test(req.headers.origin);
    if (req.headers.origin && req.headers.origin !== expectedOrigin && req.headers.origin !== publicOrigin && !quickTunnelOrigin) { res.writeHead(403).end('Origin is not allowed'); return; }
    const headers = { ...req.headers, host: upstream.host, origin: 'http://localhost:4174' };
    const proxy = http.request({ hostname: upstream.hostname, port: upstream.port || 80, path: req.url, method: req.method, headers }, reply => {
      res.writeHead(reply.statusCode, { ...reply.headers, 'cache-control': 'no-store' });
      reply.pipe(res);
    });
    proxy.on('error', () => { if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: { message: 'Không kết nối được API.' } })); });
    req.pipe(proxy); return;
  }
  const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
  if (!file.startsWith(root + path.sep)) { res.writeHead(403).end('Forbidden'); return; }
  fs.readFile(file, (error, data) => {
    if (error) { res.writeHead(404).end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}).listen(port, '0.0.0.0', () => console.log(`YM Admin preview: http://localhost:${port}`));
