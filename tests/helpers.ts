/** A real server on a random port, with an empty database, and browsers-in-miniature to call it. */
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer, request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from '../server/app.ts';
import type { Config } from '../server/config.ts';

export const SETUP_CODE = 'test-setup-code-0123456789';
export const PASSWORD = 'correct horse battery 42';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

export interface Reply {
  status: number;
  body: Json;
  raw: Buffer;
  headers: Record<string, string | string[] | undefined>;
}

export const chartId = () => `cht_${randomUUID().replace(/-/g, '')}`;
export const hex32 = () => randomBytes(16).toString('hex');
export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Set TEST_DATABASE_URL to run the same tests on real Postgres.
 * It is wiped each time, so only a localhost database with "test" in its name is accepted.
 */
async function emptyPostgres(): Promise<string | undefined> {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) return undefined;
  const { hostname, pathname } = new URL(url);
  if (!['localhost', '127.0.0.1'].includes(hostname) || !pathname.includes('test'))
    throw new Error('TEST_DATABASE_URL must be a localhost database with "test" in its name');
  const { default: pg } = await import('pg');
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await client.end();
  return url;
}

export async function startServer(overrides: Partial<Config> = {}) {
  const databaseUrl = await emptyPostgres();
  const config: Config = {
    production: false,
    lan: false,
    databaseUrl,
    dataDir: undefined, // in memory
    setupCode: SETUP_CODE,
    setupCodeHash: '',
    setupNeedsCode: true,
    ipHeader: 'x-test-ip',
    iceServers: [{ urls: 'stun:stun.example.com:3478' }],
    fileQuotaBytes: 50 * 1024 * 1024,
    ...overrides
  };
  const app = await createApp(config);
  const server = createServer((req, res) => {
    if (!app.handle(req, res)) res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  return {
    app,
    config,
    port,
    client: (ip?: string) => new Client(port, ip),
    async stop() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      await app.close();
    }
  };
}

let nextIp = 1;

export class Client {
  port: number;
  ip: string;
  cookie = '';
  lastSetCookie = '';

  constructor(port: number, ip?: string) {
    this.port = port;
    this.ip = ip ?? `10.0.${Math.floor(nextIp / 250)}.${nextIp++ % 250}`;
  }

  send(method: string, path: string, body?: unknown, headers: Record<string, string | null> = {}): Promise<Reply> {
    const all: Record<string, string | null> = {
      'x-test-ip': this.ip,
      'x-client': 'test',
      'content-type': method === 'GET' ? null : 'application/json',
      cookie: this.cookie || null,
      ...headers
    };
    const payload = method === 'GET' ? '' : typeof body === 'string' ? body : JSON.stringify(body ?? {});
    const sent: Record<string, string> = {};
    // Node does not frame a DELETE body by itself
    if (method !== 'GET') sent['content-length'] = String(Buffer.byteLength(payload));
    for (const [k, v] of Object.entries(all)) if (v !== null) sent[k] = v;

    return new Promise((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port: this.port, method, path, headers: sent }, (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          const set = res.headers['set-cookie']?.[0];
          if (set) {
            this.lastSetCookie = set;
            const pair = set.split(';')[0];
            this.cookie = pair.endsWith('=') ? '' : pair;
          }
          const raw = Buffer.concat(chunks);
          let parsed: Json = null;
          try {
            parsed = JSON.parse(raw.toString('utf8'));
          } catch {
            /* a file */
          }
          resolve({ status: res.statusCode ?? 0, body: parsed, raw, headers: res.headers });
        });
        res.on('error', reject);
      });
      req.on('error', reject);
      req.setTimeout(20_000, () => req.destroy(new Error(`timeout: ${method} ${path}`)));
      if (method === 'GET') req.end();
      else req.end(payload);
    });
  }

  get = (path: string) => this.send('GET', path);
  post = (path: string, body?: unknown) => this.send('POST', path, body);
  patch = (path: string, body?: unknown) => this.send('PATCH', path, body);
  put = (path: string, body?: unknown) => this.send('PUT', path, body);
  del = (path: string, body?: unknown) => this.send('DELETE', path, body);

  /** Opens an event stream and collects what arrives. */
  stream(path: string): Promise<{ status: number; events: Json[]; ended: () => boolean; close: () => void }> {
    return new Promise((resolve, reject) => {
      const events: Json[] = [];
      let ended = false;
      let pending = '';
      const req = request(
        { host: '127.0.0.1', port: this.port, path, headers: { 'x-test-ip': this.ip, ...(this.cookie ? { cookie: this.cookie } : {}) } },
        (res) => {
          res.setEncoding('utf8');
          res.on('data', (chunk: string) => {
            pending += chunk;
            const lines = pending.split('\n');
            pending = lines.pop() ?? '';
            for (const line of lines) if (line.startsWith('data: ')) events.push(JSON.parse(line.slice(6)));
          });
          res.on('close', () => (ended = true));
          res.on('error', () => (ended = true));
          resolve({ status: res.statusCode ?? 0, events, ended: () => ended, close: () => req.destroy() });
        }
      );
      req.on('error', (e) => (ended ? undefined : reject(e)));
      req.end();
    });
  }
}
