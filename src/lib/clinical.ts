/**
 * Simple rule checks on chart values: out-of-range flags, form validation and allergy warnings.
 * These are demo-grade reminders, not medical decision support.
 */
import { AUTO_FILL_SCORE, type ExtractedField } from './extractFields.ts';
import { latestValue, sortChartsNewestFirst } from './chartForm.ts';
import type { ChartFormData, FlaggedItem, FlaggedMetric, Patient, SavedChart, TextFieldKey } from '../types';

type Severity = FlaggedMetric['severity'];
interface Rule {
  key: TextFieldKey;
  label: string;
  unit: string;
  target: string;
  advice: string;
  check: (value: string, patient: Patient) => Severity | undefined;
}

const firstNumber = (s: string) => {
  const m = s.replace(/,/g, '').match(/\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : NaN;
};
const outside = (
  v: number,
  [criticalLow, warnLow, warnHigh, criticalHigh]: [number, number, number, number]
): Severity | undefined =>
  Number.isNaN(v)
    ? undefined
    : v < criticalLow || v > criticalHigh
      ? 'critical'
      : v < warnLow || v > warnHigh
        ? 'warning'
        : undefined;

const RULES: Rule[] = [
  {
    key: 'bloodPressure', label: 'Blood Pressure', unit: 'mmHg', target: '< 130/80',
    advice: 'Repeat the blood pressure and review treatment.',
    check: (value) => {
      const m = value.match(/(\d+)\s*\/\s*(\d+)/);
      if (!m) return undefined;
      const [s, d] = [+m[1], +m[2]];
      if (s >= 180 || d >= 120 || s < 90) return 'critical';
      if (s >= 140 || d >= 90) return 'warning';
      return s >= 130 || d >= 80 ? 'moderate' : undefined;
    }
  },
  {
    key: 'pulseRate', label: 'Pulse Rate', unit: 'bpm', target: '60-100',
    advice: 'Recheck the pulse and consider an ECG.',
    check: (v) => outside(firstNumber(v), [50, 60, 100, 120])
  },
  {
    key: 'oxygenSaturation', label: 'Oxygen Saturation', unit: '%', target: '95-100',
    advice: 'Recheck oxygen saturation and assess breathing.',
    check: (v) => outside(firstNumber(v), [92, 95, 100, 100])
  },
  {
    key: 'temperature', label: 'Temperature', unit: '°C', target: '36-37.9',
    advice: 'Monitor the temperature and look for infection.',
    check: (v) => outside(firstNumber(v), [35, 36, 37.9, 39.4])
  },
  {
    key: 'respiratoryRate', label: 'Respiratory Rate', unit: '/min', target: '12-20',
    advice: 'Count respirations again over a full minute.',
    check: (v) => outside(firstNumber(v), [8, 12, 20, 30])
  },
  {
    key: 'bloodSugar', label: 'Blood Sugar', unit: 'mg/dL', target: 'Fasting 70-99',
    advice: 'Confirm with fasting glucose or HbA1c.',
    check: (value) => {
      const v = firstNumber(value);
      if (Number.isNaN(v)) return undefined;
      if (v < 70 || v > 300) return 'critical';
      if (/fasting/i.test(value)) return v >= 126 ? 'warning' : v >= 100 ? 'moderate' : undefined;
      return v >= 200 ? 'warning' : undefined;
    }
  },
  {
    key: 'vitaminD', label: 'Vitamin D Level', unit: 'ng/mL', target: '30-100',
    advice: 'Consider vitamin D supplements and retest in 3 months.',
    check: (value) => {
      const v = firstNumber(value);
      return v < 20 || v > 100 ? 'warning' : v < 30 ? 'moderate' : undefined;
    }
  },
  {
    key: 'cholesterol', label: 'Cholesterol', unit: 'mg/dL', target: 'LDL < 100, total < 200',
    advice: 'Review diet, cardiovascular risk and lipid therapy.',
    check: (value) => {
      const ldl = value.match(/ldl\D*(\d+)/i);
      if (ldl) return +ldl[1] >= 160 ? 'warning' : +ldl[1] >= 100 ? 'moderate' : undefined;
      if (/hdl/i.test(value)) return undefined;
      const v = firstNumber(value);
      return v >= 240 ? 'warning' : v >= 200 ? 'moderate' : undefined;
    }
  },
  {
    key: 'hemoglobin', label: 'Hemoglobin', unit: 'g/dL', target: 'F >= 12, M >= 13',
    advice: 'Evaluate for anaemia.',
    check: (value, p) => {
      const v = firstNumber(value);
      return v < 8 ? 'critical' : v < (p.gender === 'Male' ? 13 : 12) ? 'warning' : undefined;
    }
  },
  {
    key: 'plateletCount', label: 'Platelet Count', unit: '/µL', target: '150,000-450,000',
    advice: 'Repeat the blood count.',
    check: (v) => outside(firstNumber(v), [50000, 150000, 450000, 1000000])
  },
  {
    key: 'thyroid', label: 'Thyroid (TSH)', unit: 'mIU/L', target: '0.4-4.5',
    advice: 'Check free T4 and review thyroid medication.',
    check: (v) => outside(firstNumber(v), [0.01, 0.4, 4.5, 20])
  },
  {
    // Only flagged when the dictated value is uncertain
    key: 'weight', label: 'Weight', unit: 'kg', target: '',
    advice: 'Weigh the patient again to confirm.',
    check: () => undefined
  }
];

export const SEVERITY_ORDER: Record<Severity, number> = { critical: 0, warning: 1, moderate: 2 };

/** What needs attention, worked out from each patient's current record. */
export function computeFlags(patients: Patient[], charts: SavedChart[]): FlaggedItem[] {
  return patients
    .filter((p) => p.status !== 'Archived')
    .flatMap((patient): FlaggedItem[] => {
      const own = sortChartsNewestFirst(charts.filter((c) => c.patientId === patient.id));
      const advice: string[] = [];
      const metrics = RULES.flatMap((rule): FlaggedMetric[] => {
        const { value, ai } = latestValue(own, rule.key);
        if (!value) return [];
        const unsure = !!ai && ai.score < AUTO_FILL_SCORE;
        const severity = rule.check(value, patient) ?? (unsure ? 'warning' : undefined);
        if (!severity) return [];
        advice.push(rule.advice);
        return [{
          label: rule.label,
          chartField: rule.key,
          currentValue: value,
          // Lab values are often stored with their unit ("24 ng/mL")
          unit: value.includes(rule.unit) ? '' : rule.unit,
          targetValue: rule.target || undefined,
          severity,
          confidenceScore: ai?.score,
          suggestedCorrection: unsure ? ai?.suggestedCorrection : undefined
        }];
      }).sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
      return metrics.length
        ? [{ id: patient.id, patientId: patient.id, patientName: patient.name, metrics, recommendation: advice.join(' ') }]
        : [];
    })
    .sort((a, b) => SEVERITY_ORDER[a.metrics[0].severity] - SEVERITY_ORDER[b.metrics[0].severity]);
}

const LIMITS: [TextFieldKey, string, number, number][] = [
  ['pulseRate', 'Pulse rate', 20, 250],
  ['temperature', 'Temperature (°C)', 30, 45],
  ['oxygenSaturation', 'SpO2', 40, 100],
  ['respiratoryRate', 'Respiratory rate', 4, 80],
  ['weight', 'Weight (kg)', 0.5, 400],
  ['height', 'Height (cm)', 20, 260]
];

/** Mistakes that should block saving a chart. */
export function formErrors(form: ChartFormData): string[] {
  const errors = LIMITS.flatMap(([key, label, min, max]) => {
    const value = form[key].trim();
    return value && !(Number(value) >= min && Number(value) <= max)
      ? [`${label} must be between ${min} and ${max}`]
      : [];
  });
  const bp = form.bloodPressure.trim();
  if (bp) {
    const m = bp.match(/^(\d{2,3})\s*\/\s*(\d{2,3})$/);
    if (!m || +m[1] <= +m[2] || +m[1] > 300 || +m[2] < 20)
      errors.push('Blood pressure must look like 120/80');
  }
  return errors;
}

const NO_ALLERGY_VALUE = /^(?:no\b|none|nil|nkda|not known|-)/i;

const ALLERGY_FAMILIES: { name: RegExp; drugs: RegExp }[] = [
  {
    name: /penicillin|amox|ampicillin|augmentin/i,
    drugs: /penicillin|amox|ampicillin|augmentin|piperacillin|tazocin|cloxacillin|\bmox\b/i
  },
  {
    name: /sulf(?:a|ur|onamide)|sulpha|septran|bactrim/i,
    drugs: /sulfamethoxazole|co-?trimoxazole|bactrim|septran|sulfasalazine|sulfadiazine|\bsulfa\b/i
  },
  {
    name: /nsaid|ibuprofen|aspirin|diclofenac|naproxen|brufen|combiflam/i,
    drugs: /ibuprofen|brufen|combiflam|aspirin|ecosprin|diclofenac|voveran|naproxen|ketorolac|nimesulide/i
  },
  {
    name: /cephalosporin|cef\w+|ceph\w+/i,
    drugs: /\bcef\w+|\bceph\w+|taxim/i
  }
];

/** Allergy on record from any chart, unless a newer chart cleared it. */
export function recordedAllergy(sortedCharts: SavedChart[]) {
  for (const chart of sortedCharts) {
    if (chart.clearedFields?.includes('allergies')) return '';
    const v = chart.data.allergies.trim();
    // "No known allergies" in a newer chart does not erase a documented allergy
    if (v && !NO_ALLERGY_VALUE.test(v)) return v;
  }
  return '';
}

export function safetyAlerts(form: ChartFormData, sortedCharts: SavedChart[]): string[] {
  const onRecord = recordedAllergy(sortedCharts);
  const typed = form.allergies.trim();
  const alerts: string[] = [];
  if (onRecord && typed && NO_ALLERGY_VALUE.test(typed))
    alerts.push(`This chart says "${typed}", but "${onRecord}" is on record.`);

  const allergies = [onRecord, NO_ALLERGY_VALUE.test(typed) ? '' : typed].filter(Boolean).join(', ');
  if (!allergies) return alerts;
  const drugs = [...form.prescriptions.map((rx) => rx.medicineName), ...form.currentMedications.split(/[;,]|\band\b/i)];
  for (const name of drugs) {
    const drug = name.trim();
    if (!drug || NO_ALLERGY_VALUE.test(drug)) continue;
    const family = ALLERGY_FAMILIES.some((f) => f.name.test(allergies) && f.drugs.test(drug));
    const named = drug
      .toLowerCase()
      .split(/\W+/)
      .some((w) => w.length > 4 && !['tablet', 'syrup', 'capsule'].includes(w) && allergies.toLowerCase().includes(w));
    if (family || named) alerts.push(`${drug} may be unsafe: patient is allergic to ${allergies}.`);
  }
  return [...new Set(alerts)];
}

/** Holds back dictated values that contradict the patient's record. */
export function checkAgainstRecord(fields: ExtractedField[], sortedCharts: SavedChart[]): ExtractedField[] {
  const onRecord = recordedAllergy(sortedCharts);
  return fields.map((f) =>
    f.key === 'allergies' && onRecord && NO_ALLERGY_VALUE.test(f.formValue)
      ? { ...f, confidenceScore: 60, note: `Conflicts with recorded allergy: ${onRecord}` }
      : f
  );
}
