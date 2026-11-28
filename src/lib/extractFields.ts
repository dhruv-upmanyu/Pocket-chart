/**
 * Clinical understanding engine (rule based, runs entirely in the browser).
 *
 *   raw speech text
 *     -> normalise    Hindi/Hinglish to Roman, spoken numbers, pauses, self-corrections
 *     -> statements   questions merged with their answers
 *     -> clauses      each checked for denial, family member, targets and past values
 *     -> fields       value + confidence + the words it came from
 *
 * The confidence is a rule score, not a model probability:
 *   95-98  keyword and unit heard, value in a plausible range
 *   80-94  clear match, unit assumed or free text
 *   < 80   needs review, never filled in automatically
 *
 * In a "Doctor: / Patient:" transcript only the doctor can diagnose, prescribe, examine or plan,
 * and numbers reported by the patient wait for review.
 */
import type { Prescription, TextFieldKey } from '../types';
import { normalise } from './understanding/normalise.ts';
import { clausesOf, isNegated, toStatements } from './understanding/context.ts';
import { CONDITIONS, FAMILY, SYMPTOMS } from './understanding/vocabulary.ts';

export { normalise };

export type FormKey = TextFieldKey | 'symptoms' | 'prescriptions';

export interface ExtractedField {
  key: FormKey;
  label: string;
  /** Value shown to the doctor, with unit */
  value: string;
  /** Value written into the form ("|" separated for symptoms, JSON for prescriptions) */
  formValue: string;
  confidenceScore: number;
  note?: string;
  /** The words the value was taken from */
  evidence: string;
}

/** Fields scoring below this are shown for review instead of being filled in. */
export const AUTO_FILL_SCORE = 80;

interface Reading {
  value: string;
  formValue: string;
  score: number;
  note?: string;
  evidence: string;
}
interface Clause {
  text: string;
  evidence: string;
  family: boolean;
  /** Said by the patient on a call: can report, cannot diagnose or prescribe */
  byPatient: boolean;
}

// ---------- helpers ----------

const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const tidy = (s: string) =>
  s.replace(/^[\s,:.-]+|[\s,.;:!?-]+$/g, '').replace(/\s+/g, ' ').replace(/^(?:a|an|the)\s+/i, '');
const unique = (list: string[]) =>
  list.filter((v, i) => list.findIndex((w) => w.toLowerCase() === v.toLowerCase()) === i);
const round1 = (n: number) => Math.round(n * 10) / 10;
const joinWords = (list: string[]) =>
  list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;

const FAMILY_RE = new RegExp(String.raw`\b(?:${FAMILY})\b`, 'i');
const SYMPTOM_RES = SYMPTOMS.map(([label, p]) => [label, new RegExp(String.raw`\b(?:${p})\b`, 'gi')] as const);
const CONDITION_RES = CONDITIONS.map(([label, p]) => [label, new RegExp(String.raw`\b(?:${p})\b`, 'gi')] as const);

// Free text ends where the next kind of information starts
const NEXT_TOPIC = new RegExp(
  String.raw`[,\s]+(?:and\s+|aur\s+|with\s+)?(?:(?:the\s+|his\s+|her\s+)?(?:heart rate|pulse|bp|blood pressure|temperature|temp|oxygen saturation|spo2|saturation|respiratory rate|weight is|height is|blood sugar|allergic|allergies|currently|diagnosis|impression|prescrib\w*|follow up (?:in|after)|review (?:in|after))|he is|she is|patient is|i am|i'm)\b.*$`,
  'i'
);
const DURATION_TAIL =
  /\s+(?:(?:for|since|over|from) (?:the )?(?:past |last )?(?:\d+|a|an|few|yesterday|morning|last)\b|(?:\d+ )?(?:din|hafte|mahine) se\b).*$/i;
const freeText = (s: string) => tidy(s.replace(NEXT_TOPIC, ''));

// ---------- numeric readings ----------

const N = String.raw`(\d{1,7}(?:\.\d{1,2})?)(?!\d|\.\d)`;
// "fever for 3 days" or "pulse checked 2 times" are not readings
const NOT_A_READING = String.raw`(?![ -]*(?:days?|din|weeks?|hours?|hrs?|months?|years?|yrs?|hafte|mahine|saal|ghante|times|baar|minutes?|litres?|liters?|am\b|pm\b))`;

/** Words allowed between a vital's name and its number. */
const gap = (extra = '') =>
  String.raw`(?:\s*[:=,-]|\s+(?:is|was|of|at|reading|reads|came|come|comes|out|to be|aaya|aayi|aa|raha|rahi|hai|tha|thi|are|around|about|approximately|approx|measured|recorded|checked|check|kiya|level|levels|value|result|now|currently|today|aaj|abhi|ka|ki|high|low|raised|elevated|normal|shows?|showing|it's${extra ? `|${extra}` : ''})\b)*\s*`;

const TARGET = /\b(?:target|goal|should (?:be|stay|remain)|keep (?:it|your|his|her|the|bp)|aim for|maintain)\b/i;
const EARLIER = /\b(?:yesterday|last (?:night|week|month|visit|time)|previously|earlier|at home|kal)\b/i;

/**
 * A few words between a vital's name and a number that carries its own unit:
 * "heights and weight are measured as 173 centimeter and 80 kg". The unit says which is which.
 * Words about a change or a goal end it, so "lost 5 kg" and "reduced by 5 kg" are not readings.
 */
const NEAR = String.raw`(?:(?!\b(?:lost|lose|loss|gain|gained|reduc\w*|increas\w*|decreas\w*|by|kam|badh\w*|target|goal|aim|ideal|should)\b)[^.;\d]){0,60}?`;
const NOT_A_CHANGE = String.raw`(?<!\b(?:lost|lose|gained|gain|reduced|by|of)\s+)`;

interface Vital {
  key: TextFieldKey;
  label: string;
  patterns: string[];
  read: (m: RegExpExecArray, clause: string) => Omit<Reading, 'evidence'>;
}

function measured(
  v: number,
  range: [number, number],
  shown: string,
  unitHeard: boolean,
  form = String(v)
): Omit<Reading, 'evidence'> {
  if (v < range[0] || v > range[1])
    return { value: shown, formValue: form, score: 55, note: 'Outside the possible range, please confirm' };
  return { value: shown, formValue: form, score: unitHeard ? 97 : 92 };
}

const VITALS: Vital[] = [
  {
    key: 'bloodPressure',
    label: 'Blood Pressure',
    patterns: [
      String.raw`\b(?:blood pressure|bp)\b${gap('sitting|standing')}(\d{2,4})(?:\s*\/\s*|\s+(?:and\s+)?(?=\d{2,3}\b))(\d{2,3})(?!\d)${NOT_A_READING}`,
      String.raw`\b(\d{2,3})\s*\/\s*(\d{2,3})\s*(?:mm ?hg|millimet)`,
      String.raw`\b(?:blood pressure|bp)\b${gap()}(\d{2,4})(?![\d/.]*\d)(?!\s*\/|\s+(?:and\s+)?\d)${NOT_A_READING}`
    ],
    read: (m) => {
      if (!m[2])
        return { value: `${m[1]}/? mmHg`, formValue: m[1], score: 50, note: 'Second number (diastolic) was not heard' };
      const [sys, dia] = [+m[1], +m[2]];
      const ok = sys >= 70 && sys <= 250 && dia >= 40 && dia <= 150 && sys > dia;
      return {
        value: `${sys}/${dia} mmHg`,
        formValue: `${sys}/${dia}`,
        score: ok ? 97 : 58,
        note: !ok ? 'Unusual reading, please confirm' : sys >= 180 || dia >= 120 ? 'Crisis range' : undefined
      };
    }
  },
  {
    key: 'pulseRate',
    label: 'Heart Rate',
    patterns: [
      String.raw`\b(?:heart ?rate|pulse(?: rate)?|hr)\b${gap('regular|irregular')}${N}${NOT_A_READING}\s*(bpm|beats)?`,
      String.raw`\b${N}\s*(bpm|beats (?:per|a) minute)\b`
    ],
    read: (m) => measured(Math.round(+m[1]), [30, 220], `${Math.round(+m[1])} bpm`, !!m[2])
  },
  {
    key: 'temperature',
    label: 'Temperature',
    patterns: [
      String.raw`\b(?:temperature|temp)\b${gap()}${N}${NOT_A_READING}\s*(?:degrees?\s*|°\s*)?(f|fahrenheit|farenheit|c|celsius|centigrade)?\b`,
      String.raw`\b(?:fever|bukh?aa?r)\b${gap()}((?:9[5-9]|10[0-8]|3[5-9]|4[0-2])(?:\.\d)?)(?![\d/]|\.\d)${NOT_A_READING}\s*(?:degrees?\s*|°\s*)?(f|fahrenheit|farenheit|c|celsius|centigrade)?\b`,
      String.raw`\b${N}\s*(?:degrees?|°)\s*(f|fahrenheit|farenheit|c|celsius|centigrade)\b`,
      String.raw`\b(9[5-9]|10[0-8])(?:\s*degrees?)?\s+(?:ka\s+)?(?:fever|bukh?aa?r)\b`
    ],
    read: (m) => {
      const raw = +m[1];
      const unit = (m[2] ?? '').toLowerCase();
      const fahrenheit = /^f/.test(unit) || (!unit && raw > 45);
      const c = fahrenheit ? round1(((raw - 32) * 5) / 9) : raw;
      const r = measured(c, [33, 43], `${c} °C${fahrenheit ? ` (${raw} °F)` : ''}`, !!unit);
      return r.score >= AUTO_FILL_SCORE && !unit
        ? { ...r, score: 87, note: `Unit not spoken, read as °${fahrenheit ? 'F' : 'C'}` }
        : r;
    }
  },
  {
    key: 'oxygenSaturation',
    label: 'Oxygen Saturation',
    patterns: [
      String.raw`\b(?:oxygen saturation|oxygen level|oxygen|o2 sats?|o2 saturation|spo2|sp o2|sats?|saturation|saturating)\b${gap('on|room air')}${N}${NOT_A_READING}(?!\s*(?:l\b|lpm))\s*(%)?`,
      String.raw`\b${N}\s*(%)\s*(?:oxygen|saturation|spo2|on room air)`
    ],
    read: (m) => {
      const v = Math.round(+m[1]);
      const r = measured(v, [50, 100], `${v} %`, !!m[2]);
      return r.score >= AUTO_FILL_SCORE && v < 92 ? { ...r, note: 'Low SpO2' } : r;
    }
  },
  {
    key: 'respiratoryRate',
    label: 'Respiratory Rate',
    patterns: [
      String.raw`\b(?:respiratory rate|respiration rate|respirations?|resp rate|breathing rate|rr)\b${gap()}${N}${NOT_A_READING}`,
      String.raw`\b${N}\s*breaths? (?:per|a) minute`
    ],
    read: (m) => measured(Math.round(+m[1]), [6, 60], `${Math.round(+m[1])} /min`, true)
  },
  {
    key: 'weight',
    label: 'Weight',
    patterns: [
      String.raw`\b(?:weight(?! (?:loss|gain))|weighs|weighing|weigh|wazan|vajan)\b${gap()}${N}${NOT_A_READING}\s*(kgs?\b|kilo\w*|lbs?\b|pounds?\b)?`,
      String.raw`\b(?:weight(?! (?:loss|gain))|weighs|weighing|weigh|wazan|vajan)\b${NEAR}\b(\d{1,3}(?:\.\d)?)\s*(kgs?\b|kilo\w*|lbs?\b|pounds?\b)`,
      String.raw`${NOT_A_CHANGE}\b(\d{1,3}(?:\.\d)?)\s*(kgs?\b|kilo\w*|lbs?\b|pounds?\b)(?=\s+(?:of\s+)?(?:body\s*)?(?:weight|wazan|vajan)\b)`
    ],
    read: (m) => {
      const pounds = /^(?:lb|pound)/i.test(m[2] ?? '');
      const v = pounds ? round1(+m[1] * 0.4536) : +m[1];
      const r = measured(v, [1, 300], `${v} kg${pounds ? ` (${m[1]} lb)` : ''}`, !!m[2]);
      return !m[2] && r.score >= AUTO_FILL_SCORE ? { ...r, score: 86, note: 'Unit not spoken, read as kg' } : r;
    }
  },
  {
    key: 'height',
    label: 'Height',
    patterns: [
      String.raw`\b(?:height|lambai|tall)?${gap()}\b(\d)\s*(?:feet|foot|ft)\b(?:\s*(?:and\s+)?(\d{1,2})\b(?:\s*(?:inch(?:es)?))?)?`,
      String.raw`\b(?:height|lambai)\b${gap()}${N}(?!\s*(?:feet|foot|ft)\b)${NOT_A_READING}\s*(cm\b|centimet\w*|m\b|met(?:er|re)s?\b)?`,
      String.raw`\b(?:heights?|lambai|tall)\b${NEAR}\b(\d{2,3}(?:\.\d)?)\s*(cm\b|centimet\w*)`,
      String.raw`\b(\d{2,3}(?:\.\d)?)\s*(cm\b|centimet\w*)(?=\s+(?:tall|height|lambai)\b)`
    ],
    read: (m) => {
      if (/\d\s*(?:feet|foot|ft)\b/i.test(m[0])) {
        const cm = Math.round(+m[1] * 30.48 + +(m[2] ?? 0) * 2.54);
        return measured(cm, [30, 250], `${cm} cm (${m[1]} ft ${m[2] ?? 0} in)`, true);
      }
      let v = +m[1];
      if (v < 3 && (!m[2] || /^m/i.test(m[2]))) v = Math.round(v * 100);
      return measured(v, [30, 250], `${v} cm`, !!m[2]);
    }
  },
  {
    key: 'bloodSugar',
    label: 'Blood Sugar',
    patterns: [
      String.raw`\b(?:blood sugar|sugar|glucose|rbs|fbs|ppbs)\b${gap('fasting|random|pp|post prandial|after (?:food|lunch|dinner|meals?)')}${N}${NOT_A_READING}\s*(mg)?`
    ],
    read: (m, clause) => {
      const kind = /\b(?:fasting|fbs|khali pet)\b/i.test(clause)
        ? ' (fasting)'
        : /\b(?:random|rbs)\b/i.test(clause)
          ? ' (random)'
          : /\b(?:pp|ppbs|post prandial|after (?:food|lunch|dinner|meals?))\b/i.test(clause)
            ? ' (after food)'
            : '';
      const text = `${+m[1]} mg/dL${kind}`;
      return measured(+m[1], [20, 600], text, !!m[2], text);
    }
  },
  {
    key: 'hemoglobin',
    label: 'Hemoglobin',
    patterns: [String.raw`\b(?:ha?emoglobin|hb)\b${gap()}${N}${NOT_A_READING}\s*(g\b|grams?|g\/dl)?`],
    read: (m) => measured(+m[1], [3, 22], `${+m[1]} g/dL`, !!m[2], `${+m[1]} g/dL`)
  },
  {
    key: 'vitaminD',
    label: 'Vitamin D',
    patterns: [String.raw`\bvitamin d3?\b${gap()}${N}${NOT_A_READING}(?!\s*(?:iu|units|mg|k\b))\s*(ng)?`],
    read: (m) => measured(+m[1], [2, 200], `${+m[1]} ng/mL`, !!m[2], `${+m[1]} ng/mL`)
  },
  {
    key: 'cholesterol',
    label: 'Cholesterol',
    patterns: [String.raw`\b(ldl|hdl)?(?: ?cholesterol\b|(?<=ldl|hdl)\b)${gap('total')}${N}${NOT_A_READING}`],
    read: (m) => {
      const text = `${m[1] ? `${m[1].toUpperCase()} ` : ''}${+m[2]} mg/dL`;
      return measured(+m[2], [15, 600], text, true, text);
    }
  },
  {
    key: 'plateletCount',
    label: 'Platelet Count',
    patterns: [String.raw`\bplatelets?(?: count)?\b${gap('count')}${N}${NOT_A_READING}`],
    read: (m) => {
      const n = +m[1] < 10 ? +m[1] * 100000 : +m[1] < 1000 ? +m[1] * 1000 : +m[1];
      const text = `${Math.round(n).toLocaleString('en-US')} /µL`;
      return measured(n, [5000, 1500000], text, true, text);
    }
  },
  {
    key: 'thyroid',
    label: 'Thyroid (TSH)',
    patterns: [String.raw`\b(?:tsh|thyroid stimulating hormone)\b${gap()}${N}${NOT_A_READING}`],
    read: (m) => measured(+m[1], [0.01, 150], `${+m[1]} mIU/L`, true, `${+m[1]} mIU/L`)
  }
];
const VITAL_RES = VITALS.map((vital) => ({ vital, res: vital.patterns.map((p) => new RegExp(p, 'i')) }));

// ---------- free-text rules ----------

const COMPLAINT =
  /\b(?:complain(?:s|ing|ed)? of|presents? with|presenting with|presented with|came in (?:with|for)|comes in with|came with|suffering from|here for|chief complaint(?: is| of)?|reason for (?:the )?visit(?: is)?|follow[ -]?up for|reports(?! (?:no|that)\b)|reporting)\s*:?\s+(.+)/i;

const ALLERGY_TO = /\ballerg(?:ic|y|ies)(?: (?:to|from)|\s*:)\s*(.+)/i;
const ALLERGY_HINDI = /(?:^|\s)((?:[\w-]+\s+){0,3}[\w-]+) se (?:bhi )?allerg/i;
const NO_ALLERGY =
  /\bno (?:known )?(?:drug |food |history of (?:any )?)?allerg(?:y|ies)(?! (?:to|from) (?!anything|any))\b|\bnkda\b|\ballerg(?:y|ies)\s*(?::|is|are)?\s*(?:none|nil)\b|\b(?:koi|kisi (?:cheez |dawai |bhi )?se|kuch bhi) allergy? nahi|\bnot allergic to (?:anything|any)|(?<!\bse )(?<!\bse bhi )\ballergy? nahi/i;

const STOPPED = /\b(?:stopped|discontinued?|quit|no longer (?:taking|on|takes)|off)\s+(?:taking\s+)?([a-z][\w-]+)/i;
const NOT_TAKING =
  /\b(?:not|isn't|never|no longer|don't|doesn't) (?:currently )?(?:taking|take|on|using)\s+(any\b|[a-z][\w-]+)|\bno (?:current |regular )?medications?\b|\bkoi dawai? nahi/i;
const TAKING =
  /\b(?:currently (?:taking|on|using)|current medications?(?: are| include| is)?:?|medications?(?: are| include|:)|(?:now |also |regularly )?(?:taking|takes)|(?:is|am|he's|she's|i'm) on)\s+(.+)/i;
const TAKING_HINDI = /(.+?)\s+(?:le|kha)\s+(?:raha|rahi|rahe|rahin)\b|(.+?)\s+(?:leta|leti|lete|khata|khati|khate)\s+(?:hoon|hu|hai|hain)\b/i;
const NOT_A_MEDICINE =
  /^(?:\d|oxygen|examination|exam|bed ?rest|rest|room air|leave|diet|food|khana|saans|dawai$|medicines?$|any\b|it\b|care|time|duty|deep|breath|steps|dialysis|the way)/i;
const FILLER_LEAD =
  /^(?:(?:main|mein|me|hum|patient|abhi|roz|daily|wo|woh|ye|yeh|mujhe|use|usko|unko|inko|unhe|inhe|ko|aur|bhi|mera|meri|i|am|tablet|tab|haan|ji|hai|ke)\s+)+/i;

const DIAGNOSIS =
  /\b(?:(secondary|differential) )?(?:diagnosis(?: is| of| as)?|diagnosed (?:with|as)|impression(?: is| of)?|likely|probably|probable|suspect(?:ed|ing)?|provisional(?:ly)?)\s*[:,-]?\s+(.+)/i;
const DIAGNOSIS_HINDI = /^(.+?)\s+lag(?:ta|ti|\s+rah[ai]) hai\b/i;

const RX_TRIGGER =
  /\b(?:prescrib(?:e|ed|ing)|start(?:ing)?(?: him| her| you| them)?(?: on)?|i(?:'ll| will| am) giv(?:e|ing)|give|advis(?:e|ed|ing)(?= (?:tab|tablet|cap|syrup)\b)|rx:?|take|tab|tablet|capsule|syrup)\s+(.+)/i;
const RX_HINDI = /^(.+?)\s+(?:lena|lijiye|lijiyega|de raha|de rahi|dena)\b/i;
const DOSE = /\b\d+(?:\.\d+)?\s*(?:mg|mcg|micrograms?|milligrams?|ml|g|grams?|iu|units?)\b/i;
const FREQUENCIES: [string, RegExp][] = [
  ['Three times a day', /\b(?:3 times|thrice|tds|tid|3 baar)(?: (?:a|per) day| daily| din (?:mein|me))?\b/i],
  ['Four times a day', /\b(?:4 times|qid|4 baar)(?: (?:a|per) day| daily| din (?:mein|me))?\b/i],
  ['Twice a day', /\b(?:twice|2 times|bd|bid|2 baar)(?: (?:a|per) day| daily| din (?:mein|me))?\b|\bsubah (?:aur )?shaam\b/i],
  ['As needed', /\b(?:as needed|as required|sos|prn|when required|zaroorat)\b/i],
  ['Once daily (night)', /\b(?:at (?:night|bedtime)|raat (?:ko|mein|me))\b/i],
  ['Once daily (morning)', /\b(?:in the morning|every morning|subah)\b/i],
  ['Once daily', /\b(?:once|1 time|od|1 baar)(?: (?:a|per) day| daily)?\b|\bdaily\b|\broz\b/i]
];
const RX_INSTRUCTION =
  /\b(?:after|before|with|on an empty) (?:food|meals?|breakfast|lunch|dinner|stomach)\b|\bkhane ke (?:baad|pehle)\b/i;

const UNITS: Record<string, string> = { din: 'day', dino: 'day', hafte: 'week', hafta: 'week', haftey: 'week', mahine: 'month', mahina: 'month', saal: 'year', ghante: 'hour', ghanta: 'hour', hr: 'hour', hrs: 'hour', yr: 'year', yrs: 'year' };
const span = (qty: string, unit: string) => {
  const q = /^(?:a|an)$/i.test(qty) ? '1' : qty.toLowerCase();
  const u = unit.toLowerCase();
  const base = UNITS[u] ?? u.replace(/s$/, '');
  return `${q} ${base}${q === '1' ? '' : 's'}`;
};

const DURATIONS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/\b(?:for|since|over|from) (?:the )?(?:past |last |about |around )?(\d+|a|an|few|couple of) ?(hours?|hrs?|days?|weeks?|months?|years?|yrs?)\b/i, (m) => span(m[1], m[2])],
  [/\b(?:pichle )?(\d+) ?(din|dino|hafte|hafta|haftey|mahine|mahina|saal|ghante|ghanta) se\b/i, (m) => span(m[1], m[2])],
  [/\b(\d+) ?(hours?|days?|weeks?|months?) se\b/i, (m) => span(m[1], m[2])],
  [/\b(?:since|for|over) (?:the )?(?:last|past) (day|week|month|year)\b/i, (m) => span('1', m[1])],
  [/\bpichle (hafte|mahine) se\b/i, (m) => span('1', m[1])],
  [/\bsince yesterday\b|\bkal se\b/i, () => '1 day'],
  [/\bsince (?:this )?morning\b|\bsubah se\b/i, () => 'Since this morning']
];

const NEXT_VISIT: RegExp[] = [
  /\b(?:follow[ -]?up|review|come back|return|see (?:you|me|him|her)|next visit|revisit|recheck|visit again)\b.{0,20}?\b(?:in|after) (\d+|a|an) (days?|weeks?|months?)\b/i,
  /\b(\d+) (din|hafte|hafta|mahine) (?:baad|mein) .{0,15}?\b(?:aana|aaiye|aao|dikha\w*|milte|follow)/i,
  /\b(?:aana|aaiye|dikhana|dikhaiye|follow[ -]?up) (\d+) (din|hafte|hafta|mahine) (?:baad|mein)/i,
  /\b(?:follow[ -]?up|review|come back|see you|revisit) (tomorrow)\b/i
];

/** Anything named after these words is a plan or a disease name, not a symptom the patient has. */
const NOT_REPORTED =
  /\b(?:diagnosis|diagnosed|impression|prescrib\w*|sos|as needed|check for|look for|watch for|screen\w* for|test for|risk of|if|in case|agar|come back if|return if)\b/i;
const REMEDY_AFTER = /^\s*(?:syrup|drops?|tablets?|medicines?|lozenges?|ki dawai?)\b/i;

const SEVERITY = /\b(mild|moderate|severe|halk[ai]|bahut (?:tez|zyada)|tez|slight)\b/gi;

// ---------- main ----------

export function extractFields(rawText: string, now = new Date()): ExtractedField[] {
  if (!rawText.trim()) return [];

  const statements = toStatements(normalise(rawText));
  const clauses: Clause[] = statements.flatMap(({ text, evidence, speaker }) =>
    clausesOf(text).map((c) => ({ text: c, evidence, family: FAMILY_RE.test(c), byPatient: speaker === 'patient' }))
  );

  const out: ExtractedField[] = [];
  const add = (key: FormKey, label: string, r: Reading | undefined) => {
    if (!r?.formValue) return;
    const { value, formValue, score, note, evidence } = r;
    out.push({ key, label, value, formValue, confidenceScore: score, note, evidence });
  };
  const text = (value: string, score: number, evidence: string, note?: string): Reading => ({
    value,
    formValue: value,
    score,
    note,
    evidence
  });

  // --- Numeric readings: the last thing said wins ---
  for (const { vital, res } of VITAL_RES) {
    const found: Reading[] = [];
    for (const { text: c, evidence, family, byPatient } of clauses) {
      if (family) continue;
      for (const re of res) {
        const all = [...c.matchAll(new RegExp(re.source, 'gi'))];
        if (!all.length) continue;
        for (const m of all) {
          if (TARGET.test(c.slice(0, (m.index ?? 0) + m[0].length))) continue;
          const reading = vital.read(m as RegExpExecArray, c);
          if (reading.score >= AUTO_FILL_SCORE && EARLIER.test(c)) {
            reading.score = 70;
            reading.note = 'May be an earlier reading, please confirm';
          }
          if (reading.score >= AUTO_FILL_SCORE && byPatient) {
            reading.score = 74;
            reading.note = 'Reported by the patient, please confirm';
          }
          found.push({ ...reading, evidence });
        }
        break;
      }
    }
    const last = found[found.length - 1];
    if (last && new Set(found.map((f) => f.formValue)).size > 1 && last.score >= AUTO_FILL_SCORE) {
      last.score = 78;
      last.note = `Also heard ${found.filter((f) => f.formValue !== last.formValue).map((f) => f.value).join(', ')}`;
    }
    add(vital.key, vital.label, last);
  }

  // --- Symptoms, denials, duration and severity ---
  const present = new Map<string, string>(); // label -> evidence
  const denied = new Map<string, string>();
  let duration: Reading | undefined;
  let severity: Reading | undefined;

  for (const { text: c, evidence, family } of clauses) {
    if (family) continue;
    let masked = c;
    let positiveHere = false;
    const notReported = NOT_REPORTED.exec(c);
    const namesDisease = DIAGNOSIS_HINDI.test(c);
    const forPurpose = DOSE.test(c) ? /\bfor\b(?! (?:\d|the (?:last|past)))/i.exec(c) : null;
    for (const [label, re] of SYMPTOM_RES) {
      for (const m of [...masked.matchAll(re)]) {
        const at = m.index ?? 0;
        masked = masked.slice(0, at) + '_'.repeat(m[0].length) + masked.slice(at + m[0].length);
        if (notReported && notReported.index < at) continue;
        if (forPurpose && forPurpose.index < at) continue;
        if (namesDisease || REMEDY_AFTER.test(c.slice(at + m[0].length))) continue;
        if (/\ballerg/i.test(c) && /rash|itching|swelling/i.test(label)) continue;
        // Phrases such as "bhookh nahi" already contain their own "nahi"
        if (isNegated(c, at, m[0].length)) {
          present.delete(label);
          denied.set(label, evidence);
        } else {
          denied.delete(label);
          present.set(label, evidence);
          positiveHere = true;
        }
      }
    }

    const medicineTalk = DOSE.test(c) || /\bprescrib|\b(?:twice|thrice) (?:a day|daily)/i.test(c);
    const aboutSymptoms = positiveHere || /^symptoms for\b|\b(?:complain|problem|takleef|dikkat|it started|started)\b/i.test(c);
    const planTalk = /\b(?:rest|avoid|take|advis\w*|follow|review|come back|continue|baad|lena|aaram)\b/i.test(c);
    if (!medicineTalk && !planTalk) {
      for (const [re, read] of DURATIONS) {
        const m = c.match(re);
        if (!m) continue;
        const standalone = c.split(' ').length <= 6 && !/\b(?:diabet|hypertens|taking|smok|allerg)/i.test(c);
        if (aboutSymptoms || standalone) duration = text(read(m), 93, evidence);
        break;
      }
    }
    for (const m of c.matchAll(SEVERITY)) {
      if (/\ballerg|\bexercise\b|\bexertion\b(?!.*\bsevere\b)/i.test(c.slice(m.index, (m.index ?? 0) + 30))) continue;
      if (!positiveHere && !/\bseverity\b|\bpain\b|\bdard\b/i.test(c)) continue;
      if (isNegated(c, m.index ?? 0, m[0].length)) continue;
      const w = m[0].toLowerCase();
      const level = /mild|slight|halk/.test(w) ? 'Mild' : w === 'moderate' ? 'Moderate' : 'Severe';
      severity = text(level, /^(?:mild|moderate|severe)$/.test(w) ? 90 : 82, evidence);
    }
  }
  // "dry cough" already covers "cough"
  if (present.has('Dry cough') || present.has('Productive cough')) present.delete('Cough');
  const symptoms = [...present.keys()];

  // --- Chief complaint ---
  let reason: Reading | undefined;
  for (const { text: c, evidence, family } of clauses) {
    const m = c.match(COMPLAINT);
    if (reason || family || !m || isNegated(c, m.index ?? 0, 0) || /^(?:no|any)\b/i.test(m[1])) continue;
    const v = freeText(m[1].replace(DURATION_TAIL, '')).replace(FILLER_LEAD, '');
    // Hindi sentences read better as a list of the symptoms found in them
    if (/\b(?:mujhe|mera|meri|hai|hain|hoon|doctor)\b/i.test(v)) continue;
    if (v.length > 2) reason = text(cap(v), v.split(' ').length <= 12 ? 92 : 80, evidence);
  }
  if (!reason && symptoms.length)
    reason = text(cap(joinWords(symptoms.slice(0, 3)).toLowerCase()), 82, present.get(symptoms[0]) ?? '');

  add('reasonForVisit', 'Chief Complaint', reason);
  if (symptoms.length)
    add('symptoms', 'Symptoms', {
      value: symptoms.join(', '),
      formValue: symptoms.join('|'),
      score: 91,
      evidence: unique([...present.values()]).join(' · ')
    });
  add('durationOfSymptoms', 'Duration of Symptoms', duration);
  add('severityLevel', 'Severity', severity);
  if (denied.size)
    add(
      'additionalSymptomNotes',
      'Denied Symptoms',
      text(`Denies: ${[...denied.keys()].join(', ').toLowerCase()}`, 88, unique([...denied.values()]).join(' · '))
    );

  // --- Allergies ---
  let allergies: string[] = [];
  let notAllergic: string[] = [];
  let noAllergies = false;
  let allergyEvidence = '';
  for (const { text: c, evidence, family } of clauses) {
    if (family || !/allerg|nkda/i.test(c)) continue;
    allergyEvidence = evidence;
    if (NO_ALLERGY.test(c)) {
      noAllergies = true;
      allergies = [];
      continue;
    }
    const en = c.match(ALLERGY_TO);
    const hi = en ? null : c.match(ALLERGY_HINDI);
    if (!en && !hi) continue;
    const raw = en ? freeText(en[1]) : tidy(hi![1].replace(FILLER_LEAD, ''));
    const names = raw
      .replace(/\s+(?:nahi|hai|since|which|causing|causes|and (?:it|gets?|develops?))\b.*$/i, '')
      .split(/\s*,\s*|\s+(?:and|or|aur|ya)\s+/i)
      .map(tidy)
      .filter((n) => n && !/^(?:any|anything|kya)$/i.test(n))
      .map(cap);
    if (!names.length) continue;
    const at = en ? en.index ?? 0 : (hi!.index ?? 0) + hi![0].length - 6;
    const negative = en
      ? isNegated(c, at, 0) || /\bnahi\b/i.test(c.slice(at))
      : /\bnahi\b/i.test(c.slice(at));
    if (negative) {
      notAllergic = unique([...notAllergic, ...names]);
      allergies = allergies.filter((a) => !names.some((n) => n.toLowerCase() === a.toLowerCase()));
    } else {
      allergies = unique([...allergies, ...names]);
      notAllergic = notAllergic.filter((a) => !names.some((n) => n.toLowerCase() === a.toLowerCase()));
      noAllergies = false;
    }
  }
  if (allergies.length) add('allergies', 'Allergies', text(allergies.join(', '), 90, allergyEvidence));
  else if (noAllergies) add('allergies', 'Allergies', text('No known allergies', 95, allergyEvidence));
  else if (notAllergic.length)
    add('allergies', 'Allergies', text(`No allergy to ${notAllergic.join(', ')}`, 88, allergyEvidence));

  // --- Current medicines ---
  let meds: string[] = [];
  let noMeds = false;
  let medEvidence = '';
  const medChanges: string[] = [];
  const dropMed = (name: string) =>
    (meds = meds.filter((x) => !x.toLowerCase().includes(name.toLowerCase())));
  for (const { text: c, evidence, family } of clauses) {
    if (family) continue;
    const not = c.match(NOT_TAKING);
    if (not) {
      medEvidence = evidence;
      if (!not[1] || /^any$/i.test(not[1])) {
        meds = [];
        noMeds = true;
      } else if (!NOT_A_MEDICINE.test(not[1])) {
        dropMed(not[1]);
        medChanges.push(`Not taking ${not[1]}`);
      }
      continue;
    }
    let rest = c;
    const stop = c.match(STOPPED);
    if (stop && !/^(?:smoking|drinking|alcohol|work|eating|the|it)$/i.test(stop[1])) {
      dropMed(stop[1]);
      medChanges.push(`Stopped ${stop[1]}`);
      medEvidence = evidence;
      // "stopped aspirin and now takes clopidogrel"
      const then = c.slice((stop.index ?? 0) + stop[0].length).match(/\b(?:and|now|switched to)\b.*$/i);
      if (!then) continue;
      rest = then[0];
    }
    const m = rest.match(TAKING);
    const hi = m ? null : rest.match(TAKING_HINDI);
    if (!m && !hi) continue;
    if (m ? isNegated(rest, m.index ?? 0, 0) : /\bnahi\b/i.test(rest)) continue;
    const v = m
      ? freeText(m[1])
      : tidy((hi![1] ?? hi![2]).replace(FILLER_LEAD, '').replace(/\s+(?:ki )?(?:dawai|tablet|goli)$/i, ''));
    if (!v || NOT_A_MEDICINE.test(v)) continue;
    meds = unique([...meds, cap(v)]);
    noMeds = false;
    medEvidence = evidence;
  }
  if (meds.length) add('currentMedications', 'Current Medications', text(meds.join('; '), 86, medEvidence));
  else if (noMeds) add('currentMedications', 'Current Medications', text('No current medications', 92, medEvidence));
  if (medChanges.length)
    add('patientConditionNotes', 'Medication Changes', text(unique(medChanges).join('; '), 84, medEvidence));

  // --- Diagnosis ---
  let primary: Reading | undefined;
  let secondary: Reading | undefined;
  for (const { text: c, evidence, family, byPatient } of clauses) {
    if (family || byPatient) continue;
    const m = c.match(DIAGNOSIS);
    const hi = m ? null : c.match(DIAGNOSIS_HINDI);
    if (!m && !hi) continue;
    const phrase = m ? m[2] : hi![1];
    // "diagnosed with diabetes 5 years ago" is history
    if (/\b(?:years? ago|saal pehle|in (?:19|20)\d\d|since (?:19|20)\d\d)\b/i.test(c)) continue;
    if (m && isNegated(c, m.index ?? 0, 0)) continue;
    if (/^(?:no|not|unlikely|pending|unclear)\b|\b(?:ruled out|unlikely|nahi)\b/i.test(phrase)) continue;
    const v = freeText(phrase.replace(FILLER_LEAD, '')).replace(/^(?:is |to be |has |have |due to |a |an )/i, '');
    if (v.length < 3) continue;
    const unsure = m ? /^(?:likely|probabl|suspect|provisional)/i.test(m[0]) : true;
    const reading = text(unsure && !/^suspect/i.test(v) ? `Suspected ${v}` : cap(v), unsure ? 82 : 86, evidence);
    if (m?.[1]) secondary = reading;
    else primary = reading;
  }
  add('primaryDiagnosis', 'Primary Diagnosis', primary);
  add('secondaryDiagnosis', 'Secondary Diagnosis', secondary);

  // --- History ---
  const illness = new Map<string, string>();
  const noIllness = new Map<string, string>();
  const surgeries = new Map<string, string>();
  const familyHistory = new Map<string, string>();
  for (const { text: c, evidence, family } of clauses) {
    const conditions: string[] = [];
    for (const [label, re] of CONDITION_RES) {
      for (const m of [...c.matchAll(re)]) {
        conditions.push(label);
        if (family) continue;
        if (isNegated(c, m.index ?? 0, m[0].length)) {
          illness.delete(label);
          noIllness.set(label, evidence);
        } else if (
          !/\b(?:screen|test for|risk of|prevent|check for|suspect\w*|likely|probabl\w*|diagnosis|impression)\b/i.test(c) &&
          (!/\bdiagnosed\b/i.test(c) || /\b(?:ago|pehle|since|in (?:19|20)\d\d)\b/i.test(c))
        ) {
          noIllness.delete(label);
          illness.set(label, evidence);
        }
      }
    }
    if (family) {
      const symptomNoted = /\bhistory\b/i.test(c);
      if (conditions.length || symptomNoted) familyHistory.set(cap(tidy(c)), evidence);
      continue;
    }
    if (/\bno (?:previous |past |prior |history of )?(?:surger|operation)|\b(?:operation|surgery) nahi/i.test(c)) {
      surgeries.set('None', evidence);
      continue;
    }
    const op =
      c.match(/\b(?:underwent|had (?:an? |his |her |my )?(?=.*(?:surger|operation|ectomy|bypass|replacement)))\s*(.+)/i) ??
      c.match(/\b(\w+ectomy\b.*|(?:[\w-]+ ){0,2}(?:surgery|operation|bypass)\b(?: in \d{4})?)/i);
    if (op && !/\b(?:needs?|requires?|plan\w*|advis\w*|may|might|consider)\b/i.test(c) && !isNegated(c, op.index ?? 0, 0)) {
      const v = freeText(op[1].replace(FILLER_LEAD, ''));
      if (v) surgeries.set(cap(v), evidence);
    }
  }
  if (illness.size)
    add('pastIllness', 'Past Illness', text([...illness.keys()].join('; '), 87, [...illness.values()][0]));
  else if (noIllness.size)
    add(
      'pastIllness',
      'Past Illness',
      text(`No history of ${[...noIllness.keys()].join(', ').toLowerCase()}`, 85, [...noIllness.values()][0])
    );
  if (surgeries.size)
    add('previousSurgeries', 'Previous Surgeries', text([...surgeries.keys()].join('; '), 84, [...surgeries.values()][0]));
  if (familyHistory.size)
    add('familyMedicalHistory', 'Family History', text([...familyHistory.keys()].join('. '), 85, [...familyHistory.values()][0]));

  // --- Prescriptions ---
  const rx = new Map<string, { item: Prescription; evidence: string }>();
  for (const { text: c, evidence, family, byPatient } of clauses) {
    if (family || byPatient || /\b(?:taking|takes|currently on|le rah[aie])\b/i.test(c)) continue;
    const m = c.match(RX_TRIGGER);
    const hi = m ? null : c.match(RX_HINDI);
    if (!m && !hi) continue;
    if (m ? isNegated(c, m.index ?? 0, 0) : /\bnahi\b|\bmat\b/i.test(c)) continue;
    const body = m ? m[1] : hi![1];
    const explicit = !!m && /^(?:prescrib|rx|tab|capsule|syrup)/i.test(m[0]);
    for (const part of body.split(/,?\s+(?:and|aur|plus|along with)\s+(?=(?:tab |tablet )?[a-z][\w-]+ \d+(?:\.\d+)? ?(?:mg|mcg|ml|g|iu)\b)/i)) {
      const dose = part.match(DOSE)?.[0] ?? '';
      const frequency = FREQUENCIES.find(([, re]) => re.test(part));
      if (!dose && !(explicit && frequency) && !(m && /^prescrib/i.test(m[0]))) continue;
      const name = tidy(
        part
          .split(DOSE)[0]
          .split(frequency?.[1] ?? /$^/)[0]
          .replace(/\s+(?:for|x)\s+.*$/i, '')
          .replace(FILLER_LEAD, '')
          .replace(/^(?:tab(?:let)?|cap(?:sule)?|syrup|inj(?:ection)?)\.?\s+/i, '')
      );
      if (!name || name.split(' ').length > 5 || NOT_A_MEDICINE.test(name)) continue;
      const days = part.match(/\b(?:for |x )?(\d+) ?(days?|weeks?|months?|din|hafte|mahine)\b/i);
      rx.set(name.toLowerCase(), {
        evidence,
        item: {
          medicineName: cap(name),
          dosage: dose,
          frequency: frequency?.[0] ?? '',
          duration: days ? span(days[1], days[2]) : '',
          instructions: cap(part.match(RX_INSTRUCTION)?.[0] ?? '')
        }
      });
    }
  }
  if (rx.size) {
    const items = [...rx.values()];
    add('prescriptions', 'Prescription', {
      value: items
        .map(({ item: r }) => [r.medicineName, r.dosage, r.frequency.toLowerCase(), r.duration].filter(Boolean).join(', '))
        .join(' · '),
      formValue: JSON.stringify(items.map((i) => i.item)),
      score: items.every(({ item }) => item.dosage) ? 88 : 72,
      note: items.every(({ item }) => item.dosage) ? undefined : 'Dose was not heard',
      evidence: items.map((i) => i.evidence).join(' · ')
    });
  }

  // --- Plan ---
  let next: Reading | undefined;
  const observations = new Map<string, string>();
  const advice = new Map<string, string>();
  const instructions = new Map<string, string>();
  for (const { text: c, evidence, family, byPatient } of clauses) {
    if (family || byPatient) continue;
    for (const re of NEXT_VISIT) {
      const m = c.match(re);
      if (!m) continue;
      const d = new Date(now);
      if (/tomorrow/i.test(m[1])) d.setDate(d.getDate() + 1);
      else {
        const [qty, unit] = span(m[1], m[2]).split(' ');
        if (unit.startsWith('month')) d.setMonth(d.getMonth() + +qty);
        else d.setDate(d.getDate() + +qty * (unit.startsWith('week') ? 7 : 1));
      }
      const pad = (n: number) => String(n).padStart(2, '0');
      const iso = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      next = { value: d.toDateString(), formValue: iso, score: 90, evidence };
      break;
    }
    const seen = c.match(/\b(?:on examination|o\/e|examination (?:shows|reveals)|i observe(?:d)?(?: that)?|observations?:?)\s*[,:]?\s*(.+)|((?:chest|lungs|abdomen|throat) (?:is |are )?(?:clear|soft|congested|tender|red)\b.*)/i);
    if (seen) observations.set(cap(tidy(seen[1] ?? seen[2])), evidence);
    if (/\b(?:come back|return|go to (?:the )?(?:emergency|hospital)|call (?:me|us|an ambulance)) (?:immediately |sooner )?if\b|\b(?:get|do|repeat|order) (?:an? )?[\w ]{0,20}\b(?:test|x-?ray|ecg|scan|cbc)\b/i.test(c))
      instructions.set(cap(tidy(c)), evidence);
    else if (/\b(?:avoid|drink (?:plenty|more|lots)|(?:advis\w*|should|please) (?:\w+ ){0,2}(?:rest|walk|exercise|diet|salt|water|fluids|steam|gargle)|less salt|steam (?:inhalation|lena)|gargle|aaram kar\w*|paani (?:zyada|khoob))\b/i.test(c))
      advice.set(cap(tidy(c)), evidence);
  }
  add('nextVisitDate', 'Next Visit', next);
  const joined = (key: FormKey, label: string, map: Map<string, string>, score: number) => {
    if (map.size) add(key, label, text([...map.keys()].join('. '), score, [...map.values()].join(' · ')));
  };
  joined('doctorObservations', 'Doctor Observations', observations, 85);
  joined('followUpInstructions', 'Follow-up Instructions', instructions, 83);
  joined('lifestyleAdvice', 'Lifestyle Advice', advice, 83);

  return out;
}
