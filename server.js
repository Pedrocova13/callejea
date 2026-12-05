// Servidor local mínimo (como sintonia). Imita /api/tile para probar el guardado offline sin wrangler.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isAllowedTilePath } from './functions/_lib/tile-core.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.PORT) || 5180;
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml',
};

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/tile/')) {
    const path = url.pathname.slice('/api/tile/'.length);
    if (!isAllowedTilePath(path)) return res.writeHead(400).end();
    const up = await fetch(`https://tiles.openfreemap.org/${path}`, { headers: { 'User-Agent': 'Callejea/1.0 (+https://callejea.pages.dev) dev' } });
    res.writeHead(up.status, { 'Content-Type': up.headers.get('content-type') || 'application/octet-stream' });
    return res.end(Buffer.from(await up.arrayBuffer()));
  }
  const path = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
  if (path.startsWith('..')) return res.writeHead(403).end();
  const file = join(root, path || 'index.html');
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('No encontrado');
  }
}).listen(port, '127.0.0.1', () => console.log(`Callejea en http://127.0.0.1:${port}/`));
