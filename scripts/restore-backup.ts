/**
 * Loads a full backup into a new, empty database, for moving to another host.
 *
 *   set DATABASE_URL to the new database, then: npm run backup:restore -- file.backup.gz
 *   without DATABASE_URL it restores into the empty local database (stop the dev server first)
 */
import { createReadStream, existsSync } from 'node:fs';
import { loadConfig } from '../server/config.ts';
import { openDatabase } from '../server/db/index.ts';
import { restoreBackup } from '../server/lib/backup.ts';

async function main() {
  const file = process.argv[2];
  if (!file || !existsSync(file)) throw new Error('Usage: npm run backup:restore -- path/to/file.backup.gz');

  const config = loadConfig();
  const db = await openDatabase({ url: config.databaseUrl, dir: config.dataDir });
  try {
    const counts = await restoreBackup(db, createReadStream(file));
    console.log('Restored:', Object.entries(counts).map(([table, n]) => `${n} ${table}`).join(', '));
    console.log('Everyone signs in again with their existing password.');
  } finally {
    await db.close();
  }
}

main().catch((e: Error) => {
  console.error(e.message);
  process.exitCode = 1;
});
