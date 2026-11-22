/**
 * Production server: built app + API + live updates + call signalling.
 *
 *   node server/start.ts          hosting (DATABASE_URL and SETUP_CODE required)
 *   node server/start.ts --lan    "npm run share": HTTPS on the Wi-Fi with a self-signed certificate
 */
import { randomBytes } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { createServer as createTlsServer } from 'node:https';
import { extname, resolve, sep } from 'node:path';
import { createApp, type App } from './app.ts';
import { loadConfig, ROOT } from './config.ts';

const DIST = resolve(ROOT, 'dist');

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

const SECURITY_HEADERS: Record<string, string> = {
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
  'X-Frame-Options': 'SAMEORIGIN',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'X-Robots-Tag': 'noindex, nofollow'
};

function reply(res: ServerResponse, status: number, body: string) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

async function serveStatic(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return reply(res, 405, 'Method not allowed');

  let path: string;
  try {
    path = decodeURIComponent((req.url ?? '/').split('?')[0]);
  } catch {
    return reply(res, 400, 'Bad request');
  }
  if (path.includes('\0')) return reply(res, 400, 'Bad request');

  let file = resolve(DIST, `.${path}`);
  if (file !== DIST && !file.startsWith(DIST + sep)) return reply(res, 404, 'Not found');

  let info = await stat(file).catch(() => null);
  if (!info?.isFile()) {
    // Unknown files and dot paths are errors; everything else is a page of the app
    if (extname(path) || path.includes('/.')) return reply(res, 404, 'Not found');
    file = resolve(DIST, 'index.html');
    info = await stat(file);
  }

  res.writeHead(200, {
    'Content-Type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'Content-Length': info.size,
    'Cache-Control': path.startsWith('/assets/')
      ? 'public, max-age=31536000, immutable'
      : file.endsWith('.html')
        ? 'no-store' // pages show patient records: keep them out of caches
        : 'no-cache'
  });
  if (req.method === 'HEAD') return res.end();
  createReadStream(file)
    .on('error', () => res.destroy())
    .pipe(res);
}

async function main() {
  if (!existsSync(resolve(DIST, 'index.html'))) throw new Error('dist/ is missing. Run "npm run build" first.');

  const lan = process.argv.includes('--lan');
  const config = loadConfig(process.env, { lan });
  if (lan && !config.setupCode) config.setupCode = randomBytes(12).toString('hex');

  const app: App = await createApp(config);

  const handler = (req: IncomingMessage, res: ServerResponse) => {
    const fail = () => (res.headersSent ? res.destroy() : reply(res, 500, 'Server error'));
    try {
      for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
      // No database query: the host calls this every few seconds, which would keep a free database awake
      if (req.url === '/healthz') return reply(res, 200, 'ok');
      if (app.handle(req, res)) return;
      serveStatic(req, res).catch(fail);
    } catch {
      fail();
    }
  };

  let server: Server;
  if (lan) {
    const { getCertificate } = await import('@vitejs/plugin-basic-ssl');
    const pem = await getCertificate(resolve(ROOT, 'node_modules/.cache/basic-ssl'));
    server = createTlsServer({ cert: pem, key: pem }, handler);
  } else {
    server = createServer(handler);
  }
  server.requestTimeout = 120_000; // a 10 MB upload on a slow connection

  const port = Number(process.env.PORT) || 4173;
  const host = process.env.HOST || (lan ? '0.0.0.0' : '127.0.0.1');
  server.listen(port, host, () => {
    console.log(`MedScribe is running on ${lan ? 'https' : 'http'}://${lan ? 'localhost' : host}:${port} (${app.db.kind} database)`);
    if (lan) {
      void app.db.query('SELECT 1 FROM users LIMIT 1').then((rows) => {
        if (!rows.length) console.log(`First run. Setup code: ${config.setupCode}`);
      });
    }
  });

  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    server.close();
    server.closeAllConnections(); // open streams would otherwise hold up a redeploy
    app.close().finally(() => process.exit(0));
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

main().catch((e: Error) => {
  console.error(`Could not start: ${e.message}`);
  process.exit(1);
});
