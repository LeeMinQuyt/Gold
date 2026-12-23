const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = __dirname;
const publicRoot = path.join(root, 'public');
const port = Number(process.env.PORT || 4173);
const upstream = new URL(process.env.API_UPSTREAM || 'http://127.0.0.1:3000');
const publicOrigin = process.env.PUBLIC_WEB_ORIGIN ? new URL(process.env.PUBLIC_WEB_ORIGIN).origin : null;
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml; charset=utf-8' };
http.createServer((req, res) => {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); }
  catch { res.writeHead(400).end('Invalid URL'); return; }
  if (pathname === '/api/admin' || pathname.startsWith('/api/admin/') || pathname.startsWith('/api/integrations/')) {
    res.writeHead(404).end('Not found'); return;
  }
  if (pathname === '/api' || pathname.startsWith('/api/')) {
    if (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host && req.headers.origin !== 'https://' + req.headers.host && req.headers.origin !== publicOrigin) {
      res.writeHead(403).end('Origin is not allowed'); return;
    }
    const headers = { ...req.headers, host: upstream.host };
    delete headers.origin;
    const proxy = http.request({hostname:upstream.hostname, port:upstream.port || 80, path:req.url, method:req.method, headers}, reply => {
      res.writeHead(reply.statusCode, {...reply.headers, 'cache-control':'no-store'});
      reply.pipe(res);
    });
    proxy.on('error', () => { if(!res.headersSent) res.writeHead(502, {'Content-Type':'application/json'}); res.end(JSON.stringify({error:{message:'Không kết nối được API. Vui lòng thử lại.'}})); });
    req.pipe(proxy); return;
  }
  const base = pathname.startsWith('/src/') ? root : publicRoot;
  const relativePath = pathname === '/' ? '/index.html' : pathname;
  const file = path.resolve(base, `.${relativePath}`);
  if (!file.startsWith(base + path.sep) && file !== path.join(publicRoot, 'index.html')) { res.writeHead(403).end(); return; }
  fs.readFile(file, (error, data) => {
    if (error) { res.writeHead(404).end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}).listen(port, '0.0.0.0');
