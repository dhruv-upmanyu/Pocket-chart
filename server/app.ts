/** The whole API as one request handler, shared by dev, share, production and tests. */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { loadConfig, type Config } from './config.ts';
import { createSignalling } from './consultation.ts';
import { openDatabase, type Db } from './db/index.ts';
import { requireAdmin, type AuthedCtx, type Ctx, type Route, type Services } from './lib/context.ts';
import {
  clientIp,
  forbidden,
  HttpError,
  isSecure,
  RateLimit,
  readJson,
  readSessionCookie,
  sameOrigin,
  sendJson
} from './lib/http.ts';
import { Live } from './lib/live.ts';
import { findSession } from './lib/sessions.ts';
import { object } from './lib/validate.ts';
import { appointmentRoutes } from './routes/appointments.ts';
import { authRoutes } from './routes/auth.ts';
import { callRoutes } from './routes/calls.ts';
import { chartRoutes } from './routes/charts.ts';
import { dataRoutes } from './routes/data.ts';
import { documentRoutes } from './routes/documents.ts';
import { patientRoutes } from './routes/patients.ts';
import { userRoutes } from './routes/users.ts';

const DEFAULT_BODY_LIMIT = 256 * 1024;

export interface App {
  /** Returns false when the request is not for the API. */
  handle(req: IncomingMessage, res: ServerResponse): boolean;
  db: Db;
  close(): Promise<void>;
}

export async function createApp(config: Config = loadConfig()): Promise<App> {
  // Render allows 15 minutes for a first healthy response and keeps the old version serving meanwhile
  const waitMs = config.production ? 10 * 60_000 : undefined;
  const db = await openDatabase({ url: config.databaseUrl, dir: config.dataDir, waitMs });
  const live = new Live();

  const calls = createSignalling({
    ipHeader: config.ipHeader,
    async authorizeDoctor(req, room) {
      const session = await findSession(db, readSessionCookie(req, isSecure(req, config.production)));
      if (!session) return null;
      const [owned] = await db.query(
        `SELECT 1 FROM consult_rooms r JOIN patients p ON p.id = r.patient_id
         WHERE r.id = $1 AND r.doctor_id = $2 AND r.ended_at IS NULL AND r.expires_at > now()
           AND ($3::boolean OR p.doctor_id = $2)`,
        [room, session.user.id, session.user.role === 'Administrator']
      );
      return owned ? (res) => live.watch(res, session) : null;
    }
  });

  const services: Services = { db, config, live, calls };
  const writes = new RateLimit(600, 60_000);
  const routes: Route[] = [
    ...authRoutes(),
    ...userRoutes,
    ...patientRoutes,
    ...chartRoutes,
    ...documentRoutes,
    ...appointmentRoutes,
    ...callRoutes(),
    ...dataRoutes()
  ];
  const table = routes.map((route) => ({ route, parts: route.path.split('/') }));

  function match(method: string, path: string) {
    const got = path.split('/');
    next: for (const { route, parts } of table) {
      if (route.method !== method || parts.length !== got.length) continue;
      const params: Record<string, string> = {};
      for (const [i, part] of parts.entries()) {
        if (part.startsWith(':')) {
          if (!/^[\w-]{1,80}$/.test(got[i])) continue next;
          params[part.slice(1)] = got[i];
        } else if (part !== got[i]) {
          continue next;
        }
      }
      return { route, params };
    }
    return null;
  }

  async function dispatch(req: IncomingMessage, res: ServerResponse) {
    let routePath = '(no route)';
    try {
      const method = req.method ?? 'GET';
      const url = new URL(req.url ?? '/', 'http://local');
      const found = match(method, url.pathname);
      if (!found) throw new HttpError(404, 'Not found');
      const { route, params } = found;
      routePath = route.path;

      if (!sameOrigin(req)) throw forbidden('Cross-site requests are not allowed');
      const changes = method !== 'GET';
      // A custom header cannot be sent cross-site without a CORS preflight, which is never granted
      if (changes && !req.headers['x-client']) throw forbidden('Missing client header');

      const ctx: Ctx = {
        ...services,
        req,
        res,
        params,
        query: url.searchParams,
        body: {},
        ip: clientIp(req, config.ipHeader),
        secure: isSecure(req, config.production),
        clientTab: String(req.headers['x-client'] ?? '').slice(0, 40)
      };
      const readBody = async () => {
        if (changes) ctx.body = object(await readJson(req, route.bodyLimit ?? DEFAULT_BODY_LIMIT));
      };

      let result: unknown;
      if (route.access === 'public') {
        await readBody();
        result = await route.handle(ctx);
      } else {
        // Login and role are checked before the body is read
        const session = await findSession(db, readSessionCookie(req, ctx.secure));
        if (!session) throw new HttpError(401, 'Please sign in', 'signed_out');
        // Tabs share a cookie: a tab left open by someone else must not act as this person
        const expected = req.headers['x-user'];
        if (expected && expected !== session.user.id)
          throw new HttpError(409, 'Someone else signed in from another tab. Reload the page.', 'user_changed');
        if (route.access === 'admin') requireAdmin(session.user);
        if (changes) writes.take(session.user.id);
        live.touch(session.id);
        await readBody();
        const authed: AuthedCtx = Object.assign(ctx, { session, user: session.user });
        result = await route.handle(authed);
      }
      if (result !== undefined) sendJson(res, 200, result);
    } catch (e) {
      if (res.headersSent) {
        console.error(`${req.method} ${routePath} stopped mid-response: ${(e as Error).message}`);
        res.destroy();
      } else if (e instanceof HttpError) {
        if (!req.complete) {
          // Finish off the unread body, then drop the connection
          res.setHeader('Connection', 'close');
          req.resume();
        }
        sendJson(res, e.status, { error: e.message, code: e.code || undefined, details: e.details });
      } else {
        const err = e as Error & { code?: string };
        // Route pattern and error only: never the body, which may hold patient data
        console.error(`${req.method} ${routePath} failed: ${err.code ?? ''} ${err.message}`);
        sendJson(res, 500, { error: 'Something went wrong on the server. Please try again.' });
      }
    }
  }

  return {
    db,
    handle(req, res) {
      if (!req.url?.startsWith('/api/')) return false;
      if (calls.handle(req, res)) return true;
      void dispatch(req, res);
      return true;
    },
    async close() {
      live.close();
      calls.shutdown();
      await db.close();
    }
  };
}
