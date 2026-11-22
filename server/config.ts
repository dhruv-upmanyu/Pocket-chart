/** Everything the server reads from the environment, in one place. */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

export interface Config {
  production: boolean;
  /** Serving other devices on the Wi-Fi (npm run share) */
  lan: boolean;
  databaseUrl?: string;
  dataDir?: string;
  /** Needed to create the first administrator. Empty is allowed only for localhost development. */
  setupCode: string;
  /** Alternative to setupCode: its SHA-256, which is safe to keep in render.yaml */
  setupCodeHash: string;
  setupNeedsCode: boolean;
  /** Header with the visitor's IP. Set only behind a proxy that overwrites it. */
  ipHeader: string;
  iceServers: object[];
  cloudflareTurn?: { keyId: string; apiToken: string };
  fileQuotaBytes: number;
  /** For free databases that stop this many days after creation */
  databaseLifetimeDays?: number;
}

function parseIceServers(value: string | undefined): object[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed;
  } catch {
    /* reported below */
  }
  console.error('ICE_SERVERS is not a JSON array, ignoring it');
  return [];
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env, { lan = false } = {}): Config {
  // Render sets RENDER=true. Local data there would vanish on every restart, so it must be refused.
  const production = env.NODE_ENV === 'production' || env.RENDER === 'true';
  const databaseUrl = env.DATABASE_URL?.trim() || undefined;

  if (production && !databaseUrl)
    throw new Error('DATABASE_URL is not set. Add your Postgres connection string in the host\'s environment settings.');
  if (databaseUrl && !/^postgres(?:ql)?:\/\//.test(databaseUrl))
    throw new Error('DATABASE_URL must start with postgresql:// (copy only the connection string, without "psql" or quotes).');

  const setupCode = env.SETUP_CODE?.trim() ?? '';
  const setupCodeHash = env.SETUP_CODE_SHA256?.trim().toLowerCase() ?? '';
  return {
    production,
    lan,
    databaseUrl,
    dataDir: databaseUrl ? undefined : resolve(ROOT, env.DATA_DIR || '.data/postgres'),
    setupCode,
    setupCodeHash: /^[a-f0-9]{64}$/.test(setupCodeHash) ? setupCodeHash : '',
    setupNeedsCode: production || lan || !!setupCode || !!setupCodeHash,
    ipHeader: (env.CLIENT_IP_HEADER ?? '').toLowerCase(),
    iceServers: parseIceServers(env.ICE_SERVERS),
    cloudflareTurn:
      env.CLOUDFLARE_TURN_KEY_ID && env.CLOUDFLARE_TURN_API_TOKEN
        ? { keyId: env.CLOUDFLARE_TURN_KEY_ID, apiToken: env.CLOUDFLARE_TURN_API_TOKEN }
        : undefined,
    // Leaves room for records inside a 1 GB free database
    fileQuotaBytes: (Number(env.FILE_QUOTA_MB) || 600) * 1024 * 1024,
    databaseLifetimeDays: Number(env.DATABASE_LIFETIME_DAYS) || undefined
  };
}
