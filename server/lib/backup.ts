/**
 * Full backup and restore. Free hosted databases expire and keep no backups of their own.
 *
 * The file is gzipped JSON lines: a header, one line per row, then row counts so a cut-off file
 * is noticed. It holds every record, uploaded file and password hash. Sessions, one-time links
 * and call rooms are left out, so a restore signs everyone out.
 */
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import type { Readable, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip, createGzip } from 'node:zlib';
import type { Db, Row } from '../db/index.ts';
import { MIGRATIONS } from '../db/schema.ts';

const FORMAT = 'medscribe-backup';
const SCHEMA = MIGRATIONS[MIGRATIONS.length - 1].id;

// Parents before children, so foreign keys hold while restoring
const TABLES = [
  'users',
  'patients',
  'files',
  'documents',
  'charts',
  'chart_revisions',
  'appointments',
  'drafts',
  'notifications',
  'activities'
] as const;
type Table = (typeof TABLES)[number];

const isTable = (name: unknown): name is Table => (TABLES as readonly unknown[]).includes(name);

/** Streamed: on a small host this takes longer than a proxy waits for a first byte. */
export async function createBackup(db: Db, out: Writable): Promise<void> {
  const gzip = createGzip({ level: 1 }); // speed matters more than size on a fraction of a CPU
  const gone = new AbortController();
  const finished = pipeline(gzip, out);
  finished.catch(() => gone.abort()); // the download was cancelled or stalled
  const write = async (line: object) => {
    gone.signal.throwIfAborted();
    if (!gzip.write(`${JSON.stringify(line)}\n`)) await once(gzip, 'drain', { signal: gone.signal });
  };

  try {
    await db.transaction(async (tx) => {
      // One moment in time, even if people keep working
      await tx.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
      const [sequence] = await tx.query('SELECT last_value::text AS value, is_called FROM patient_number');
      await write({
        format: FORMAT,
        schema: SCHEMA,
        createdAt: new Date().toISOString(),
        patientNumber: { value: sequence.value, called: sequence.is_called }
      });

      const counts: Partial<Record<Table, number>> = {};
      for (const table of TABLES) {
        counts[table] = 0;
        if (table === 'files') {
          // One at a time: together they could be more than the server's memory
          for (const { id } of await tx.query('SELECT id FROM files ORDER BY id')) {
            const [{ r }] = await tx.query('SELECT to_jsonb(t) AS r FROM files t WHERE id = $1', [id]);
            await write({ table, row: r });
            counts[table]++;
          }
        } else {
          for (const { r } of await tx.query(`SELECT to_jsonb(t) AS r FROM ${table} t`)) {
            await write({ table, row: r });
            counts[table] = (counts[table] ?? 0) + 1;
          }
        }
      }
      await write({ end: true, counts });
    });
  } catch (e) {
    gzip.destroy(e as Error); // the download fails visibly instead of looking complete
    await finished.catch(() => undefined);
    throw e;
  }

  gzip.end();
  await finished;
}

/** Into an empty database only. Everything or nothing. */
export async function restoreBackup(db: Db, input: Readable): Promise<Partial<Record<Table, number>>> {
  const gunzip = createGunzip();
  input.on('error', (e) => gunzip.destroy(e));
  const lines = createInterface({ input: input.pipe(gunzip), crlfDelay: Infinity });
  let streamError: Error | undefined;
  gunzip.on('error', (e) => {
    streamError = e;
    lines.close();
  });
  const reader = lines[Symbol.asyncIterator]();

  try {
    return await db.transaction(async (tx) => {
      for (const table of TABLES) {
        if ((await tx.query(`SELECT 1 FROM ${table} LIMIT 1`)).length)
          throw new Error(`The target database is not empty (${table}). Restore only into a new database.`);
      }

      const counts: Partial<Record<Table, number>> = Object.fromEntries(TABLES.map((t) => [t, 0]));
      let header: Row | undefined;
      let trailer: Row | undefined;
      for (let next = await reader.next(); !next.done; next = await reader.next()) {
        const line: Row = JSON.parse(next.value);
        if (!header) {
          if (line.format !== FORMAT) throw new Error('That is not a MedScribe backup file.');
          if (line.schema !== SCHEMA)
            throw new Error(`The backup has schema ${line.schema}, this code has ${SCHEMA}. Use the matching version of the code.`);
          header = line;
        } else if (line.end) {
          trailer = line;
        } else {
          const { table, row } = line;
          // The name goes into SQL, so it must be one of ours
          if (!isTable(table) || trailer) throw new Error('The backup file is damaged.');
          await tx.query(`INSERT INTO ${table} SELECT * FROM jsonb_populate_record(NULL::${table}, $1::jsonb)`, [
            JSON.stringify(row)
          ]);
          counts[table] = (counts[table] ?? 0) + 1;
        }
      }

      if (streamError || !header || !trailer) throw new Error('The backup file is incomplete.');
      for (const table of TABLES) {
        if (trailer.counts[table] !== counts[table]) throw new Error(`The backup file is incomplete (${table}).`);
      }
      await tx.query(`SELECT setval('patient_number', $1::bigint, $2::boolean)`, [
        header.patientNumber.value,
        header.patientNumber.called
      ]);
      return counts;
    });
  } finally {
    lines.close();
    input.destroy();
    gunzip.destroy();
  }
}
