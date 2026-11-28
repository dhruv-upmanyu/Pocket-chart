/** Answers to the doctor's questions: what is denied must stay denied, and new complaints must stay present. */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { extractFields } from '../src/lib/extractFields.ts';

const fields = (text: string) => Object.fromEntries(extractFields(text).map((f) => [f.key, f.formValue]));
const symptoms = (text: string) => (fields(text).symptoms ?? '').split('|').filter(Boolean).sort();

describe('answers to yes/no questions', () => {
  test('"No" followed by the same word stays a denial', () => {
    for (const text of [
      'Doctor: Any fever?\nPatient: No fever.',
      'Doctor: Do you have fever?\nPatient: No fever.',
      'Doctor: Any fever?\nPatient: No, no fever.',
      'Doctor: Any fever?\nPatient: No, I don’t have fever.',
      'Doctor: Fever?\nPatient: No fever, doctor.'
    ]) {
      assert.deepEqual(symptoms(text), [], text);
      assert.match(fields(text).additionalSymptomNotes ?? '', /fever/i, text);
    }
  });

  test('the denial covers a repeated symptom of several words', () => {
    const text = 'Doctor: Any chest pain?\nPatient: No chest pain.';
    assert.deepEqual(symptoms(text), []);
    assert.match(fields(text).additionalSymptomNotes ?? '', /chest pain/i);
  });

  test('a new complaint after "No" is still recorded', () => {
    assert.deepEqual(symptoms('Doctor: Any fever?\nPatient: No, but I have a cough.'), ['Cough']);
    assert.deepEqual(symptoms('Doctor: Any fever?\nPatient: No, I have a headache.'), ['Headache']);
    assert.deepEqual(symptoms('Doctor: Any fever?\nPatient: No fever, just a cough.'), ['Cough']);
  });

  test('plain answers keep working', () => {
    assert.deepEqual(symptoms('Doctor: Any fever?\nPatient: No.'), []);
    assert.deepEqual(symptoms('Doctor: Any fever?\nPatient: Yes.'), ['Fever']);
    assert.deepEqual(symptoms('Doctor: Any fever?\nPatient: Yes, since yesterday.'), ['Fever']);
    assert.deepEqual(symptoms('Doctor: Bukhar hai?\nPatient: Nahi, bukhar nahi hai.'), []);
  });

  test('repeated denials of allergies, medicines and surgery record nothing new', () => {
    const allergy = fields('Doctor: Any allergies?\nPatient: No allergies.');
    assert.ok(!allergy.allergies || /^no\b/i.test(allergy.allergies), allergy.allergies);
    const medicines = fields('Doctor: Are you taking any medicines?\nPatient: No medicines.');
    assert.ok(!medicines.currentMedications || /^not\b|^no\b|none/i.test(medicines.currentMedications), medicines.currentMedications);
    const surgery = fields('Doctor: Any surgery before?\nPatient: No surgery.');
    assert.ok(!surgery.previousSurgeries || /^no\b|none/i.test(surgery.previousSurgeries), surgery.previousSurgeries);
  });
});
