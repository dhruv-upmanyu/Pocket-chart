/**
 * For when every administrator is locked out: prints a one-time password link.
 *
 *   local database (stop the dev server first):  npm run admin:reset -- admin@example.com
 *   hosted database:  set DATABASE_URL in the terminal, then run the same command
 */
import { loadConfig } from '../server/config.ts';
import { openDatabase } from '../server/db/index.ts';
import { log } from '../server/lib/context.ts';
import { createPasswordLink } from '../server/routes/users.ts';

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) throw new Error('Usage: npm run admin:reset -- admin@example.com');

  const config = loadConfig();
  const db = await openDatabase({ url: config.databaseUrl, dir: config.dataDir });
  try {
    const [user] = await db.query(`SELECT id, name FROM users WHERE email = $1 AND status = 'active'`, [email]);
    if (!user) throw new Error('No active account has that email.');
    const path = await createPasswordLink(db, user.id);
    await log(db, null, 'security', `One-time password link created from the command line for ${user.name}`);
    console.log(`Open this path on the site. It works once, for 24 hours:\n\n  ${path}\n`);
  } finally {
    await db.close();
  }
}

main().catch((e: Error) => {
  console.error(e.message);
  process.exitCode = 1;
});
