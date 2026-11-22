/** Charts, the medical record built from them, and each person's unsaved drafts. */
import { formErrors, safetyAlerts } from '../../src/lib/clinical.ts';
import { cleanChartForm, emptyChartForm, sortChartsNewestFirst } from '../../src/lib/chartForm.ts';
import type { ChartFormData, SavedChart, TextFieldKey } from '../../src/types';
import type { Queryable } from '../db/index.ts';
import { careTeam, commit, log, notify, patientFor, touchPatient, type AuthedCtx, type Route } from '../lib/context.ts';
import { badRequest, conflict, notFound, stale } from '../lib/http.ts';
import { toChart, toPatient } from '../lib/records.ts';
import { newId } from '../lib/security.ts';
import * as v from '../lib/validate.ts';

const json = JSON.stringify;

function assertValid(form: ChartFormData) {
  const errors = formErrors(form);
  if (errors.length) throw badRequest(errors.join('. '));
}

function assertSafe(alerts: string[], acknowledged: unknown) {
  if (alerts.length && acknowledged !== true) throw conflict('Safety warning', 'safety', { alerts });
}

async function chartsOf(q: Queryable, patientId: string): Promise<SavedChart[]> {
  return sortChartsNewestFirst((await q.query('SELECT * FROM charts WHERE patient_id = $1', [patientId])).map(toChart));
}

async function keepRevision(q: Queryable, chart: SavedChart, by: string) {
  await q.query(
    'INSERT INTO chart_revisions (chart_id, version, data, ai_confidence, replaced_by) VALUES ($1, $2, $3, $4, $5)',
    [chart.id, chart.version, json(chart.data), json(chart.aiConfidence ?? {}), by]
  );
}

async function create(c: AuthedCtx) {
  const id = v.clientId(c.body.id); // from the browser, so a repeated request cannot save twice
  const data = cleanChartForm(v.chartForm(c.body.data));
  const ai = v.confidences(c.body.aiConfidence);
  const consultation = v.consultation(c.body.consultation);
  const transcript = v.text(c.body.transcript, 'Transcript', { max: 80_000, multiline: true });
  assertValid(data);
  if (json({ ...data, visitDate: '', appointmentType: '' }) === json({ ...cleanChartForm(emptyChartForm('')), appointmentType: '' }))
    throw badRequest('The chart is empty');

  const result = await c.db.transaction(async (tx) => {
    const patient = await patientFor(tx, c.user, c.params.id, { lock: true });
    const alerts = safetyAlerts(data, await chartsOf(tx, patient.id));
    assertSafe(alerts, c.body.acknowledged);

    const [row] = await tx.query(
      `INSERT INTO charts (id, patient_id, author_id, author_name, data, ai_confidence, consultation, transcript)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (id) DO NOTHING RETURNING *`,
      [id, patient.id, c.user.id, c.user.name, json(data), json(ai), consultation && json(consultation), transcript]
    );
    if (!row) throw conflict('This chart is already saved', 'duplicate');
    await tx.query(`DELETE FROM drafts WHERE user_id = $1 AND patient_id = $2 AND kind = 'chart'`, [c.user.id, patient.id]);

    const updated = await touchPatient(tx, patient.id);
    const activities = [
      await log(
        tx,
        c.user,
        consultation ? 'consultation' : 'chart_created',
        `${consultation ? 'Video consultation chart' : 'New chart'} created for ${patient.name}`,
        patient.id
      )
    ];
    for (const alert of alerts)
      activities.push(await log(tx, c.user, 'safety', `Saved despite warning: ${alert}`, patient.id));
    const notices = await notify(tx, [patient.doctor_id], c.user.id, 'update', `New chart for ${patient.name} by ${c.user.name}`, patient.id);
    return { row, updated, activities, notices };
  });

  const change = commit(
    c,
    { upsert: { charts: [toChart(result.row)], patients: [toPatient(result.updated)], activities: result.activities } },
    careTeam(result.updated),
    result.notices
  );
  c.live.publish({ drafts: [{ patientId: c.params.id, kind: 'chart', data: null }] }, { users: [c.user.id] }, c.clientTab);
  return { change };
}

async function edit(c: AuthedCtx) {
  const data = cleanChartForm(v.chartForm(c.body.data));
  assertValid(data);

  const result = await c.db.transaction(async (tx) => {
    const [found] = await tx.query('SELECT patient_id FROM charts WHERE id = $1', [c.params.id]);
    if (!found) throw notFound('Chart');
    const patient = await patientFor(tx, c.user, found.patient_id, { lock: true });
    const history = await chartsOf(tx, patient.id);
    const before = history.find((h) => h.id === c.params.id);
    if (!before) throw notFound('Chart');
    if (before.version !== c.body.version) throw stale();

    const known = new Set(safetyAlerts(before.data, history));
    const alerts = safetyAlerts(data, history).filter((a) => !known.has(a));
    assertSafe(alerts, c.body.acknowledged);

    const cleared = new Set<TextFieldKey>(before.clearedFields);
    const ai = { ...before.aiConfidence };
    for (const key of v.TEXT_KEYS) {
      const was = before.data[key] ?? '';
      if (data[key]) cleared.delete(key);
      else if (was.trim()) cleared.add(key);
      // A value changed by hand is no longer the assistant's reading
      if (data[key] !== was) delete ai[key];
    }

    await keepRevision(tx, before, c.user.name);
    const [row] = await tx.query(
      `UPDATE charts SET data = $2, ai_confidence = $3, cleared = $4, version = version + 1, updated_at = now()
       WHERE id = $1 RETURNING *`,
      [before.id, json(data), json(ai), json([...cleared])]
    );
    const updated = await touchPatient(tx, patient.id);
    const activities = [await log(tx, c.user, 'field_updated', `Chart edited for ${patient.name}`, patient.id)];
    for (const alert of alerts)
      activities.push(await log(tx, c.user, 'safety', `Saved despite warning: ${alert}`, patient.id));
    return { row, updated, activities };
  });

  return {
    change: commit(
      c,
      { upsert: { charts: [toChart(result.row)], patients: [toPatient(result.updated)], activities: result.activities } },
      careTeam(result.updated)
    )
  };
}

/** Edits to the combined record are written into the latest chart. */
async function saveRecord(c: AuthedCtx) {
  const changes = v.recordChanges(c.body.changes);
  const reviewLabel = v.text(c.body.reviewLabel, 'Label', { max: 80 });
  assertValid({ ...emptyChartForm(''), ...Object.fromEntries(changes.map((ch) => [ch.key, ch.value])) });

  const result = await c.db.transaction(async (tx) => {
    const patient = await patientFor(tx, c.user, c.params.id, { lock: true });
    const history = await chartsOf(tx, patient.id);
    const latest = history[0];
    if ((latest?.id ?? null) !== (c.body.baseId ?? null)) throw stale();
    if (latest && latest.version !== c.body.baseVersion) throw stale();

    const data = { ...(latest?.data ?? cleanChartForm(emptyChartForm(new Date().toISOString().slice(0, 10)))) };
    const ai = { ...latest?.aiConfidence };
    const cleared = new Set<TextFieldKey>(latest?.clearedFields);
    for (const { key, value } of changes) {
      data[key] = value;
      if (value) cleared.delete(key);
      else cleared.add(key);
      delete ai[key];
    }
    const alerts = safetyAlerts(data, history).filter((a) => !latest || !safetyAlerts(latest.data, history).includes(a));
    assertSafe(alerts, c.body.acknowledged);

    let row;
    if (latest) {
      await keepRevision(tx, latest, c.user.name);
      [row] = await tx.query(
        `UPDATE charts SET data = $2, ai_confidence = $3, cleared = $4, version = version + 1, updated_at = now()
         WHERE id = $1 RETURNING *`,
        [latest.id, json(data), json(ai), json([...cleared])]
      );
    } else {
      [row] = await tx.query(
        `INSERT INTO charts (id, patient_id, author_id, author_name, data, cleared)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [newId('cht'), patient.id, c.user.id, c.user.name, json(data), json([...cleared])]
      );
    }

    if (reviewLabel) {
      // The value was decided, so an unsaved edit of the same field is obsolete
      await tx.query(
        `UPDATE drafts SET data = data - $3::text WHERE user_id = $1 AND patient_id = $2 AND kind = 'record'`,
        [c.user.id, patient.id, changes[0].key]
      );
    } else {
      await tx.query(`DELETE FROM drafts WHERE user_id = $1 AND patient_id = $2 AND kind = 'record'`, [c.user.id, patient.id]);
    }

    const updated = await touchPatient(tx, patient.id);
    const description = reviewLabel
      ? `${reviewLabel} reviewed and set to ${changes[0].value || 'blank'} for ${patient.name}`
      : `Medical record updated for ${patient.name}`;
    const activities = [await log(tx, c.user, reviewLabel ? 'ai_correction' : 'field_updated', description, patient.id)];
    for (const alert of alerts)
      activities.push(await log(tx, c.user, 'safety', `Saved despite warning: ${alert}`, patient.id));
    return { row, updated, activities };
  });

  return {
    change: commit(
      c,
      { upsert: { charts: [toChart(result.row)], patients: [toPatient(result.updated)], activities: result.activities } },
      careTeam(result.updated)
    )
  };
}

async function revisions(c: AuthedCtx) {
  const [chart] = await c.db.query('SELECT patient_id FROM charts WHERE id = $1', [c.params.id]);
  if (!chart) throw notFound('Chart');
  await patientFor(c.db, c.user, chart.patient_id);
  const rows = await c.db.query('SELECT * FROM chart_revisions WHERE chart_id = $1 ORDER BY version DESC', [c.params.id]);
  return {
    revisions: rows.map((r) => ({
      version: r.version,
      data: r.data,
      replacedAt: new Date(r.replaced_at).toISOString(),
      replacedBy: r.replaced_by
    }))
  };
}

async function saveDraft(c: AuthedCtx) {
  const kind = v.oneOf(c.params.kind, ['chart', 'record'] as const, 'draft');
  const data = c.body.data === null ? null : kind === 'chart' ? v.chartDraft(c.body.data) : v.recordDraft(c.body.data);
  const patient = await patientFor(c.db, c.user, c.params.id);
  const key = [c.user.id, patient.id, kind];

  if (data === null) {
    await c.db.query('DELETE FROM drafts WHERE user_id = $1 AND patient_id = $2 AND kind = $3', key);
  } else {
    const body = json(data);
    if (body.length > 400_000) throw badRequest('The draft is too large');
    await c.db.query(
      `INSERT INTO drafts (user_id, patient_id, kind, data) VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, patient_id, kind) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
      [...key, body]
    );
  }
  // Drafts are private: only the author's other tabs and devices hear about them
  c.live.publish({ drafts: [{ patientId: patient.id, kind, data }] }, { users: [c.user.id] }, c.clientTab);
  return { ok: true };
}

export const chartRoutes: Route[] = [
  { method: 'POST', path: '/api/patients/:id/charts', access: 'user', handle: create },
  { method: 'PATCH', path: '/api/patients/:id/record', access: 'user', handle: saveRecord },
  { method: 'PUT', path: '/api/patients/:id/drafts/:kind', access: 'user', bodyLimit: 1_500_000, handle: saveDraft },
  { method: 'PATCH', path: '/api/charts/:id', access: 'user', handle: edit },
  { method: 'GET', path: '/api/charts/:id/revisions', access: 'user', handle: revisions }
];
