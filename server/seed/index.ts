/**
 * Optional sample data, loaded by an administrator.
 * Sample doctors have no password: they cannot sign in until an admin creates a one-time link.
 */
import { readFile } from 'node:fs/promises';
import type { User } from '../../src/types';
import type { Queryable } from '../db/index.ts';
import { log } from '../lib/context.ts';
import { conflict } from '../lib/http.ts';
import { newId } from '../lib/security.ts';
import { DOCTORS, IMAGING, PATIENTS, REPORTS, SAVED_CHARTS, VISITS } from './data.ts';

const DAY = 86_400_000;

export async function loadSamples(q: Queryable, by: User) {
  await q.query(`SELECT pg_advisory_xact_lock(hashtext('medscribe:samples'))`);
  if ((await q.query('SELECT 1 FROM patients WHERE is_demo LIMIT 1')).length) throw conflict('Sample data is already loaded');

  const doctorIds = new Map<string, string>();
  for (const d of DOCTORS) {
    const email = `${d.name.replace(/^Dr\.\s*/, '').toLowerCase().replace(/\s+/g, '.')}@demo.example.com`;
    const [row] = await q.query(
      `INSERT INTO users (id, email, name, role, status, department, specialty, qualification, experience, is_demo)
       VALUES ($1, $2, $3, 'Doctor', 'active', $4, $5, $6, $7, true)
       ON CONFLICT (email) DO UPDATE SET is_demo = users.is_demo RETURNING id`,
      [newId('usr'), email, d.name, d.department, d.specialty, d.qualification ?? '', d.yearsOfExperience ?? null]
    );
    doctorIds.set(d.id, row.id);
  }

  for (const p of PATIENTS) {
    await q.query(
      `INSERT INTO patients (id, name, dob, gender, blood_type, department, status, doctor_id, is_demo, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true, $9, $9)`,
      [p.id, p.name, p.dob, p.gender, p.bloodType, p.department, p.status, doctorIds.get(p.assignedDoctorId), p.lastUpdated]
    );
  }

  for (const chart of SAVED_CHARTS) {
    const author = DOCTORS.find((d) => d.name === chart.doctorName);
    await q.query(
      `INSERT INTO charts (id, patient_id, author_id, author_name, created_at, updated_at, data, ai_confidence)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        newId('cht'),
        chart.patientId,
        author ? doctorIds.get(author.id) : null,
        chart.doctorName,
        chart.createdAt,
        chart.lastModified,
        JSON.stringify(chart.data),
        JSON.stringify(chart.aiConfidence ?? {})
      ]
    );
  }

  for (const r of REPORTS) {
    const bytes = await readFile(new URL(`./reports/${r.fileName}`, import.meta.url));
    const fileId = newId('fil');
    await q.query('INSERT INTO files (id, name, mime, size, bytes) VALUES ($1, $2, $3, $4, $5)', [
      fileId, r.fileName, 'application/pdf', bytes.length, bytes
    ]);
    await q.query(
      `INSERT INTO documents (id, patient_id, kind, meta, file_id, uploaded_by, created_at)
       VALUES ($1, $2, 'lab', $3, $4, $5, $6)`,
      [
        newId('doc'),
        r.patientId,
        JSON.stringify({ title: r.title, department: r.department, reportDate: r.reportDate, notes: r.notes ?? '' }),
        fileId,
        r.uploadedBy,
        r.uploadedAt
      ]
    );
  }

  for (const { id: _id, patientId, ...meta } of IMAGING) {
    await q.query(
      `INSERT INTO documents (id, patient_id, kind, meta, uploaded_by, created_at)
       VALUES ($1, $2, 'imaging', $3, 'Radiology', $4)`,
      [newId('doc'), patientId, JSON.stringify(meta), meta.date]
    );
  }

  // Visits land in the coming days (hours are India time, where the demo runs)
  const midnightIst = Math.floor((Date.now() + 5.5 * 3_600_000) / DAY) * DAY - 5.5 * 3_600_000;
  for (const visit of VISITS) {
    const patient = PATIENTS.find((p) => p.id === visit.patientId);
    await q.query(
      `INSERT INTO appointments (id, patient_id, doctor_id, starts_at, minutes, type, mode, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'Scheduled')`,
      [
        newId('apt'),
        visit.patientId,
        doctorIds.get(patient?.assignedDoctorId ?? ''),
        new Date(midnightIst + visit.inDays * DAY + visit.hour * 3_600_000).toISOString(),
        visit.minutes,
        visit.type,
        visit.mode
      ]
    );
  }

  await log(q, by, 'account', 'Sample data loaded');
}

export async function removeSamples(q: Queryable, by: User) {
  const rooms = await q.query(
    `SELECT r.id FROM consult_rooms r JOIN patients p ON p.id = r.patient_id
     WHERE p.is_demo AND r.ended_at IS NULL`
  );
  await q.query('DELETE FROM patients WHERE is_demo');
  // A sample doctor who was given real patients, or made an administrator, stays
  const users = await q.query(
    `DELETE FROM users u
     WHERE u.is_demo AND u.role = 'Doctor' AND u.id <> $1
       AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.doctor_id = u.id)
     RETURNING id`,
    [by.id]
  );
  await log(q, by, 'account', 'Sample data removed');
  return { rooms: rooms.map((r) => r.id as string), users: users.map((r) => r.id as string) };
}
