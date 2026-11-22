/** Lab reports and imaging, with their files stored in the database behind the login. */
import type { DataChange } from '../../src/types';
import type { Queryable, Row } from '../db/index.ts';
import { careTeam, commit, log, notify, patientFor, touchPatient, type AuthedCtx, type Route } from '../lib/context.ts';
import { badRequest, conflict, HttpError, notFound, stale } from '../lib/http.ts';
import { DOCUMENT_SELECT, toImaging, toPatient, toReport } from '../lib/records.ts';
import { newId } from '../lib/security.ts';
import * as v from '../lib/validate.ts';

const MAX_FILE = 10 * 1024 * 1024;
const UPLOAD_BODY = Math.ceil(MAX_FILE / 3) * 4 + 64 * 1024; // base64 plus the details
const MAX_PARALLEL_UPLOADS = 3;

const starts = (bytes: Buffer, ...signature: number[]) => signature.every((b, i) => bytes[i] === b);

// Extension and content must both match, so a web page renamed to .pdf is refused
const TYPES: Record<string, { mime: string; matches: (b: Buffer) => boolean }> = {
  pdf: { mime: 'application/pdf', matches: (b) => starts(b, 0x25, 0x50, 0x44, 0x46, 0x2d) },
  png: { mime: 'image/png', matches: (b) => starts(b, 0x89, 0x50, 0x4e, 0x47) },
  jpg: { mime: 'image/jpeg', matches: (b) => starts(b, 0xff, 0xd8, 0xff) },
  jpeg: { mime: 'image/jpeg', matches: (b) => starts(b, 0xff, 0xd8, 0xff) },
  doc: { mime: 'application/msword', matches: (b) => starts(b, 0xd0, 0xcf, 0x11, 0xe0) },
  docx: {
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    matches: (b) => starts(b, 0x50, 0x4b, 0x03, 0x04)
  }
};

interface Upload {
  name: string;
  mime: string;
  bytes: Buffer;
}

function readUpload(value: unknown): Upload {
  const input = v.object(value, 'file');
  const name = v.text(input.name, 'File name', { max: 160, required: true }).replace(/[\\/]/g, '_');
  const type = TYPES[name.slice(name.lastIndexOf('.') + 1).toLowerCase()];
  if (!type || !name.includes('.')) throw badRequest('Upload a PDF, JPG, PNG or Word document');
  if (typeof input.base64 !== 'string') throw badRequest('The file is empty');
  const bytes = Buffer.from(input.base64, 'base64');
  if (!bytes.length) throw badRequest('The file is empty');
  if (bytes.length > MAX_FILE) throw new HttpError(413, 'Files can be 10 MB at most');
  if (!type.matches(bytes)) throw badRequest(`The contents of ${name} do not match its file type`);
  return { name, mime: type.mime, bytes };
}

async function storeFile(q: Queryable, file: Upload, quota: number) {
  await q.query(`SELECT pg_advisory_xact_lock(hashtext('medscribe:files'))`);
  const [{ used }] = await q.query('SELECT COALESCE(sum(size), 0)::int AS used FROM files');
  if (used + file.bytes.length > quota) throw conflict('File storage is full. Ask an administrator to remove old files.');
  const id = newId('fil');
  await q.query('INSERT INTO files (id, name, mime, size, bytes) VALUES ($1, $2, $3, $4, $5)', [
    id, file.name, file.mime, file.bytes.length, file.bytes
  ]);
  return id;
}

function imagingMeta(b: v.Body) {
  const long = { max: 4000, multiline: true };
  return {
    type: v.text(b.type, 'Study type', { max: 120, required: true }),
    // A date, or a full time for studies that have one
    date: typeof b.date === 'string' && b.date.length > 10 ? v.moment(b.date, 'Study date') : v.date(b.date, 'Study date'),
    status: v.oneOf(b.status, ['Pending', 'Completed'] as const, 'status'),
    bodyPart: v.text(b.bodyPart, 'Body part', { max: 80 }),
    orderedBy: v.text(b.orderedBy, 'Ordered by', { max: 80 }),
    radiologist: v.text(b.radiologist, 'Reported by', { max: 80 }),
    findings: v.text(b.findings, 'Findings', long),
    impression: v.text(b.impression, 'Impression', long)
  };
}

const asChange = (row: Row): DataChange['upsert'] =>
  row.kind === 'lab' ? { reports: [toReport(row)] } : { imaging: [toImaging(row)] };

let uploading = 0;

async function create(c: AuthedCtx) {
  if (uploading >= MAX_PARALLEL_UPLOADS) throw new HttpError(503, 'Other uploads are running. Try again in a moment.');
  uploading++;
  try {
    const kind = v.oneOf(c.body.kind, ['lab', 'imaging'] as const, 'document type');
    const meta =
      kind === 'lab'
        ? {
            title: v.text(c.body.title, 'Report name', { max: 120, required: true }),
            department: v.text(c.body.department, 'Department', { max: 80, required: true }),
            reportDate: v.date(c.body.reportDate, 'Report date'),
            notes: v.text(c.body.notes, 'Notes', { max: 2000, multiline: true })
          }
        : imagingMeta(c.body);
    if (kind === 'lab' && !c.body.file) throw badRequest('Choose a file');
    const file = c.body.file ? readUpload(c.body.file) : null;

    const result = await c.db.transaction(async (tx) => {
      const patient = await patientFor(tx, c.user, c.params.id);
      const fileId = file ? await storeFile(tx, file, c.config.fileQuotaBytes) : null;
      const id = newId('doc');
      await tx.query(
        'INSERT INTO documents (id, patient_id, kind, meta, file_id, uploaded_by) VALUES ($1, $2, $3, $4, $5, $6)',
        [id, patient.id, kind, JSON.stringify(meta), fileId, c.user.name]
      );
      const [row] = await tx.query(`${DOCUMENT_SELECT} WHERE d.id = $1`, [id]);
      const updated = await touchPatient(tx, patient.id);
      const title = 'title' in meta ? meta.title : meta.type;
      const activity = await log(tx, c.user, kind === 'lab' ? 'lab_uploaded' : 'imaging_uploaded', `${title} uploaded for ${patient.name}`, patient.id);
      const notices = await notify(tx, [patient.doctor_id], c.user.id, 'update', `${title} uploaded for ${patient.name} (${patient.id})`, patient.id);
      return { row, updated, activity, notices };
    });

    return {
      change: commit(
        c,
        { upsert: { ...asChange(result.row), patients: [toPatient(result.updated)], activities: [result.activity] } },
        careTeam(result.updated),
        result.notices
      )
    };
  } finally {
    uploading--;
  }
}

async function update(c: AuthedCtx) {
  const meta = imagingMeta(c.body);
  const file = c.body.file ? readUpload(c.body.file) : null;

  const result = await c.db.transaction(async (tx) => {
    const [before] = await tx.query(`SELECT * FROM documents WHERE id = $1 AND kind = 'imaging' FOR UPDATE`, [c.params.id]);
    if (!before) throw notFound('Imaging study');
    const patient = await patientFor(tx, c.user, before.patient_id);
    if (before.version !== c.body.version) throw stale();
    const fileId = file ? await storeFile(tx, file, c.config.fileQuotaBytes) : before.file_id;
    await tx.query('UPDATE documents SET meta = $2, file_id = $3, version = version + 1 WHERE id = $1', [
      before.id, JSON.stringify(meta), fileId
    ]);
    if (file && before.file_id) await tx.query('DELETE FROM files WHERE id = $1', [before.file_id]);
    const [row] = await tx.query(`${DOCUMENT_SELECT} WHERE d.id = $1`, [before.id]);
    const updated = await touchPatient(tx, patient.id);
    const activity = await log(tx, c.user, 'imaging_uploaded', `${meta.type} updated for ${patient.name}`, patient.id);
    const notices = await notify(tx, [patient.doctor_id], c.user.id, 'update', `${meta.type} updated for ${patient.name}`, patient.id);
    return { row, updated, activity, notices };
  });

  return {
    change: commit(
      c,
      { upsert: { ...asChange(result.row), patients: [toPatient(result.updated)], activities: [result.activity] } },
      careTeam(result.updated),
      result.notices
    )
  };
}

async function remove(c: AuthedCtx) {
  const result = await c.db.transaction(async (tx) => {
    const [row] = await tx.query('SELECT * FROM documents WHERE id = $1 FOR UPDATE', [c.params.id]);
    if (!row) throw notFound('Document');
    const patient = await patientFor(tx, c.user, row.patient_id);
    await tx.query('DELETE FROM documents WHERE id = $1', [row.id]);
    const title = row.meta.title ?? row.meta.type;
    const activity = await log(tx, c.user, 'patient_updated', `${title} removed from ${patient.name}'s record`, patient.id);
    return { row, patient, activity };
  });
  return {
    change: commit(
      c,
      {
        upsert: { activities: [result.activity] },
        remove: result.row.kind === 'lab' ? { reports: [result.row.id] } : { imaging: [result.row.id] }
      },
      careTeam(result.patient)
    )
  };
}

async function download(c: AuthedCtx) {
  const [meta] = await c.db.query(
    'SELECT d.patient_id, d.meta, f.id, f.name, f.mime FROM documents d JOIN files f ON f.id = d.file_id WHERE f.id = $1',
    [c.params.id]
  );
  if (!meta) throw notFound('File');
  await patientFor(c.db, c.user, meta.patient_id); // before any bytes are read

  const [file] = await c.db.query('SELECT bytes FROM files WHERE id = $1', [meta.id]);
  if (!file) throw notFound('File');
  const description = `Opened ${meta.meta.title ?? meta.meta.type}`;
  const recent = await c.db.query(
    `SELECT 1 FROM activities WHERE user_id = $1 AND patient_id = $2 AND description = $3
       AND created_at > now() - interval '30 minutes' LIMIT 1`,
    [c.user.id, meta.patient_id, description]
  );
  if (!recent.length) await log(c.db, c.user, 'access', description, meta.patient_id);

  const bytes = Buffer.from(file.bytes);
  const inline = meta.mime === 'application/pdf' || meta.mime.startsWith('image/');
  c.res.writeHead(200, {
    'Content-Type': meta.mime,
    'Content-Length': bytes.length,
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(meta.name).replace(/['()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16)}`)}`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  c.res.end(bytes);
  return undefined;
}

export const documentRoutes: Route[] = [
  { method: 'POST', path: '/api/patients/:id/documents', access: 'admin', bodyLimit: UPLOAD_BODY, handle: create },
  { method: 'PATCH', path: '/api/documents/:id', access: 'admin', bodyLimit: UPLOAD_BODY, handle: update },
  { method: 'DELETE', path: '/api/documents/:id', access: 'admin', handle: remove },
  { method: 'GET', path: '/api/files/:id', access: 'user', handle: download }
];
