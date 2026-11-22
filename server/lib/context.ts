/** What every route receives, and the permission rules they share. */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ActivityItem, ActivityType, DataChange, Notification, User } from '../../src/types';
import type { Config } from '../config.ts';
import type { Signalling } from '../consultation.ts';
import type { Db, Queryable, Row } from '../db/index.ts';
import { forbidden, notFound } from './http.ts';
import type { Audience, Live } from './live.ts';
import { toActivity, toNotification } from './records.ts';
import { newId } from './security.ts';
import type { Session } from './sessions.ts';
import type { Body } from './validate.ts';

export interface Services {
  db: Db;
  config: Config;
  live: Live;
  calls: Signalling;
}

export interface Ctx extends Services {
  req: IncomingMessage;
  res: ServerResponse;
  params: Record<string, string>;
  query: URLSearchParams;
  body: Body;
  ip: string;
  secure: boolean;
  /** Identifies the browser tab that made the request */
  clientTab: string;
}

export interface AuthedCtx extends Ctx {
  session: Session;
  user: User;
}

/** `public` needs no login. Everything else is refused before the handler runs. */
export type Route =
  | { method: string; path: string; access: 'public'; bodyLimit?: number; handle: (c: Ctx) => Promise<unknown> }
  | { method: string; path: string; access: 'user' | 'admin'; bodyLimit?: number; handle: (c: AuthedCtx) => Promise<unknown> };

export const isAdmin = (user: User) => user.role === 'Administrator';

export function requireAdmin(user: User) {
  if (!isAdmin(user)) throw forbidden('Only an administrator can do that');
}

/**
 * The central rule: administrators see every patient, doctors only their own.
 * A patient someone may not see is reported as "not found", so ids cannot be probed.
 */
export async function patientFor(q: Queryable, user: User, id: string, { lock = false } = {}): Promise<Row> {
  const [row] = await q.query(`SELECT * FROM patients WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [id]);
  if (!row || (!isAdmin(user) && row.doctor_id !== user.id)) throw notFound('Patient');
  return row;
}

export const careTeam = (patient: Row): Audience => ({ admins: true, users: [patient.doctor_id] });

/** Adds to a patient's "last updated" and returns the new row. */
export async function touchPatient(q: Queryable, id: string): Promise<Row> {
  return (await q.query('UPDATE patients SET updated_at = now() WHERE id = $1 RETURNING *', [id]))[0];
}

export async function log(
  q: Queryable,
  user: Pick<User, 'id' | 'name'> | null,
  type: ActivityType,
  description: string,
  patientId?: string
): Promise<ActivityItem> {
  const [row] = await q.query(
    `INSERT INTO activities (id, type, description, user_id, user_name, patient_id)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [newId('act'), type, description.slice(0, 500), user?.id ?? '', user?.name ?? 'System', patientId ?? null]
  );
  return toActivity(row);
}

export type Notice = { userId: string; notification: Notification };

/** Notifies these people, leaving out whoever caused it. */
export async function notify(
  q: Queryable,
  userIds: (string | null | undefined)[],
  actorId: string,
  type: Notification['type'],
  message: string,
  patientId?: string
): Promise<Notice[]> {
  const out: Notice[] = [];
  for (const userId of new Set(userIds)) {
    if (!userId || userId === actorId) continue;
    const [row] = await q.query(
      `INSERT INTO notifications (id, user_id, type, message, patient_id)
       SELECT $1, id, $3, $4, $5 FROM users WHERE id = $2 AND status = 'active' RETURNING *`,
      [newId('ntf'), userId, type, message, patientId ?? null]
    );
    if (row) out.push({ userId, notification: toNotification(row) });
  }
  return out;
}

export async function adminIds(q: Queryable): Promise<string[]> {
  return (await q.query(`SELECT id FROM users WHERE role = 'Administrator' AND status = 'active'`)).map((r) => r.id);
}

export function sendNotices(live: Live, notices: Notice[]) {
  for (const { userId, notification } of notices)
    live.publish({ upsert: { notifications: [notification] } }, { users: [userId] });
}

/** Sends a committed change to everyone who may see it, and returns it to the caller. */
export function commit(c: AuthedCtx, change: DataChange, audience: Audience, notices: Notice[] = []): DataChange {
  c.live.publish(change, { admins: audience.admins, users: [c.user.id, ...(audience.users ?? [])] }, c.clientTab);
  sendNotices(c.live, notices);
  return change;
}
