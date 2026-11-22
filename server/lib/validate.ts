/** Every value from a browser passes through here before it is used. */
import { emptyChartForm, emptyPrescription } from '../../src/lib/chartForm.ts';
import type { ChartFormData, Consultation, FieldConfidence, Prescription, RecordChange, TextFieldKey } from '../../src/types';
import { badRequest } from './http.ts';

export type Body = Record<string, unknown>;

export function object(value: unknown, what = 'request'): Body {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw badRequest(`Invalid ${what}`);
  return value as Body;
}

/** Postgres rejects NUL bytes and unpaired surrogates. */
function storable(value: string) {
  return value
    .split(String.fromCharCode(0))
    .join('')
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '\uFFFD');
}

interface TextOptions {
  max?: number;
  required?: boolean;
  multiline?: boolean;
  trim?: boolean;
}

export function text(value: unknown, label: string, { max = 200, required = false, multiline = false, trim = true }: TextOptions = {}) {
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string') throw badRequest(`${label} must be text`);
  let v = storable(value);
  if (!multiline) v = v.replace(/[\r\n\t\u2028\u2029]+/g, ' ');
  if (trim) v = v.trim();
  if (required && !v.trim()) throw badRequest(`${label} is required`);
  if (v.length > max) throw badRequest(`${label} is too long (${max} characters at most)`);
  return v;
}

export function email(value: unknown, required = true) {
  const v = text(value, 'Email', { max: 254, required }).toLowerCase();
  if (v && !/^[^\s@<>()",;:\\]+@[^\s@<>()",;:\\]+\.[^\s@<>()",;:\\]+$/.test(v))
    throw badRequest('Enter a valid email address');
  return v;
}

export function oneOf<T extends string>(value: unknown, options: readonly T[], label: string): T {
  if (typeof value !== 'string' || !(options as readonly string[]).includes(value)) throw badRequest(`Choose a valid ${label}`);
  return value as T;
}

export function integer(value: unknown, label: string, min: number, max: number) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max)
    throw badRequest(`${label} must be a whole number from ${min} to ${max}`);
  return value;
}

export function date(value: unknown, label: string, required = true) {
  const v = text(value, label, { max: 10, required });
  if (!v) return v;
  const d = new Date(`${v}T00:00:00Z`);
  if (!/^\d{4}-\d\d-\d\d$/.test(v) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v)
    throw badRequest(`${label} is not a valid date`);
  return v;
}

export function birthDate(value: unknown) {
  const v = date(value, 'Date of birth');
  // A day of slack for time zones ahead of UTC
  if (v > new Date(Date.now() + 86_400_000).toISOString().slice(0, 10) || v < '1890-01-01')
    throw badRequest('Enter a real date of birth');
  return v;
}

export function moment(value: unknown, label: string) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(value) || Number.isNaN(Date.parse(value)))
    throw badRequest(`${label} is not a valid time`);
  return new Date(value).toISOString();
}

export function clientId(value: unknown) {
  if (typeof value !== 'string' || !/^[a-z]{1,4}_[a-f0-9]{32}$/.test(value)) throw badRequest('Invalid id');
  return value;
}

const COMMON = /^(?:password|passw0rd|p@ssw0rd|qwerty|qwertyuiop|123456|letmein|welcome|iloveyou|admin|administrator|doctor|medscribe|pocketchart)[\d!@#$%^&*._-]*$/i;

export function newPassword(value: unknown, forEmail: string) {
  if (typeof value !== 'string' || value.length < 10) throw badRequest('Use a password with at least 10 characters');
  if (value.length > 128) throw badRequest('Use a password with at most 128 characters');
  if (COMMON.test(value) || /^(.)\1+$/.test(value) || /^(?:0123456789|1234567890)\d*$/.test(value))
    throw badRequest('That password is too easy to guess');
  const name = forEmail.split('@')[0];
  if (name.length >= 4 && value.toLowerCase().includes(name)) throw badRequest('Do not put your email in the password');
  return value;
}

// ---------- charts ----------

const BLANK = emptyChartForm('');
export const TEXT_KEYS = (Object.keys(BLANK) as (keyof ChartFormData)[]).filter(
  (k): k is TextFieldKey => k !== 'symptoms' && k !== 'prescriptions'
);
const RX_KEYS = Object.keys(emptyPrescription()) as (keyof Prescription)[];

/** A whole chart form with only known fields. `trim` is off for drafts, which are mid-typing. */
export function chartForm(value: unknown, trim = true): ChartFormData {
  const input = object(value, 'chart');
  const out = emptyChartForm('');
  for (const key of TEXT_KEYS) out[key] = text(input[key], key, { max: 4000, multiline: true, trim });
  if (trim) {
    out.visitDate = date(input.visitDate, 'Visit date', false);
    out.nextVisitDate = date(input.nextVisitDate, 'Next visit date', false);
  }

  const symptoms = input.symptoms ?? [];
  if (!Array.isArray(symptoms) || symptoms.length > 60) throw badRequest('Invalid symptoms');
  out.symptoms = symptoms.map((s) => text(s, 'Symptom', { max: 500, trim }));

  const list = input.prescriptions ?? [];
  if (!Array.isArray(list) || list.length > 40) throw badRequest('Invalid prescriptions');
  out.prescriptions = list.map((item) => {
    const row = object(item, 'prescription');
    return Object.fromEntries(RX_KEYS.map((k) => [k, text(row[k], k, { max: 1000, trim })])) as unknown as Prescription;
  });
  return out;
}

export function confidences(value: unknown): Partial<Record<TextFieldKey, FieldConfidence>> {
  const out: Partial<Record<TextFieldKey, FieldConfidence>> = {};
  if (value === undefined || value === null) return out;
  const input = object(value, 'confidence');
  for (const key of TEXT_KEYS) {
    if (!Object.hasOwn(input, key) || !input[key]) continue;
    out[key] = { score: integer(object(input[key], 'confidence').score, 'Confidence', 0, 100) };
  }
  return out;
}

export function recordChanges(value: unknown): RecordChange[] {
  if (!Array.isArray(value) || !value.length || value.length > TEXT_KEYS.length) throw badRequest('Nothing to save');
  return value.map((item) => {
    const row = object(item, 'change');
    const key = oneOf(row.key, TEXT_KEYS, 'field');
    const changed =
      key === 'visitDate' || key === 'nextVisitDate'
        ? date(row.value, key, false)
        : text(row.value, key, { max: 4000, multiline: true });
    return { key, value: changed };
  });
}

export function consultation(value: unknown): Consultation | null {
  if (!value) return null;
  const input = object(value, 'consultation');
  return {
    startedAt: moment(input.startedAt, 'Consultation start'),
    seconds: Math.min(86_400, Math.max(0, Math.round(Number(input.seconds) || 0))),
    patientConsented: input.patientConsented === true
  };
}

// ---------- drafts ----------

function storableJson(value: unknown, depth = 0): unknown {
  if (depth > 8) throw badRequest('Invalid draft');
  if (typeof value === 'string') return storable(value);
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (Array.isArray(value)) return value.map((v) => storableJson(v, depth + 1));
  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Body)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => [storable(k), storableJson(v, depth + 1)])
    );
  }
  throw badRequest('Invalid draft');
}

export function chartDraft(value: unknown) {
  const input = object(value, 'draft');
  return {
    form: chartForm(input.form, false),
    transcript: text(input.transcript, 'Transcript', { max: 80_000, multiline: true, trim: false }),
    ai: storableJson(object(input.ai ?? {}, 'draft')),
    rejected: storableJson(object(input.rejected ?? {}, 'draft')),
    consultation: consultation(input.consultation) ?? undefined
  };
}

export function recordDraft(value: unknown) {
  const input = object(value, 'draft');
  const out: Partial<Record<TextFieldKey, RecordChange>> = {};
  for (const key of TEXT_KEYS) {
    if (!Object.hasOwn(input, key) || !input[key]) continue;
    out[key] = { key, value: text(object(input[key]).value, key, { max: 4000, multiline: true, trim: false }) };
  }
  return out;
}
