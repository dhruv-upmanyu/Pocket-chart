/** Appointments on real dates, without double-booking a doctor. */
import type { Queryable } from '../db/index.ts';
import { careTeam, commit, log, notify, patientFor, type AuthedCtx, type Route } from '../lib/context.ts';
import { conflict, notFound, stale } from '../lib/http.ts';
import { toAppointment } from '../lib/records.ts';
import { newId } from '../lib/security.ts';
import * as v from '../lib/validate.ts';

const TYPES = ['Consultation', 'Follow-up', 'Lab Review', 'Procedure'] as const;
const MODES = ['Video', 'In person'] as const;
const STATUSES = ['Scheduled', 'Completed', 'Cancelled'] as const;

function fields(b: v.Body) {
  return {
    startsAt: v.moment(b.startsAt, 'Start time'),
    minutes: v.integer(b.minutes, 'Length', 5, 480),
    type: v.oneOf(b.type, TYPES, 'appointment type'),
    mode: v.oneOf(b.mode, MODES, 'mode'),
    notes: v.text(b.notes, 'Notes', { max: 1000, multiline: true })
  };
}

async function assertFree(q: Queryable, doctorId: string | null, startsAt: string, minutes: number, exceptId = '') {
  if (!doctorId) throw conflict('Assign a doctor to this patient first');
  await q.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`medscribe:calendar:${doctorId}`]);
  const clash = await q.query(
    `SELECT id FROM appointments
     WHERE doctor_id = $1 AND status = 'Scheduled' AND id <> $4
       AND starts_at < $2::timestamptz + $3::integer * interval '1 minute'
       AND starts_at + minutes * interval '1 minute' > $2::timestamptz
     LIMIT 1`,
    [doctorId, startsAt, minutes, exceptId]
  );
  if (clash.length) throw conflict('The doctor already has an appointment at that time', 'overlap');
}

async function create(c: AuthedCtx) {
  const f = fields(c.body);
  const patientId = v.text(c.body.patientId, 'Patient', { max: 40, required: true });
  const result = await c.db.transaction(async (tx) => {
    const patient = await patientFor(tx, c.user, patientId);
    await assertFree(tx, patient.doctor_id, f.startsAt, f.minutes);
    const [row] = await tx.query(
      `INSERT INTO appointments (id, patient_id, doctor_id, starts_at, minutes, type, mode, status, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'Scheduled', $8) RETURNING *`,
      [newId('apt'), patient.id, patient.doctor_id, f.startsAt, f.minutes, f.type, f.mode, f.notes]
    );
    const activity = await log(tx, c.user, 'appointment', `${f.type} booked for ${patient.name}`, patient.id);
    const notices = await notify(tx, [patient.doctor_id], c.user.id, 'appointment', `${f.type} booked with ${patient.name}`, patient.id);
    return { row, patient, activity, notices };
  });
  return {
    change: commit(
      c,
      { upsert: { appointments: [toAppointment(result.row)], activities: [result.activity] } },
      careTeam(result.patient),
      result.notices
    )
  };
}

async function update(c: AuthedCtx) {
  const result = await c.db.transaction(async (tx) => {
    const [before] = await tx.query('SELECT * FROM appointments WHERE id = $1 FOR UPDATE', [c.params.id]);
    if (!before) throw notFound('Appointment');
    const patient = await patientFor(tx, c.user, before.patient_id);
    if (before.version !== c.body.version) throw stale();

    const current = toAppointment(before);
    const f = fields({ ...current, ...c.body });
    const status = v.oneOf(c.body.status ?? current.status, STATUSES, 'status');
    const moved = f.startsAt !== current.startsAt || f.minutes !== current.minutes;
    const doctorId = moved ? patient.doctor_id : before.doctor_id;
    if (status === 'Scheduled' && (moved || current.status !== 'Scheduled'))
      await assertFree(tx, doctorId, f.startsAt, f.minutes, before.id);

    const [row] = await tx.query(
      `UPDATE appointments SET starts_at = $2, minutes = $3, type = $4, mode = $5, notes = $6, status = $7,
         doctor_id = $8, version = version + 1
       WHERE id = $1 RETURNING *`,
      [before.id, f.startsAt, f.minutes, f.type, f.mode, f.notes, status, doctorId]
    );
    const verb = status !== current.status ? status.toLowerCase() : moved ? 'rescheduled' : 'updated';
    const activity = await log(tx, c.user, 'appointment', `${f.type} with ${patient.name} ${verb}`, patient.id);
    const notices = await notify(tx, [patient.doctor_id], c.user.id, 'appointment', `${f.type} with ${patient.name} ${verb}`, patient.id);
    return { row, patient, activity, notices };
  });
  return {
    change: commit(
      c,
      { upsert: { appointments: [toAppointment(result.row)], activities: [result.activity] } },
      careTeam(result.patient),
      result.notices
    )
  };
}

export const appointmentRoutes: Route[] = [
  { method: 'POST', path: '/api/appointments', access: 'user', handle: create },
  { method: 'PATCH', path: '/api/appointments/:id', access: 'user', handle: update }
];
