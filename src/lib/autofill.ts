/**
 * Moves what the engine understood into a chart draft.
 *
 * Rules:
 *   - only confident values are filled in automatically
 *   - something the doctor typed, changed or removed is never overwritten
 *   - a value the assistant filled is corrected or withdrawn when the speech changes
 */
import { AUTO_FILL_SCORE, type ExtractedField, type FormKey } from './extractFields.ts';
import type { AiFill, ChartDraft, ChartFormData, Prescription, TextFieldKey } from '../types';

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const blankRx = (): Prescription => ({ medicineName: '', dosage: '', frequency: '', duration: '', instructions: '' });
const parseRx = (value: string): Prescription[] => (value ? JSON.parse(value) : []);
const sameRx = (a: Prescription, b: Prescription) =>
  (Object.keys(blankRx()) as (keyof Prescription)[]).every((k) => a[k] === b[k]);
const fillOf = (f: ExtractedField): AiFill => ({
  value: f.formValue,
  score: f.confidenceScore,
  note: f.note,
  evidence: f.evidence
});

function mergeSymptoms(current: string[], before: AiFill | undefined, incoming: string[]) {
  const previous = before && !before.settled ? before.value.split('|').filter(Boolean) : [];
  const kept = current
    .filter((s) => s.trim())
    .filter((s) => !previous.some((p) => same(p, s)) || incoming.some((i) => same(i, s)));
  for (const s of incoming) {
    const removedByDoctor = previous.some((p) => same(p, s)) && !current.some((c) => same(c, s));
    if (!removedByDoctor && !kept.some((k) => same(k, s))) kept.push(s);
  }
  return kept.length ? kept : [''];
}

function mergeRx(current: Prescription[], before: AiFill | undefined, incoming: Prescription[]) {
  const previous = before && !before.settled ? parseRx(before.value) : [];
  const kept = current
    .filter((rx) => Object.values(rx).some((v) => v.trim()))
    // Untouched assistant rows are rebuilt from the latest speech
    .filter((rx) => !previous.some((p) => sameRx(p, rx)));
  for (const rx of incoming) {
    const wasFilled = previous.some((p) => same(p.medicineName, rx.medicineName));
    const stillThere = current.some((c) => same(c.medicineName, rx.medicineName));
    if ((wasFilled && !stillThere) || kept.some((k) => same(k.medicineName, rx.medicineName))) continue;
    kept.push(rx);
  }
  return kept.length ? kept : [blankRx()];
}

/** Brings the draft up to date with the transcript. */
export function syncDraft(draft: ChartDraft, fields: ExtractedField[]): ChartDraft {
  const form: ChartFormData = { ...draft.form };
  const ai = { ...draft.ai };
  const keys = new Set<FormKey>([...(Object.keys(ai) as FormKey[]), ...fields.map((f) => f.key)]);

  for (const key of keys) {
    const field = fields.find((f) => f.key === key);
    const before = ai[key];
    const rejected = !!field && draft.rejected[key] === field.formValue;
    const acceptedBefore = !!field && before?.value === field.formValue;
    const use =
      field && !rejected && (field.confidenceScore >= AUTO_FILL_SCORE || acceptedBefore) ? field : undefined;

    if (key === 'symptoms' || key === 'prescriptions') {
      if (!use && (!before || before.settled)) continue;
      if (key === 'symptoms')
        form.symptoms = mergeSymptoms(form.symptoms, before, use ? use.formValue.split('|') : []);
      else form.prescriptions = mergeRx(form.prescriptions, before, use ? parseRx(use.formValue) : []);
      if (use) ai[key] = fillOf(use);
      else delete ai[key];
      continue;
    }

    const k: TextFieldKey = key;
    const untouched = !!before && !before.settled && form[k] === before.value;
    if (!use) {
      if (!untouched) continue;
      form[k] = '';
      delete ai[k];
    } else {
      const empty = !form[k].trim();
      const clearedByDoctor = empty && before?.value === use.formValue;
      if (untouched || (empty && !clearedByDoctor)) {
        form[k] = use.formValue;
        ai[k] = fillOf(use);
      }
    }
  }
  return { ...draft, form, ai };
}

/** The doctor chose this value, whatever its score. */
export function acceptField(draft: ChartDraft, field: ExtractedField): ChartDraft {
  const { key } = field;
  const form: ChartFormData = { ...draft.form };
  if (key === 'symptoms') form.symptoms = mergeSymptoms(form.symptoms, undefined, field.formValue.split('|'));
  else if (key === 'prescriptions') form.prescriptions = mergeRx(form.prescriptions, undefined, parseRx(field.formValue));
  else form[key] = field.formValue;
  const rejected = { ...draft.rejected };
  delete rejected[key];
  return { ...draft, form, rejected, ai: { ...draft.ai, [key]: fillOf(field) } };
}

export function rejectField(draft: ChartDraft, field: ExtractedField): ChartDraft {
  return { ...draft, rejected: { ...draft.rejected, [field.key]: field.formValue } };
}

export function isInForm(form: ChartFormData, field: ExtractedField) {
  if (field.key === 'symptoms')
    return field.formValue.split('|').every((s) => form.symptoms.some((f) => same(f, s)));
  if (field.key === 'prescriptions')
    return parseRx(field.formValue).every((rx) => form.prescriptions.some((f) => sameRx(f, rx)));
  return form[field.key] === field.formValue;
}

/** Was this value written by the assistant and left unchanged since? */
export function filledByAi(draft: ChartDraft, key: FormKey): AiFill | undefined {
  const fill = draft.ai[key];
  if (!fill) return undefined;
  if (key === 'symptoms') {
    const shown = draft.form.symptoms;
    return fill.value.split('|').every((s) => shown.some((f) => same(f, s))) ? fill : undefined;
  }
  if (key === 'prescriptions')
    return parseRx(fill.value).every((rx) => draft.form.prescriptions.some((f) => sameRx(f, rx))) ? fill : undefined;
  return draft.form[key] === fill.value ? fill : undefined;
}

/** Forget the transcript but keep what was filled in from it. */
export function clearTranscript(draft: ChartDraft): ChartDraft {
  return {
    ...draft,
    transcript: '',
    rejected: {},
    ai: Object.fromEntries(Object.entries(draft.ai).map(([k, v]) => [k, v && { ...v, settled: true }]))
  };
}
