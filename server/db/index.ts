/**
 * Postgres behind one small interface.
 *   Hosted: DATABASE_URL (Neon or any Postgres)
 *   Local:  PGlite, an embedded Postgres stored in .data/
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { MIGRATIONS } from './schema.ts';

// Rows are shaped by mappers in records.ts
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;

export interface Queryable {
  query(sql: string, params?: unknown[]): Promise<Row[]>;
  /** Several statements, no parameters */
  exec(sql: string): Promise<void>;
}

export interface Db extends Queryable {
  kind: 'postgres' | 'local';
  /** Inside `work` use only `tx`: the local database has a single connection. */
  transaction<T>(work: (tx: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

async function connectPostgres(url: string): Promise<Db> {
  const { default: pg } = await import('pg');
  // Spell out what pg does with "require" anyway: verify the certificate and host name
  const connectionString = url.replace(/sslmode=(?:require|prefer|verify-ca)\b/, 'sslmode=verify-full');
  const pool = new pg.Pool({
    connectionString,
    max: 6,
    // Idle connections are released so a serverless database can go to sleep
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 20_000
  });
  // Without a listener, a dropped idle connection would crash the process
  pool.on('error', (e: Error) => console.error('database connection dropped:', e.message));

  return {
    kind: 'postgres',
    query: async (sql, params = []) => (await pool.query(sql, params)).rows,
    exec: async (sql) => {
      await pool.query(sql);
    },
    async transaction(work) {
      const client = await pool.connect();
      let broken: Error | undefined;
      // A checked-out client has no pool listener: a dropped connection would end the process
      const onDrop = (e: Error) => {
        broken = e;
      };
      client.on('error', onDrop);
      try {
        await client.query('BEGIN');
        const result = await work({
          query: async (sql, params = []) => (await client.query(sql, params)).rows,
          exec: async (sql) => {
            await client.query(sql);
          }
        });
        await client.query('COMMIT');
        return result;
      } catch (e) {
        await client.query('ROLLBACK').catch((err: Error) => (broken = err));
        throw e;
      } finally {
        client.off('error', onDrop);
        client.release(broken);
      }
    },
    close: () => pool.end()
  };
}

/** PGlite corrupts its files if two processes open the same folder. */
function lockFolder(dir: string) {
  const file = join(dirname(dir), 'db.lock');
  mkdirSync(dirname(dir), { recursive: true });
  if (existsSync(file)) {
    const pid = Number(readFileSync(file, 'utf8'));
    let running = false;
    if (pid && pid !== process.pid) {
      try {
        process.kill(pid, 0);
        running = true;
      } catch {
        /* a stale lock from a process that has gone */
      }
    }
    if (running)
      throw new Error(`The local database is already open in process ${pid}. Stop that server first (or delete ${file}).`);
  }
  writeFileSync(file, String(process.pid));
  const unlock = () => rmSync(file, { force: true });
  process.once('exit', unlock);
  return unlock;
}

async function connectLocal(dir?: string): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  const unlock = dir ? lockFolder(dir) : undefined;
  const lite = await PGlite.create(dir);
  return {
    kind: 'local',
    query: async (sql, params = []) => (await lite.query<Row>(sql, params)).rows,
    exec: async (sql) => {
      await lite.exec(sql);
    },
    transaction: (work) =>
      lite.transaction((tx) =>
        work({
          query: async (sql, params = []) => (await tx.query<Row>(sql, params)).rows,
          exec: async (sql) => {
            await tx.exec(sql);
          }
        })
      ),
    async close() {
      await lite.close();
      unlock?.();
    }
  };
}

async function migrate(db: Db) {
  await db.transaction(async (tx) => {
    // During a deploy the old and new instance overlap
    await tx.query(`SELECT pg_advisory_xact_lock(hashtext('medscribe:migrate'))`);
    await tx.exec(
      'CREATE TABLE IF NOT EXISTS schema_migrations (id integer PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())'
    );
    const done = new Set((await tx.query('SELECT id FROM schema_migrations')).map((r) => r.id));
    for (const m of MIGRATIONS) {
      if (done.has(m.id)) continue;
      await tx.exec(m.sql);
      await tx.query('INSERT INTO schema_migrations (id, name) VALUES ($1, $2)', [m.id, m.name]);
      console.log(`database migration ${m.id} applied: ${m.name}`);
    }
  });
}

export interface DbOptions {
  url?: string;
  /** Folder for the local database. Omit for in-memory (tests). */
  dir?: string;
  /** How long to keep trying to connect. A database created by the same deploy can take minutes to appear. */
  waitMs?: number;
}

export async function openDatabase({ url, dir, waitMs = 15_000 }: DbOptions): Promise<Db> {
  const db = url ? await connectPostgres(url) : await connectLocal(dir);
  const giveUpAt = Date.now() + waitMs;
  for (let attempt = 1; ; attempt++) {
    try {
      await migrate(db);
      return db;
    } catch (e) {
      const code = String((e as { code?: string }).code ?? '');
      const message = (e as Error).message;
      // A sleeping database can need a few seconds. Anything else is a real error.
      const transient =
        /^(?:ECONN|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|57P03|57P01|3D000|28P01|08)/.test(code) ||
        /timeout|terminated unexpectedly/i.test(message);
      if (!transient || Date.now() >= giveUpAt) {
        await db.close().catch(() => undefined);
        throw e;
      }
      console.error(`database not ready (attempt ${attempt}): ${code || message}`); // not the host name
      await new Promise((resolve) => setTimeout(resolve, Math.min(10_000, attempt * 1500)));
    }
  }
}
