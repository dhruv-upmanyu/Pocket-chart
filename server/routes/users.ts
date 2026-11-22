/** Accounts, managed by administrators. */
import type { AccountStatus, Role } from '../../src/types';
import type { Queryable, Row } from '../db/index.ts';
import { log, type AuthedCtx, type Route } from '../lib/context.ts';
import { badRequest, conflict, notFound } from '../lib/http.ts';
import { toAccount, toDoctor } from '../lib/records.ts';
import { newId, newToken, sha256 } from '../lib/security.ts';
import * as v from '../lib/validate.ts';

const LINK_HOURS = 24;
const ROLES: readonly Role[] = ['Doctor', 'Administrator'];
const STATUSES: readonly AccountStatus[] = ['pending', 'active', 'disabled'];

export async function createPasswordLink(q: Queryable, userId: string) {
  const token = newToken();
  await q.query('DELETE FROM password_tokens WHERE user_id = $1', [userId]);
  await q.query('INSERT INTO password_tokens (token_hash, user_id, expires_at) VALUES ($1, $2, $3)', [
    sha256(token),
    userId,
    new Date(Date.now() + LINK_HOURS * 3_600_000).toISOString()
  ]);
  // In the fragment, which browsers never send to servers or proxies
  return `/reset#${token}`;
}

async function announce(c: AuthedCtx, row: Row) {
  c.live.publish({ upsert: { accounts: [toAccount(row)] } }, { admins: true });
  const everyone = (await c.db.query(`SELECT id FROM users WHERE status = 'active'`)).map((r) => r.id as string);
  c.live.publish({ upsert: { doctors: [toDoctor(row)] } }, { users: everyone });
  return { upsert: { accounts: [toAccount(row)], doctors: [toDoctor(row)] } };
}

async function invite(c: AuthedCtx) {
  const email = v.email(c.body.email);
  const name = v.text(c.body.name, 'Name', { max: 80, required: true });
  const role = v.oneOf(c.body.role, ROLES, 'role');
  const department = v.text(c.body.department, 'Department', { max: 80 });
  const specialty = v.text(c.body.specialty, 'Specialty', { max: 80 });

  const { row, link } = await c.db.transaction(async (tx) => {
    const [created] = await tx.query(
      `INSERT INTO users (id, email, name, role, status, department, specialty)
       VALUES ($1, $2, $3, $4, 'active', $5, $6)
       ON CONFLICT (email) DO NOTHING RETURNING *`,
      [newId('usr'), email, name, role, department, specialty]
    );
    if (!created) throw conflict('An account with that email already exists');
    await log(tx, c.user, 'account', `${role} account created for ${name}`);
    return { row: created, link: await createPasswordLink(tx, created.id) };
  });
  return { change: await announce(c, row), link };
}

async function update(c: AuthedCtx) {
  const { id } = c.params;
  const result = await c.db.transaction(async (tx) => {
    // Serialised, so two admins cannot remove each other at the same moment
    await tx.query(`SELECT pg_advisory_xact_lock(hashtext('medscribe:admins'))`);
    const [before] = await tx.query('SELECT * FROM users WHERE id = $1 FOR UPDATE', [id]);
    if (!before) throw notFound('Account');

    const role = c.body.role === undefined ? (before.role as Role) : v.oneOf(c.body.role, ROLES, 'role');
    const status = c.body.status === undefined ? (before.status as AccountStatus) : v.oneOf(c.body.status, STATUSES, 'status');
    if (status === 'pending' && before.status !== 'pending') throw badRequest('An account cannot go back to pending');
    if (id === c.user.id && (role !== before.role || status !== before.status))
      throw conflict('Ask another administrator to change your own role or status');

    if (before.role === 'Administrator' && before.status === 'active' && (role !== 'Administrator' || status !== 'active')) {
      const [{ n }] = await tx.query(
        `SELECT count(*)::int AS n FROM users WHERE role = 'Administrator' AND status = 'active' AND id <> $1`,
        [id]
      );
      if (!n) throw conflict('There must be at least one active administrator');
    }

    const [row] = await tx.query('UPDATE users SET role = $2, status = $3 WHERE id = $1 RETURNING *', [id, role, status]);
    const accessChanged = role !== before.role || status !== before.status;
    let rooms: Row[] = [];
    if (accessChanged) {
      await tx.query('DELETE FROM sessions WHERE user_id = $1', [id]);
      if (status !== 'active') {
        await tx.query('DELETE FROM password_tokens WHERE user_id = $1', [id]);
        rooms = await tx.query('UPDATE consult_rooms SET ended_at = now() WHERE doctor_id = $1 AND ended_at IS NULL RETURNING id', [id]);
      }
      const what =
        status !== before.status
          ? status === 'active'
            ? before.status === 'pending'
              ? `approved as ${role}`
              : 're-enabled'
            : 'disabled'
          : `made ${role}`;
      await log(tx, c.user, 'account', `${row.name}'s account ${what}`);
    }
    return { row, accessChanged, rooms };
  });

  if (result.accessChanged) {
    c.live.endUser(id);
    result.rooms.forEach((r) => c.calls.close(r.id));
  }
  return { change: await announce(c, result.row) };
}

async function passwordLink(c: AuthedCtx) {
  const link = await c.db.transaction(async (tx) => {
    const [row] = await tx.query('SELECT * FROM users WHERE id = $1', [c.params.id]);
    if (!row) throw notFound('Account');
    if (row.status !== 'active') throw conflict('Activate the account first');
    await log(tx, c.user, 'security', `One-time password link created for ${row.name}`);
    return createPasswordLink(tx, row.id);
  });
  return { link };
}

async function removeRequest(c: AuthedCtx) {
  await c.db.transaction(async (tx) => {
    const [row] = await tx.query(`DELETE FROM users WHERE id = $1 AND status = 'pending' RETURNING name`, [c.params.id]);
    if (!row) throw notFound('Pending request');
    await log(tx, c.user, 'account', `${row.name}'s account request rejected`);
  });
  const change = { remove: { accounts: [c.params.id], doctors: [c.params.id] } };
  c.live.publish(change, { admins: true });
  return { change };
}

export const userRoutes: Route[] = [
  { method: 'POST', path: '/api/users', access: 'admin', handle: invite },
  { method: 'PATCH', path: '/api/users/:id', access: 'admin', handle: update },
  { method: 'POST', path: '/api/users/:id/password-link', access: 'admin', handle: passwordLink },
  { method: 'DELETE', path: '/api/users/:id', access: 'admin', handle: removeRequest }
];
