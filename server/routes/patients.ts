/** Patients: register, edit, transfer, archive, delete. */
import type { ChartStatus } from '../../src/types';
import type { Queryable } from '../db/index.ts';
import { careTeam, commit, isAdmin, log, notify, patientFor, requireAdmin, type AuthedCtx, type Route } from '../lib/context.ts';
import { badRequest, stale } from '../lib/http.ts';
import { toPatient } from '../lib/records.ts';
import * as v from '../lib/validate.ts';

const STATUSES: readonly ChartStatus[] = ['Active', 'Review Needed', 'Archived'];
const GENDERS = ['Female', 'Male', 'Other'] as const;
const BLOOD = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown'] as const;

async function assignableDoctor(q: Queryable, id: string) {
  const [row] = await q.query(`SELECT * FROM users WHERE id = $1 AND role = 'Doctor' AND status = 'active'`, [id]);
  if (!row) throw badRequest('Choose an active doctor');
  return row;
}

async function create(c: AuthedCtx) {
  const name = v.text(c.body.name, 'Name', { max: 100, required: true });
  const dob = v.birthDate(c.body.dob);
  const gender = v.oneOf(c.body.gender, GENDERS, 'gender');
  const blood = v.oneOf(c.body.bloodType, BLOOD, 'blood type');
  const phone = v.text(c.body.phone, 'Phone', { max: 30 });
  const email = v.email(c.body.email, false);
  const emergency = v.text(c.body.emergencyContact, 'Emergency contact', { max: 120 });
  // A doctor can only register patients for themself
  const requested = isAdmin(c.user) ? v.text(c.body.assignedDoctorId, 'Doctor', { max: 60 }) : c.user.id;

  const result = await c.db.transaction(async (tx) => {
    const doctor = requested ? await assignableDoctor(tx, requested) : null;
    const [{ n }] = await tx.query(`SELECT nextval('patient_number')::text AS n`);
    const [row] = await tx.query(
      `INSERT INTO patients (id, name, dob, gender, blood_type, department, status, doctor_id, phone, email, emergency_contact)
       VALUES ($1, $2, $3, $4, $5, $6, 'Active', $7, $8, $9, $10) RETURNING *`,
      [`P-${n}`, name, dob, gender, blood, doctor?.department ?? '', doctor?.id ?? null, phone, email, emergency]
    );
    const activity = await log(tx, c.user, 'patient_updated', `${name} registered`, row.id);
    const notices = await notify(tx, [doctor?.id], c.user.id, 'assignment', `New patient ${name} (${row.id}) has been assigned to you`, row.id);
    return { row, activity, notices };
  });

  return {
    id: result.row.id,
    change: commit(
      c,
      { upsert: { patients: [toPatient(result.row)], activities: [result.activity] } },
      careTeam(result.row),
      result.notices
    )
  };
}

async function update(c: AuthedCtx) {
  const b = c.body;
  const result = await c.db.transaction(async (tx) => {
    const before = await patientFor(tx, c.user, c.params.id, { lock: true });
    if (b.version !== undefined && b.version !== before.version) throw stale();

    const has = (key: string) => b[key] !== undefined;
    const name = has('name') ? v.text(b.name, 'Name', { max: 100, required: true }) : before.name;
    const dob = has('dob') ? v.birthDate(b.dob) : before.dob;
    const gender = has('gender') ? v.oneOf(b.gender, GENDERS, 'gender') : before.gender;
    const blood = has('bloodType') ? v.oneOf(b.bloodType, BLOOD, 'blood type') : before.blood_type;
    const status = has('status') ? v.oneOf(b.status, STATUSES, 'status') : before.status;
    const phone = has('phone') ? v.text(b.phone, 'Phone', { max: 30 }) : before.phone;
    const email = has('email') ? v.email(b.email, false) : before.email;
    const emergency = has('emergencyContact')
      ? v.text(b.emergencyContact, 'Emergency contact', { max: 120 })
      : before.emergency_contact;

    let doctorId: string | null = before.doctor_id;
    let department: string = before.department;
    let doctorName = '';
    if (has('assignedDoctorId') && b.assignedDoctorId !== (before.doctor_id ?? '')) {
      const doctor = await assignableDoctor(tx, v.text(b.assignedDoctorId, 'Doctor', { max: 60, required: true }));
      doctorId = doctor.id;
      department = doctor.department;
      doctorName = doctor.name;
    }

    const [row] = await tx.query(
      `UPDATE patients SET name = $2, dob = $3, gender = $4, blood_type = $5, status = $6, phone = $7, email = $8,
         emergency_contact = $9, doctor_id = $10, department = $11, version = version + 1, updated_at = now()
       WHERE id = $1 RETURNING *`,
      [before.id, name, dob, gender, blood, status, phone, email, emergency, doctorId, department]
    );

    const moved = doctorId !== before.doctor_id;
    let rooms: { id: string }[] = [];
    if (moved) {
      await tx.query(
        `UPDATE appointments SET doctor_id = $2, version = version + 1
         WHERE patient_id = $1 AND status = 'Scheduled' AND starts_at > now()`,
        [row.id, doctorId]
      );
      rooms = (await tx.query(
        'UPDATE consult_rooms SET ended_at = now() WHERE patient_id = $1 AND ended_at IS NULL RETURNING id',
        [row.id]
      )) as { id: string }[];
    }

    const what = moved
      ? `${name} moved to ${doctorName}`
      : status !== before.status
        ? status === 'Archived'
          ? `${name} archived`
          : before.status === 'Archived'
            ? `${name} restored`
            : `${name} marked ${status}`
        : `${name}'s details updated`;
    const activity = await log(tx, c.user, 'patient_updated', what, row.id);
    const notices = moved
      ? await notify(tx, [doctorId], c.user.id, 'assignment', `${name} (${row.id}) has been assigned to you`, row.id)
      : [];
    return { row, before, activity, notices, moved, rooms };
  });

  const { row, before, moved } = result;
  const change = commit(c, { upsert: { patients: [toPatient(row)], activities: [result.activity] } }, careTeam(row), result.notices);
  if (!moved) return { change };

  // Who may see the whole record has changed, so both doctors reload what they can see
  result.rooms.forEach((r) => c.calls.close(r.id));
  c.live.publish({ removePatient: row.id }, { users: [before.doctor_id] });
  c.live.publish({ resync: true }, { admins: true, users: [row.doctor_id] });
  const lostAccess = !isAdmin(c.user) && row.doctor_id !== c.user.id;
  return { change: lostAccess ? { removePatient: row.id } : change };
}

async function remove(c: AuthedCtx) {
  requireAdmin(c.user);
  const { row, rooms, activity } = await c.db.transaction(async (tx) => {
    const patient = await patientFor(tx, c.user, c.params.id, { lock: true });
    if (v.text(c.body.confirm, 'Confirmation', { max: 100 }) !== patient.id)
      throw badRequest(`Type ${patient.id} to confirm`);
    const open = await tx.query('SELECT id FROM consult_rooms WHERE patient_id = $1 AND ended_at IS NULL', [patient.id]);
    await tx.query('DELETE FROM patients WHERE id = $1', [patient.id]);
    const entry = await log(tx, c.user, 'patient_updated', `${patient.name} and their records permanently deleted`, patient.id);
    return { row: patient, rooms: open, activity: entry };
  });
  rooms.forEach((r) => c.calls.close(r.id));
  c.live.publish({ upsert: { activities: [activity] } }, { admins: true });
  return { change: commit(c, { removePatient: row.id }, careTeam(row)) };
}

/** Opening a record is logged, once per person per half hour. */
async function viewed(c: AuthedCtx) {
  const patient = await patientFor(c.db, c.user, c.params.id);
  const recent = await c.db.query(
    `SELECT 1 FROM activities WHERE user_id = $1 AND patient_id = $2 AND type = 'access'
       AND created_at > now() - interval '30 minutes' LIMIT 1`,
    [c.user.id, patient.id]
  );
  if (!recent.length) await log(c.db, c.user, 'access', `Opened ${patient.name}'s record`, patient.id);
  return { ok: true };
}

export const patientRoutes: Route[] = [
  { method: 'POST', path: '/api/patients', access: 'user', handle: create },
  { method: 'PATCH', path: '/api/patients/:id', access: 'user', handle: update },
  { method: 'DELETE', path: '/api/patients/:id', access: 'admin', handle: remove },
  { method: 'POST', path: '/api/patients/:id/viewed', access: 'user', handle: viewed }
];
