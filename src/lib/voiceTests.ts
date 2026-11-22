/** Sentences for checking how well speech is heard and understood. */
import { extractFields, normalise, type FormKey } from './extractFields.ts';

export interface VoiceCase {
  id: string;
  language: 'English' | 'Hinglish' | 'Hindi' | 'Conversation';
  skill: string;
  say: string;
  /** Expected form values. null = must not be recorded */
  expect: Partial<Record<FormKey, string | null>>;
}

export const VOICE_CASES: VoiceCase[] = [
  { id: 'numbers', language: 'English', skill: 'Spoken numbers', say: 'Blood pressure one forty over ninety and heart rate one thirty', expect: { bloodPressure: '140/90', pulseRate: '130' } },
  { id: 'units', language: 'English', skill: 'Unit conversion', say: 'Temperature one oh two Fahrenheit. Weight one twenty pounds', expect: { temperature: '38.9', weight: '54.4' } },
  { id: 'duration', language: 'English', skill: 'Duration is not a reading', say: 'Fever for 3 days. Temperature 101 Fahrenheit', expect: { temperature: '38.3', durationOfSymptoms: '3 days' } },
  { id: 'denial', language: 'English', skill: 'Denied symptoms', say: 'Patient has a cough but denies fever and chest pain', expect: { symptoms: 'Cough', additionalSymptomNotes: 'Denies: chest pain, fever' } },
  { id: 'allergy', language: 'English', skill: 'Negated allergy', say: 'She is not allergic to penicillin', expect: { allergies: 'No allergy to Penicillin' } },
  { id: 'medicines', language: 'English', skill: 'Stopped medicines', say: 'He stopped warfarin and is not taking aspirin', expect: { currentMedications: null } },
  { id: 'correction', language: 'English', skill: 'Self-correction', say: 'Pulse one twenty, sorry, one ten', expect: { pulseRate: '110' } },
  { id: 'family', language: 'English', skill: 'Family is not the patient', say: 'Her mother has diabetes', expect: { pastIllness: null, familyMedicalHistory: 'Her mother has diabetes' } },
  { id: 'diagnosis', language: 'English', skill: 'Diagnosis', say: 'Pneumonia is ruled out. Diagnosis is acute bronchitis', expect: { primaryDiagnosis: 'Acute bronchitis' } },
  { id: 'hinglish-symptoms', language: 'Hinglish', skill: 'Symptoms', say: 'Mujhe teen din se bukhar aur khansi hai', expect: { symptoms: 'Fever|Cough', durationOfSymptoms: '3 days' } },
  { id: 'hinglish-denial', language: 'Hinglish', skill: 'Denial', say: 'Sir dard hai lekin ulti nahi hai', expect: { symptoms: 'Headache' } },
  { id: 'hinglish-numbers', language: 'Hinglish', skill: 'Hindi numbers', say: 'BP ek sau tees by assi hai', expect: { bloodPressure: '130/80' } },
  { id: 'hinglish-allergy', language: 'Hinglish', skill: 'Allergy', say: 'Mujhe dust se allergy hai', expect: { allergies: 'Dust' } },
  { id: 'hindi-symptoms', language: 'Hindi', skill: 'Symptoms', say: 'मुझे दो दिन से बुखार है और सिर दर्द है', expect: { symptoms: 'Fever|Headache', durationOfSymptoms: '2 days' } },
  { id: 'hindi-denial', language: 'Hindi', skill: 'Denial', say: 'बुखार नहीं है लेकिन खांसी है', expect: { symptoms: 'Cough' } },
  { id: 'hindi-vitals', language: 'Hindi', skill: 'Vitals', say: 'ब्लड प्रेशर 120 बाय 80 है', expect: { bloodPressure: '120/80' } },
  { id: 'answer-no', language: 'Conversation', skill: 'Question answered no', say: 'Doctor: Do you have chest pain?\nPatient: No.', expect: { symptoms: null } },
  { id: 'answer-yes', language: 'Conversation', skill: 'Question answered yes', say: 'Doctor: Any allergies?\nPatient: Yes, penicillin.', expect: { allergies: 'Penicillin' } },
  { id: 'only-doctor', language: 'Conversation', skill: 'Only the doctor prescribes', say: 'Patient: Prescribe tramadol 50 mg twice a day.', expect: { prescriptions: null } }
];

export interface CheckResult {
  key: FormKey;
  expected: string | null;
  actual?: string;
  ok: boolean;
}

export function checkUnderstanding(test: VoiceCase, heard: string): CheckResult[] {
  const got = extractFields(heard);
  return (Object.entries(test.expect) as [FormKey, string | null][]).map(([key, expected]) => {
    const actual = got.find((f) => f.key === key)?.formValue;
    const sorted = (v?: string) => v?.toLowerCase().split('|').sort().join('|');
    const ok = expected === null ? actual === undefined : sorted(actual) === sorted(expected);
    return { key, expected, actual, ok };
  });
}

/** Share of the words that were heard correctly (1 - word error rate), comparing after number and script folding. */
export function hearingAccuracy(said: string, heard: string) {
  const words = (s: string) =>
    normalise(s)
      .toLowerCase()
      .replace(/(\d)\/(\d)/g, '$1 over $2')
      .replace(/(?<!\d)\.|\.(?!\d)|[^\p{L}\p{M}\p{N}.\s]/gu, ' ')
      .split(/\s+/)
      .filter(Boolean);
  const a = words(said);
  const b = words(heard);
  if (!a.length) return 0;
  let previous = b.map((_, i) => i + 1);
  previous.unshift(0);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++)
      row.push(Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    previous = row;
  }
  return Math.max(0, Math.round((1 - previous[b.length] / a.length) * 100));
}
