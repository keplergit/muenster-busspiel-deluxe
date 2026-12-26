import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 5173);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg'
};

/** URL prefix -> folder. Only these folders are visible in the network, not the whole project. */
const MOUNTS = [
  ['/src/', path.join(root, 'src')],
  ['/public/', path.join(root, 'public')],
  ['/vendor/three/', path.join(root, 'node_modules', 'three')]
];

function resolveFile(url) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(url, 'http://x').pathname);
  } catch {
    return null;
  }
  if (pathname === '/' || pathname === '/index.html') return path.join(root, 'index.html');
  for (const [prefix, dir] of MOUNTS) {
    if (!pathname.startsWith(prefix)) continue;
    const file = path.resolve(dir, pathname.slice(prefix.length));
    if (file.startsWith(dir + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) return file;
  }
  return null;
}

const server = http.createServer((req, res) => {
  const file = resolveFile(req.url || '/');
  if (!file) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  // Pictures and voices are asked for again on every visit, but only sent if they have changed.
  const { size, mtimeMs } = fs.statSync(file);
  const etag = `"${size.toString(36)}-${Math.round(mtimeMs).toString(36)}"`;
  const headers = {
    'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': file.includes('node_modules') ? 'public, max-age=604800' : 'no-cache',
    ETag: etag
  };
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers);
    res.end();
    return;
  }
  res.writeHead(200, { ...headers, 'Content-Length': size });
  fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('\n🚌 Münster Kinderhaus Busspiel läuft!');
  console.log(`   Lokal (PC):     http://localhost:${PORT}`);
  for (const net of Object.values(os.networkInterfaces()).flat()) {
    if (net.family === 'IPv4' && !net.internal) console.log(`   Tablet (WLAN):  http://${net.address}:${PORT}`);
  }
  console.log('');
});
