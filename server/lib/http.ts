/** Small HTTP helpers: errors, bodies, cookies, origin checks, rate limits. */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { TLSSocket } from 'node:tls';

export class HttpError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, message: string, code = '', details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message: string) => new HttpError(400, message);
export const forbidden = (message = 'You do not have permission to do that') => new HttpError(403, message);
export const notFound = (what = 'Record') => new HttpError(404, `${what} not found`);
export const conflict = (message: string, code = 'conflict', details?: unknown) => new HttpError(409, message, code, details);
export const stale = () => conflict('Someone else changed this in the meantime. Review the latest version and try again.', 'stale');

export function sendJson(res: ServerResponse, status: number, body: unknown) {
  if (res.headersSent || res.destroyed) return;
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

export async function readJson(req: IncomingMessage, limit: number): Promise<unknown> {
  // Requiring JSON means another site cannot send this with a plain form
  if (!req.headers['content-type']?.startsWith('application/json'))
    throw new HttpError(415, 'Expected a JSON request');
  if (Number(req.headers['content-length'] ?? 0) > limit) {
    req.resume();
    throw new HttpError(413, 'That is too large');
  }

  // Already gone while the login was being checked: no further events will come
  if (req.destroyed && !req.complete) throw badRequest('The request was interrupted');

  const chunks: Buffer[] = [];
  let size = 0;
  await new Promise<void>((resolve, reject) => {
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        chunks.length = 0;
        reject(new HttpError(413, 'That is too large'));
      } else {
        chunks.push(chunk);
      }
    });
    req.on('end', resolve);
    req.on('error', reject);
    req.on('close', () => {
      if (!req.complete) reject(badRequest('The request was interrupted'));
    });
  });

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw badRequest('The request was not valid JSON');
  }
}

/** Browsers mark cross-site requests. Those are refused. */
export function sameOrigin(req: IncomingMessage) {
  const site = req.headers['sec-fetch-site'];
  if (site === 'cross-site' || site === 'same-site') return false;
  const { origin } = req.headers;
  if (!origin) return true;
  // HTTP/2 sends :authority in place of Host
  const host = req.headers.host ?? req.headers[':authority'];
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function clientIp(req: IncomingMessage, header: string) {
  return String((header && req.headers[header]) || req.socket.remoteAddress || '');
}

export function isSecure(req: IncomingMessage, production: boolean) {
  if ((req.socket as TLSSocket).encrypted) return true;
  const local = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(req.headers.host ?? '');
  // A production server is only ever plain HTTP behind a TLS proxy, or when tried on localhost
  return production && !local;
}

// "__Host-" means: HTTPS only, this exact host only, cannot be planted by a sibling subdomain
const cookieName = (secure: boolean) => (secure ? '__Host-ms_session' : 'ms_session');

export function readSessionCookie(req: IncomingMessage, secure: boolean) {
  const prefix = `${cookieName(secure)}=`;
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const c = part.trim();
    if (c.startsWith(prefix)) return c.slice(prefix.length);
  }
  return '';
}

export function setSessionCookie(res: ServerResponse, secure: boolean, token: string, maxAgeSeconds: number) {
  res.setHeader(
    'Set-Cookie',
    `${cookieName(secure)}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSeconds}${secure ? '; Secure' : ''}`
  );
}

/** Counts per key in fixed windows, in memory (the app runs as a single instance). */
export class RateLimit {
  private max: number;
  private windowMs: number;
  private hits = new Map<string, { count: number; resetAt: number }>();

  constructor(max: number, windowMs: number) {
    this.max = max;
    this.windowMs = windowMs;
  }

  blocked(key: string) {
    const hit = this.hits.get(key);
    return !!hit && hit.resetAt > Date.now() && hit.count >= this.max;
  }

  add(key: string) {
    const now = Date.now();
    if (this.hits.size > 10_000) this.hits.forEach((h, k) => h.resetAt <= now && this.hits.delete(k));
    if (this.hits.size > 50_000) this.hits.clear();
    const hit = this.hits.get(key);
    if (hit && hit.resetAt > now) hit.count++;
    else this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
  }

  clear(key: string) {
    this.hits.delete(key);
  }

  /** Counts this request, or refuses it. */
  take(key: string) {
    this.check(key);
    this.add(key);
  }

  check(key: string) {
    if (!this.blocked(key)) return;
    const seconds = Math.ceil(((this.hits.get(key)?.resetAt ?? 0) - Date.now()) / 1000);
    const wait = seconds > 90 ? `${Math.ceil(seconds / 60)} minutes` : `${seconds} seconds`;
    throw new HttpError(429, `Too many attempts. Try again in ${wait}.`, 'rate_limited');
  }
}
