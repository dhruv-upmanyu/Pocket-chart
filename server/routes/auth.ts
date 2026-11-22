/** Sign-in, sign-up, first-run setup, passwords, sessions and the user's own profile. */
import { adminIds, log, notify, sendNotices, type AuthedCtx, type Ctx, type Notice, type Route } from '../lib/context.ts';
import { badRequest, conflict, forbidden, HttpError, notFound, RateLimit, readSessionCookie, setSessionCookie } from '../lib/http.ts';
import { toAccount, toDoctor, toUser } from '../lib/records.ts';
import { hashPassword, newId, safeEqual, sha256, verifyPassword } from '../lib/security.ts';
import { createSession, describeDevice, findSession } from '../lib/sessions.ts';
import * as v from '../lib/validate.ts';
import { loadSamples } from '../seed/index.ts';

const MINUTE = 60_000;

function setupConfigured({ config }: Ctx) {
  return !config.setupNeedsCode || !!config.setupCodeHash || config.setupCode.length >= 16;
}

function setupCodeMatches({ config }: Ctx, given: string) {
  if (config.setupCodeHash && safeEqual(sha256(given), config.setupCodeHash)) return true;
  return config.setupCode.length >= 16 && safeEqual(given, config.setupCode);
}

export function authRoutes(): Route[] {
  // Per IP and account, per IP, and per account from anywhere
  const loginPair = new RateLimit(8, 15 * MINUTE);
  const loginIp = new RateLimit(300, 15 * MINUTE);
  const loginAccount = new RateLimit(40, 15 * MINUTE);
  // A whole class may share one college IP
  const signupIp = new RateLimit(40, 60 * MINUTE);
  const signupAll = new RateLimit(200, 60 * MINUTE);
  const setupIp = new RateLimit(10, 15 * MINUTE);
  const forgotIp = new RateLimit(15, 15 * MINUTE);
  const tokenIp = new RateLimit(30, 15 * MINUTE);
  const passwordUser = new RateLimit(8, 15 * MINUTE);

  async function startSession(c: Ctx, userId: string) {
    // A new token on every sign-in: whatever cookie came in is never reused
    const { token, maxAgeSeconds } = await createSession(c.db, userId, describeDevice(c.req.headers['user-agent']));
    setSessionCookie(c.res, c.secure, token, maxAgeSeconds);
  }

  async function status(c: Ctx) {
    const [{ any }] = await c.db.query('SELECT EXISTS (SELECT 1 FROM users) AS any');
    const session = any ? await findSession(c.db, readSessionCookie(c.req, c.secure)) : null;
    return {
      needsSetup: !any,
      setupNeedsCode: c.config.setupNeedsCode,
      setupConfigured: setupConfigured(c),
      user: session?.user ?? null
    };
  }

  async function setup(c: Ctx) {
    setupIp.take(c.ip);
    if (c.config.setupNeedsCode) {
      if (!setupConfigured(c))
        throw new HttpError(503, 'SETUP_CODE is not configured on the server (16 characters or more).');
      if (!setupCodeMatches(c, v.text(c.body.code, 'Setup code', { max: 200 })))
        throw forbidden('That setup code is not correct');
    }
    const email = v.email(c.body.email);
    const name = v.text(c.body.name, 'Name', { max: 80, required: true });
    const password = v.newPassword(c.body.password, email);
    const hash = await hashPassword(password);

    const admin = await c.db.transaction(async (tx) => {
      await tx.query(`SELECT pg_advisory_xact_lock(hashtext('medscribe:setup'))`);
      if ((await tx.query('SELECT 1 FROM users LIMIT 1')).length) throw conflict('Setup is already done. Sign in instead.');
      const [row] = await tx.query(
        `INSERT INTO users (id, email, name, role, status, password_hash, last_login_at)
         VALUES ($1, $2, $3, 'Administrator', 'active', $4, now()) RETURNING *`,
        [newId('usr'), email, name, hash]
      );
      const user = toUser(row);
      await log(tx, user, 'account', 'First administrator account created');
      if (c.body.samples === true) await loadSamples(tx, user);
      return user;
    });
    await startSession(c, admin.id);
    return { user: admin };
  }

  async function login(c: Ctx) {
    const email = v.text(c.body.email, 'Email', { max: 254, required: true }).toLowerCase();
    const password = typeof c.body.password === 'string' ? c.body.password : '';
    if (!password || password.length > 128) throw badRequest('Enter your password');

    const pair = `${c.ip}|${email}`;
    loginPair.check(pair);
    loginIp.check(c.ip);
    loginAccount.check(email);
    // Counted before hashing, so parallel guesses cannot slip past the limit
    loginPair.add(pair);
    loginIp.add(c.ip);
    loginAccount.add(email);

    const [row] = await c.db.query('SELECT * FROM users WHERE email = $1', [email]);
    const ok = await verifyPassword(password, row?.password_hash);
    if (!row || !ok) {
      if (row) await log(c.db, { id: row.id, name: row.name }, 'security', 'Failed sign-in attempt');
      throw new HttpError(401, 'Wrong email or password', 'bad_login');
    }
    // The account's state is revealed only to someone who knows its password
    if (row.status === 'pending')
      throw new HttpError(403, 'Your account is waiting for an administrator to approve it.', 'pending');
    if (row.status !== 'active')
      throw new HttpError(403, 'This account is disabled. Contact your administrator.', 'disabled');

    loginPair.clear(pair);
    loginAccount.clear(email);
    await c.db.query('UPDATE users SET last_login_at = now() WHERE id = $1', [row.id]);
    await startSession(c, row.id);
    const user = toUser(row);
    await log(c.db, user, 'security', 'Signed in');
    return { user };
  }

  async function register(c: Ctx) {
    signupIp.take(c.ip);
    signupAll.take('all');
    const email = v.email(c.body.email);
    const name = v.text(c.body.name, 'Name', { max: 80, required: true });
    const department = v.text(c.body.department, 'Department', { max: 80 });
    const specialty = v.text(c.body.specialty, 'Specialty', { max: 80 });
    const hash = await hashPassword(v.newPassword(c.body.password, email));

    const result = await c.db.transaction(async (tx) => {
      // The role is never taken from the request
      const [row] = await tx.query(
        `INSERT INTO users (id, email, name, role, status, password_hash, department, specialty)
         SELECT $1, $2, $3, 'Doctor', 'pending', $4, $5, $6
         WHERE EXISTS (SELECT 1 FROM users)
         ON CONFLICT (email) DO NOTHING RETURNING *`,
        [newId('usr'), email, name, hash, department, specialty]
      );
      if (!row) return null; // same answer either way, so emails cannot be probed
      const notices = await notify(tx, await adminIds(tx), row.id, 'account', `${name} (${email}) asked for an account`);
      return { row, notices };
    });
    if (result) {
      c.live.publish({ upsert: { accounts: [toAccount(result.row)] } }, { admins: true });
      sendNotices(c.live, result.notices);
    }
    return { ok: true };
  }

  async function forgot(c: Ctx) {
    forgotIp.take(c.ip);
    const email = v.email(c.body.email);
    const [row] = await c.db.query(`SELECT id, name FROM users WHERE email = $1 AND status = 'active'`, [email]);
    if (row) {
      const message = `${row.name} (${email}) asked for a password reset`;
      const recent = await c.db.query(
        `SELECT 1 FROM notifications WHERE message = $1 AND created_at > now() - interval '6 hours' LIMIT 1`,
        [message]
      );
      if (!recent.length) {
        const notices: Notice[] = await notify(c.db, await adminIds(c.db), '', 'account', message);
        sendNotices(c.live, notices);
      }
    }
    return { ok: true };
  }

  async function checkToken(c: Ctx) {
    tokenIp.take(c.ip);
    const token = v.text(c.body.token, 'Link', { max: 100, required: true });
    const [row] = await c.db.query(
      `SELECT u.name, u.email FROM password_tokens t JOIN users u ON u.id = t.user_id
       WHERE t.token_hash = $1 AND t.expires_at > now() AND u.status = 'active'`,
      [sha256(token)]
    );
    if (!row) throw new HttpError(404, 'This link has expired or was already used. Ask your administrator for a new one.');
    return { name: row.name, email: row.email };
  }

  async function reset(c: Ctx) {
    tokenIp.take(c.ip);
    const hashed = sha256(v.text(c.body.token, 'Link', { max: 100, required: true }));
    const [found] = await c.db.query(
      `SELECT u.* FROM password_tokens t JOIN users u ON u.id = t.user_id
       WHERE t.token_hash = $1 AND t.expires_at > now() AND u.status = 'active'`,
      [hashed]
    );
    if (!found) throw new HttpError(404, 'This link has expired or was already used. Ask your administrator for a new one.');
    const hash = await hashPassword(v.newPassword(c.body.password, found.email));

    await c.db.transaction(async (tx) => {
      const used = await tx.query('DELETE FROM password_tokens WHERE token_hash = $1 RETURNING user_id', [hashed]);
      if (!used.length) throw new HttpError(404, 'This link was already used.');
      await tx.query('UPDATE users SET password_hash = $2 WHERE id = $1', [found.id, hash]);
      await tx.query('DELETE FROM password_tokens WHERE user_id = $1', [found.id]);
      await tx.query('DELETE FROM sessions WHERE user_id = $1', [found.id]);
      await log(tx, { id: found.id, name: found.name }, 'security', 'Password set with a one-time link');
    });
    c.live.endUser(found.id);
    loginAccount.clear(found.email);
    loginPair.clear(`${c.ip}|${found.email}`);
    return { ok: true, email: found.email };
  }

  async function logout(c: Ctx) {
    const session = await findSession(c.db, readSessionCookie(c.req, c.secure));
    if (session) {
      await c.db.query('DELETE FROM sessions WHERE id = $1', [session.id]);
      await log(c.db, session.user, 'security', 'Signed out');
      c.live.endSession(session.id);
    }
    setSessionCookie(c.res, c.secure, '', 0);
    return { ok: true };
  }

  async function changePassword(c: AuthedCtx) {
    passwordUser.take(c.user.id);
    const current = typeof c.body.current === 'string' ? c.body.current.slice(0, 128) : '';
    const [row] = await c.db.query('SELECT password_hash FROM users WHERE id = $1', [c.user.id]);
    if (!(await verifyPassword(current, row?.password_hash))) throw badRequest('Your current password is not correct');
    const next = v.newPassword(c.body.password, c.user.email);
    if (next === current) throw badRequest('Choose a password you are not using now');
    const hash = await hashPassword(next);
    await c.db.transaction(async (tx) => {
      await tx.query('UPDATE users SET password_hash = $2 WHERE id = $1', [c.user.id, hash]);
      await tx.query('DELETE FROM sessions WHERE user_id = $1 AND id <> $2', [c.user.id, c.session.id]);
      await tx.query('DELETE FROM password_tokens WHERE user_id = $1', [c.user.id]);
      await log(tx, c.user, 'security', 'Password changed');
    });
    c.live.endUser(c.user.id, c.session.id);
    passwordUser.clear(c.user.id);
    return { ok: true };
  }

  async function updateProfile(c: AuthedCtx) {
    const years = c.body.yearsOfExperience;
    const [row] = await c.db.query(
      `UPDATE users SET name = $2, department = $3, specialty = $4, qualification = $5, experience = $6
       WHERE id = $1 RETURNING *`,
      [
        c.user.id,
        v.text(c.body.name, 'Name', { max: 80, required: true }),
        v.text(c.body.department, 'Department', { max: 80 }),
        v.text(c.body.specialty, 'Specialty', { max: 80 }),
        v.text(c.body.qualification, 'Qualification', { max: 80 }),
        years === undefined || years === null ? null : v.integer(years, 'Years of experience', 0, 80)
      ]
    );
    c.live.publish({ upsert: { accounts: [toAccount(row)] } }, { admins: true });
    const doctors = { upsert: { doctors: [toDoctor(row)] } };
    const everyone = (await c.db.query(`SELECT id FROM users WHERE status = 'active'`)).map((r) => r.id as string);
    c.live.publish(doctors, { users: everyone });
    return { user: toUser(row) };
  }

  async function listSessions(c: AuthedCtx) {
    const rows = await c.db.query(
      `SELECT id, device, created_at, seen_at FROM sessions
       WHERE user_id = $1 AND expires_at > now() AND seen_at > now() - interval '4 hours'
       ORDER BY seen_at DESC`,
      [c.user.id]
    );
    return {
      sessions: rows.map((r) => ({
        id: r.id,
        device: r.device,
        createdAt: new Date(r.created_at).toISOString(),
        seenAt: new Date(r.seen_at).toISOString(),
        current: r.id === c.session.id
      }))
    };
  }

  async function endSession(c: AuthedCtx) {
    const gone = await c.db.query('DELETE FROM sessions WHERE id = $1 AND user_id = $2 RETURNING id', [c.params.id, c.user.id]);
    if (!gone.length) throw notFound('Session');
    c.live.endSession(c.params.id);
    return { ok: true };
  }

  return [
    { method: 'GET', path: '/api/auth/status', access: 'public', handle: status },
    { method: 'POST', path: '/api/auth/setup', access: 'public', handle: setup },
    { method: 'POST', path: '/api/auth/login', access: 'public', handle: login },
    { method: 'POST', path: '/api/auth/register', access: 'public', handle: register },
    { method: 'POST', path: '/api/auth/forgot', access: 'public', handle: forgot },
    { method: 'POST', path: '/api/auth/token', access: 'public', handle: checkToken },
    { method: 'POST', path: '/api/auth/reset', access: 'public', handle: reset },
    { method: 'POST', path: '/api/auth/logout', access: 'public', handle: logout },
    { method: 'POST', path: '/api/auth/password', access: 'user', handle: changePassword },
    { method: 'PATCH', path: '/api/auth/profile', access: 'user', handle: updateProfile },
    { method: 'GET', path: '/api/auth/sessions', access: 'user', handle: listSessions },
    { method: 'DELETE', path: '/api/auth/sessions/:id', access: 'user', handle: endSession }
  ];
}
