/**
 * Production server: the built app in dist/ plus video call signalling.
 * No dependencies. Needs Node 22.18+ (it imports the TypeScript signalling module directly).
 *
 *   PORT              port to listen on (4173)
 *   HOST              interface to listen on (127.0.0.1; hosting platforms need 0.0.0.0)
 *   CLIENT_IP_HEADER  header holding the visitor's IP, only behind a proxy that overwrites it
 */
import { createReadStream, existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHandler } from './consultation.ts';

const ROOT = resolve(fileURLToPath(new URL('../dist', import.meta.url)));
if (!existsSync(resolve(ROOT, 'index.html'))) {
  console.error('dist/ is missing. Run "npm run build" first.');
  process.exit(1);
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf'
};

const SECURITY_HEADERS = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'", // toasts and animations set inline styles
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "connect-src 'self'",
    "frame-src 'self' blob:", // report viewer
    "object-src 'self' blob:", // the browser's PDF viewer
    "frame-ancestors 'self'",
    "base-uri 'none'",
    "form-action 'self'"
  ].join('; '),
  'Permissions-Policy': 'camera=(self), microphone=(self), display-capture=(self), geolocation=()',
  // Invite links are secrets in the path, so never send them as a referrer.
  // Not "no-referrer": that turns a same-origin POST's Origin header into "null".
  'Referrer-Policy': 'same-origin',
  'Strict-Transport-Security': 'max-age=15552000',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow' // a test site, keep it out of search engines
};

const signalling = createHandler(false, (process.env.CLIENT_IP_HEADER ?? '').toLowerCase());

function reply(res, status, text) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(text);
}

async function serveApp(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return reply(res, 405, 'Method not allowed');

  let path;
  try {
    path = decodeURIComponent((req.url ?? '/').split('?')[0]);
  } catch {
    return reply(res, 400, 'Bad request');
  }
  if (path === '/healthz') return reply(res, 200, 'ok');
  if (path.includes('\0')) return reply(res, 400, 'Bad request');

  let file = resolve(ROOT, `.${path}`);
  if (file !== ROOT && !file.startsWith(ROOT + sep)) return reply(res, 404, 'Not found');

  let info = await stat(file).catch(() => null);
  if (!info?.isFile()) {
    // Unknown files are errors; everything else is a page of the single-page app
    if (extname(path) || path.startsWith('/api/')) return reply(res, 404, 'Not found');
    file = resolve(ROOT, 'index.html');
    info = await stat(file);
  }

  res.writeHead(200, {
    'Content-Type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'Content-Length': info.size,
    'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'
  });
  if (req.method === 'HEAD') return res.end();
  createReadStream(file)
    .on('error', () => res.destroy())
    .pipe(res);
}

const server = createServer((req, res) => {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
  const fail = () => (res.headersSent ? res.destroy() : reply(res, 500, 'Server error'));
  try {
    signalling(req, res, () => serveApp(req, res).catch(fail));
  } catch {
    fail();
  }
});

const port = Number(process.env.PORT) || 4173;
const host = process.env.HOST || '127.0.0.1';
server.listen(port, host, () => console.log(`MedScribe is running on http://${host}:${port}`));

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    server.closeAllConnections(); // open call streams would otherwise hold up a redeploy
  });
}
