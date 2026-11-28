/** Answers to the doctor's questions: what is denied must stay denied, and new complaints must stay present. */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { extractFields } from '../src/lib/extractFields.ts';

const fields = (text: string) => Object.fromEntries(extractFields(text).map((f) => [f.key, f.formValue]));
const symptoms = (text: string) => (fields(text).symptoms ?? '').split('|').filter(Boolean).sort();

describe('height and weight said in a longer sentence', () => {
  test('a real consultation: both measured in one sentence, a target weight in the next', () => {
    const f = fields(
      'Patient: Sir, I have a mild fever, So what can I do for?\n' +
        'Doctor: Okay, so your blood pressure is currently 120 by 90 and your heights and weight are measured as 173 centimeter and 80 kg weight you are currently having. ' +
        'So we will aim for a weight of 70 kg so that you can have at least minimum weight requirement for your body composition.'
    );
    assert.equal(f.bloodPressure, '120/90');
    assert.equal(f.height, '173');
    assert.equal(f.weight, '80');
    assert.equal(f.symptoms, 'Fever');
  });

  test('the unit can come before the word', () => {
    assert.equal(fields('80 kg weight').weight, '80');
    assert.equal(fields('He is 173 cm tall').height, '173');
    assert.equal(fields('He is 173 cm tall and weighs 80 kg').height, '173');
  });

  test('targets and changes are not readings', () => {
    for (const text of [
      'We will aim for a weight of 70 kg.',
      'He lost 5 kg weight.',
      'His weight has reduced by 5 kg.',
      'Weight gain of 3 kg this month.'
    ])
      assert.equal(fields(text).weight, undefined, text);
  });
});

describe('a patient question can carry a complaint', () => {
  test('the complaint before the question is kept', () => {
    assert.deepEqual(symptoms('Patient: I have chest pain, is it serious?'), ['Chest pain']);
  });

  test('a question alone records nothing', () => {
    assert.deepEqual(symptoms('Patient: Should I worry about chest pain?'), []);
    assert.deepEqual(symptoms('Patient: Doctor, is it because of the cough?'), []);
  });
});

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
