/** Initial load, live updates, notifications, log, export and sample data. */
import type { AppSnapshot } from '../../src/types';
import type { Db } from '../db/index.ts';
import { isAdmin, log, patientFor, type AuthedCtx, type Route } from '../lib/context.ts';
import { badRequest, HttpError, RateLimit } from '../lib/http.ts';
import { createBackup } from '../lib/backup.ts';
import { verifyPassword } from '../lib/security.ts';
import {
  DOCUMENT_SELECT,
  toAccount,
  toActivity,
  toAppointment,
  toChart,
  toDoctor,
  toImaging,
  toNotification,
  toPatient,
  toReport
} from '../lib/records.ts';
import type { User } from '../../src/types';
import * as v from '../lib/validate.ts';
import { loadSamples, removeSamples } from '../seed/index.ts';

const ACTIVITY_LIMIT = 300;

/** Everything this person is allowed to see, and nothing else. */
async function snapshot(db: Db, user: User): Promise<AppSnapshot> {
  const admin = isAdmin(user);
  const params = admin ? [] : [user.id];
  const mine = admin ? '' : 'WHERE patient_id IN (SELECT id FROM patients WHERE doctor_id = $1)';

  const [patients, charts, documents, appointments, activities, notifications, drafts, people] = await Promise.all([
    db.query(`SELECT * FROM patients ${admin ? '' : 'WHERE doctor_id = $1'} ORDER BY id`, params),
    db.query(`SELECT * FROM charts ${mine}`, params),
    db.query(`${DOCUMENT_SELECT} ${mine} ORDER BY d.created_at DESC`, params),
    db.query(`SELECT * FROM appointments ${mine} ORDER BY starts_at`, params),
    db.query(
      `SELECT * FROM activities
       ${admin ? '' : "WHERE user_id = $1 OR patient_id IN (SELECT id FROM patients WHERE doctor_id = $1)"}
       ORDER BY created_at DESC LIMIT ${ACTIVITY_LIMIT}`,
      params
    ),
    db.query(
      `SELECT * FROM notifications
       WHERE user_id = $1 AND (patient_id IS NULL OR $2::boolean OR patient_id IN (SELECT id FROM patients WHERE doctor_id = $1))
       ORDER BY created_at DESC LIMIT 100`,
      [user.id, admin]
    ),
    db.query(
      `SELECT * FROM drafts
       WHERE user_id = $1 AND ($2::boolean OR patient_id IN (SELECT id FROM patients WHERE doctor_id = $1))`,
      [user.id, admin]
    ),
    db.query('SELECT * FROM users ORDER BY created_at, name')
  ]);

  return {
    user,
    patients: patients.map(toPatient),
    charts: charts.map(toChart),
    reports: documents.filter((d) => d.kind === 'lab').map(toReport),
    imaging: documents.filter((d) => d.kind === 'imaging').map(toImaging),
    appointments: appointments.map(toAppointment),
    activities: activities.map(toActivity),
    notifications: notifications.map(toNotification),
    drafts: Object.fromEntries(drafts.filter((d) => d.kind === 'chart').map((d) => [d.patient_id, d.data])),
    recordDrafts: Object.fromEntries(drafts.filter((d) => d.kind === 'record').map((d) => [d.patient_id, d.data])),
    doctors: people.filter((p) => p.status !== 'pending').map(toDoctor),
    accounts: admin ? people.map(toAccount) : []
  };
}

export function dataRoutes(): Route[] {
  const snapshotLimit = new RateLimit(90, 60_000);
  const exportLimit = new RateLimit(10, 10 * 60_000);
  const backupLimit = new RateLimit(8, 15 * 60_000);
  let backingUp = false;

  async function load(c: AuthedCtx) {
    snapshotLimit.take(c.user.id);
    return snapshot(c.db, c.user);
  }

  async function events(c: AuthedCtx) {
    c.live.open(c.req, c.res, c.session);
    return undefined;
  }

  async function readNotifications(c: AuthedCtx) {
    const id = c.body.id === undefined ? null : v.text(c.body.id, 'Notification', { max: 60 });
    const rows = await c.db.query(
      `UPDATE notifications SET is_read = true
       WHERE user_id = $1 AND NOT is_read AND ($2::text IS NULL OR id = $2) RETURNING *`,
      [c.user.id, id]
    );
    const change = { upsert: { notifications: rows.map(toNotification) } };
    if (rows.length) c.live.publish(change, { users: [c.user.id] }, c.clientTab);
    return { change };
  }

  async function olderActivity(c: AuthedCtx) {
    const before = v.moment(c.query.get('before') ?? '', 'Time');
    const admin = isAdmin(c.user);
    const rows = await c.db.query(
      `SELECT * FROM activities WHERE created_at < $1
       ${admin ? '' : 'AND (user_id = $2 OR patient_id IN (SELECT id FROM patients WHERE doctor_id = $2))'}
       ORDER BY created_at DESC LIMIT 100`,
      admin ? [before] : [before, c.user.id]
    );
    return { activities: rows.map(toActivity) };
  }

  function attachment(c: AuthedCtx, name: string, body: object) {
    c.res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${name}"`,
      'Cache-Control': 'no-store'
    });
    c.res.end(JSON.stringify(body, null, 2));
  }

  async function exportPatient(c: AuthedCtx) {
    exportLimit.take(c.user.id);
    const row = await patientFor(c.db, c.user, c.params.id);
    const [charts, documents, appointments, revisions] = await Promise.all([
      c.db.query('SELECT * FROM charts WHERE patient_id = $1', [row.id]),
      c.db.query(`${DOCUMENT_SELECT} WHERE d.patient_id = $1`, [row.id]),
      c.db.query('SELECT * FROM appointments WHERE patient_id = $1', [row.id]),
      c.db.query('SELECT r.* FROM chart_revisions r JOIN charts h ON h.id = r.chart_id WHERE h.patient_id = $1', [row.id])
    ]);
    await log(c.db, c.user, 'access', `Exported ${row.name}'s record`, row.id);
    attachment(c, `${row.id}-record.json`, {
      exportedAt: new Date().toISOString(),
      patient: toPatient(row),
      charts: charts.map(toChart),
      chartRevisions: revisions,
      reports: documents.filter((d) => d.kind === 'lab').map(toReport),
      imaging: documents.filter((d) => d.kind === 'imaging').map(toImaging),
      appointments: appointments.map(toAppointment)
    });
    return undefined;
  }

  async function exportAll(c: AuthedCtx) {
    exportLimit.take(c.user.id);
    const data = await snapshot(c.db, c.user);
    const revisions = await c.db.query('SELECT * FROM chart_revisions');
    const activities = await c.db.query('SELECT * FROM activities ORDER BY created_at');
    await log(c.db, c.user, 'access', 'Exported all records');
    attachment(c, `medscribe-export-${new Date().toISOString().slice(0, 10)}.json`, {
      exportedAt: new Date().toISOString(),
      note: 'Records only. Uploaded files are downloaded from each patient. Passwords are never exported.',
      patients: data.patients,
      charts: data.charts,
      chartRevisions: revisions,
      reports: data.reports,
      imaging: data.imaging,
      appointments: data.appointments,
      accounts: data.accounts,
      activities: activities.map(toActivity)
    });
    return undefined;
  }

  /** Holds every record and password hash, so it asks for the administrator's password again. */
  async function backup(c: AuthedCtx) {
    backupLimit.take(c.user.id);
    const password = typeof c.body.password === 'string' ? c.body.password.slice(0, 128) : '';
    const [me] = await c.db.query('SELECT password_hash FROM users WHERE id = $1', [c.user.id]);
    if (!(await verifyPassword(password, me?.password_hash))) throw badRequest('That password is not correct');
    if (backingUp) throw new HttpError(503, 'A backup is already running. Try again in a minute.');

    backingUp = true;
    try {
      await log(c.db, c.user, 'security', 'Full backup downloaded');
      c.res.writeHead(200, {
        'Content-Type': 'application/gzip',
        'Content-Disposition': `attachment; filename="medscribe-${new Date().toISOString().slice(0, 10)}.backup.gz"`,
        'Cache-Control': 'no-store, no-transform'
      });
      c.res.flushHeaders();
      // A stalled download must not hold the database snapshot open
      c.res.setTimeout(120_000, () => c.res.destroy());
      await createBackup(c.db, c.res);
    } finally {
      backingUp = false;
    }
    return undefined;
  }

  async function system(c: AuthedCtx) {
    const [row] = await c.db.query(
      `SELECT (SELECT COALESCE(sum(size), 0)::int FROM files) AS file_bytes,
              pg_database_size(current_database())::float8 AS database_bytes,
              EXISTS (SELECT 1 FROM patients WHERE is_demo) OR EXISTS (SELECT 1 FROM users WHERE is_demo) AS samples`
    );
    let expiresAt: string | undefined;
    if (c.config.databaseLifetimeDays) {
      // Tables are created minutes after the database. A day of margin covers the gap.
      const [first] = await c.db.query('SELECT min(applied_at) AS at FROM schema_migrations');
      expiresAt = new Date(new Date(first.at).getTime() + (c.config.databaseLifetimeDays - 1) * 86_400_000).toISOString();
    }
    return {
      storage: c.db.kind,
      expiresAt,
      fileBytes: row.file_bytes,
      fileQuotaBytes: c.config.fileQuotaBytes,
      databaseBytes: row.database_bytes,
      samplesLoaded: row.samples,
      turnConfigured:
        !!c.config.cloudflareTurn || JSON.stringify(c.config.iceServers).includes('"turn')
    };
  }

  async function addSamples(c: AuthedCtx) {
    await c.db.transaction((tx) => loadSamples(tx, c.user));
    const everyone = (await c.db.query(`SELECT id FROM users WHERE status = 'active'`)).map((r) => r.id as string);
    c.live.publish({ resync: true }, { users: everyone });
    return { change: { resync: true } };
  }

  async function deleteSamples(c: AuthedCtx) {
    const { rooms, users } = await c.db.transaction((tx) => removeSamples(tx, c.user));
    rooms.forEach((id) => c.calls.close(id));
    users.forEach((id) => c.live.endUser(id));
    const everyone = (await c.db.query(`SELECT id FROM users WHERE status = 'active'`)).map((r) => r.id as string);
    c.live.publish({ resync: true }, { users: everyone });
    return { change: { resync: true } };
  }

  return [
    { method: 'GET', path: '/api/data', access: 'user', handle: load },
    { method: 'GET', path: '/api/events', access: 'user', handle: events },
    { method: 'POST', path: '/api/notifications/read', access: 'user', handle: readNotifications },
    { method: 'GET', path: '/api/activity', access: 'user', handle: olderActivity },
    { method: 'GET', path: '/api/patients/:id/export', access: 'user', handle: exportPatient },
    { method: 'GET', path: '/api/export', access: 'admin', handle: exportAll },
    { method: 'GET', path: '/api/system', access: 'admin', handle: system },
    { method: 'POST', path: '/api/backup', access: 'admin', handle: backup },
    { method: 'POST', path: '/api/samples', access: 'admin', handle: addSamples },
    { method: 'DELETE', path: '/api/samples', access: 'admin', handle: deleteSamples }
  ];
}
