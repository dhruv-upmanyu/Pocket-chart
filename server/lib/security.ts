/** Passwords, tokens and constant-time comparison. Only Node's own crypto is used. */
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { HttpError } from './http.ts';

export const newId = (prefix: string) => `${prefix}_${randomUUID().replace(/-/g, '')}`;
export const newToken = () => randomBytes(32).toString('base64url');
export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

export function safeEqual(a: string, b: string) {
  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
}

// ---------- passwords ----------

// An OWASP-listed scrypt setting (32 MiB). The cost is stored in each hash so it can be raised later.
const COST = { N: 2 ** 15, r: 8, p: 3 };
// The free host has 512 MB and a fraction of a CPU, so only two hashes run at once
const PARALLEL = 2;
const QUEUE_LIMIT = 40;

let running = 0;
const waiting: (() => void)[] = [];

async function derive(password: string, salt: Buffer, cost: typeof COST): Promise<Buffer> {
  if (running >= PARALLEL) {
    if (waiting.length >= QUEUE_LIMIT) throw new HttpError(503, 'The server is busy. Try again in a moment.');
    await new Promise<void>((resolve) => waiting.push(resolve)); // the finishing hash hands over its slot
  } else {
    running++;
  }
  try {
    return await new Promise<Buffer>((resolve, reject) => {
      scrypt(password.normalize('NFKC'), salt, 32, { ...cost, maxmem: 128 * 1024 * 1024 }, (err, key) =>
        err ? reject(err) : resolve(key)
      );
    });
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt, COST);
  return ['scrypt', COST.N, COST.r, COST.p, salt.toString('base64'), key.toString('base64')].join('$');
}

export async function verifyPassword(password: string, stored: string | null | undefined) {
  if (!stored) {
    // Spend the same time, so response timing does not reveal which accounts exist
    await derive(password, randomBytes(16), COST);
    return false;
  }
  const [scheme, N, r, p, salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const actual = await derive(password, Buffer.from(salt, 'base64'), { N: +N, r: +r, p: +p });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
