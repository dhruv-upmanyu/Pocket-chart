/** Server-side sessions: revocable at any moment, stored only as hashes. */
import type { User } from '../../src/types';
import type { Db, Queryable } from '../db/index.ts';
import { toUser } from './records.ts';
import { newId, newToken, sha256 } from './security.ts';

const HOUR = 3_600_000;
export const IDLE_MS = 4 * HOUR;
export const MAX_AGE_MS = 24 * HOUR;
const TOUCH_MS = 5 * 60_000;

export interface Session {
  id: string;
  user: User;
  expiresAt: number;
}

export async function createSession(q: Queryable, userId: string, device: string) {
  const token = newToken();
  // Tidying here means no timer has to keep the database awake
  await q.query(`DELETE FROM sessions WHERE expires_at < now() OR seen_at < now() - interval '4 hours'`);
  await q.query(`DELETE FROM password_tokens WHERE expires_at < now()`);
  await q.query(
    'INSERT INTO sessions (token_hash, id, user_id, device, expires_at) VALUES ($1, $2, $3, $4, $5)',
    [sha256(token), newId('ses'), userId, device, new Date(Date.now() + MAX_AGE_MS).toISOString()]
  );
  return { token, maxAgeSeconds: MAX_AGE_MS / 1000 };
}

export async function findSession(db: Db, token: string): Promise<Session | null> {
  if (!/^[\w-]{43}$/.test(token)) return null;
  const hash = sha256(token);
  const [row] = await db.query(
    `SELECT u.*, s.id AS session_id, s.seen_at, s.expires_at
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND u.status = 'active'`,
    [hash]
  );
  if (!row) return null;

  const now = Date.now();
  const expiresAt = new Date(row.expires_at).getTime();
  const seenAt = new Date(row.seen_at).getTime();
  if (now > expiresAt || now - seenAt > IDLE_MS) {
    await db.query('DELETE FROM sessions WHERE token_hash = $1', [hash]);
    return null;
  }
  if (now - seenAt > TOUCH_MS) await db.query('UPDATE sessions SET seen_at = now() WHERE token_hash = $1', [hash]);
  return { id: row.session_id, user: toUser(row), expiresAt };
}

/** "Chrome on Windows", for the list of signed-in devices. */
export function describeDevice(userAgent = '') {
  const browser = /Edg\//.test(userAgent)
    ? 'Edge'
    : /Chrome\//.test(userAgent)
      ? 'Chrome'
      : /Firefox\//.test(userAgent)
        ? 'Firefox'
        : /Safari\//.test(userAgent)
          ? 'Safari'
          : 'Browser';
  const os = /Android/.test(userAgent)
    ? 'Android'
    : /iPhone|iPad/.test(userAgent)
      ? 'iOS'
      : /Windows/.test(userAgent)
        ? 'Windows'
        : /Mac OS/.test(userAgent)
          ? 'macOS'
          : /Linux/.test(userAgent)
            ? 'Linux'
            : '';
  return os ? `${browser} on ${os}` : browser;
}
