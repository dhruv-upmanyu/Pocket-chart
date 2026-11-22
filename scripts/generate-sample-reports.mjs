// Generates the sample lab report PDFs in server/seed/reports/ (demo data only).
// Run: node scripts/generate-sample-reports.mjs
// Prints each file's size so src/data/mockData.ts can list them.
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT_DIR = new URL('../server/seed/reports/', import.meta.url);

const PATIENTS = {
  'P-10042': { name: 'Eleanor Vance', age: 68, sex: 'Female', doctor: 'Dr. Sarah Chen' },
  'P-10043': { name: 'James Holden', age: 42, sex: 'Male', doctor: 'Dr. Emily Rodriguez' },
  'P-10044': { name: 'Amos Burton', age: 35, sex: 'Male', doctor: 'Dr. Marcus Johnson' },
  'P-10045': { name: 'Naomi Nagata', age: 29, sex: 'Female', doctor: 'Dr. Sarah Chen' },
  'P-10046': { name: 'Chrisjen Avasarala', age: 72, sex: 'Female', doctor: 'Dr. Emily Rodriguez' }
};

// rows: [test, result, units, reference range, flag ('H' | 'L' | '')]
const REPORTS = [
{
  patientId: 'P-10042', slug: 'comprehensive-metabolic-panel', title: 'Comprehensive Metabolic Panel',
  department: 'Clinical Biochemistry', sample: 'Serum (fasting)', date: '2023-10-21',
  rows: [
  ['Glucose (Fasting)', '104', 'mg/dL', '70-99', 'H'],
  ['Urea Nitrogen (BUN)', '16', 'mg/dL', '7-20', ''],
  ['Creatinine', '0.9', 'mg/dL', '0.6-1.1', ''],
  ['Sodium', '139', 'mmol/L', '136-145', ''],
  ['Potassium', '4.3', 'mmol/L', '3.5-5.1', ''],
  ['Chloride', '102', 'mmol/L', '98-107', ''],
  ['Bicarbonate (CO2)', '25', 'mmol/L', '22-29', ''],
  ['Calcium', '9.4', 'mg/dL', '8.6-10.3', ''],
  ['Total Protein', '7.0', 'g/dL', '6.0-8.3', ''],
  ['Albumin', '4.1', 'g/dL', '3.5-5.0', ''],
  ['Bilirubin, Total', '0.6', 'mg/dL', '0.1-1.2', ''],
  ['ALT (SGPT)', '22', 'U/L', '7-35', ''],
  ['AST (SGOT)', '25', 'U/L', '10-35', ''],
  ['Alkaline Phosphatase', '88', 'U/L', '44-147', '']],

  interpretation: 'Fasting glucose mildly raised (impaired fasting glucose range). Kidney and liver function within normal limits.'
},
{
  patientId: 'P-10042', slug: 'vitamin-d', title: 'Vitamin D, 25-Hydroxy',
  department: 'Endocrinology & Immunoassay', sample: 'Serum', date: '2023-10-21',
  rows: [['25-Hydroxy Vitamin D', '24', 'ng/mL', '30-100', 'L']],
  interpretation: 'Vitamin D insufficiency (20-29 ng/mL). Supplementation and repeat testing in 3 months advised.'
},
{
  patientId: 'P-10042', slug: 'lipid-profile', title: 'Lipid Profile',
  department: 'Clinical Biochemistry', sample: 'Serum (12-hour fasting)', date: '2023-10-21',
  rows: [
  ['Total Cholesterol', '212', 'mg/dL', '<200', 'H'],
  ['LDL Cholesterol', '138', 'mg/dL', '<100', 'H'],
  ['HDL Cholesterol', '48', 'mg/dL', '>50', 'L'],
  ['Triglycerides', '130', 'mg/dL', '<150', ''],
  ['VLDL Cholesterol', '26', 'mg/dL', '5-40', ''],
  ['Total / HDL Ratio', '4.4', '', '<5.0', '']],

  interpretation: 'Raised total and LDL cholesterol with borderline-low HDL cholesterol.'
},
{
  patientId: 'P-10043', slug: 'lipid-profile', title: 'Lipid Profile',
  department: 'Clinical Biochemistry', sample: 'Serum (12-hour fasting)', date: '2023-10-23',
  rows: [
  ['Total Cholesterol', '236', 'mg/dL', '<200', 'H'],
  ['LDL Cholesterol', '160', 'mg/dL', '<100', 'H'],
  ['HDL Cholesterol', '38', 'mg/dL', '>40', 'L'],
  ['Triglycerides', '190', 'mg/dL', '<150', 'H'],
  ['VLDL Cholesterol', '38', 'mg/dL', '5-40', ''],
  ['Total / HDL Ratio', '6.2', '', '<5.0', 'H']],

  interpretation: 'High LDL cholesterol and triglycerides with low HDL cholesterol, consistent with mixed dyslipidemia.'
},
{
  patientId: 'P-10043', slug: 'hba1c', title: 'HbA1c (Glycated Hemoglobin)',
  department: 'Clinical Biochemistry', sample: 'Whole blood (EDTA)', date: '2023-10-23',
  rows: [
  ['HbA1c', '5.6', '%', '<5.7', ''],
  ['Estimated Average Glucose', '114', 'mg/dL', '-', '']],

  interpretation: 'Normal. No evidence of diabetes or prediabetes.'
},
{
  patientId: 'P-10043', slug: 'thyroid-profile', title: 'Thyroid Profile',
  department: 'Endocrinology & Immunoassay', sample: 'Serum', date: '2023-10-23',
  rows: [
  ['TSH', '1.8', 'mIU/L', '0.4-4.0', ''],
  ['Free T4', '1.2', 'ng/dL', '0.8-1.8', ''],
  ['Free T3', '3.1', 'pg/mL', '2.3-4.2', '']],

  interpretation: 'Thyroid function within normal limits.'
},
{
  patientId: 'P-10044', slug: 'comprehensive-metabolic-panel', title: 'Comprehensive Metabolic Panel',
  department: 'Clinical Biochemistry', sample: 'Serum (fasting)', date: '2023-10-23',
  rows: [
  ['Glucose (Fasting)', '90', 'mg/dL', '70-99', ''],
  ['Urea Nitrogen (BUN)', '14', 'mg/dL', '7-20', ''],
  ['Creatinine', '1.0', 'mg/dL', '0.7-1.3', ''],
  ['Sodium', '140', 'mmol/L', '136-145', ''],
  ['Potassium', '4.2', 'mmol/L', '3.5-5.1', ''],
  ['Chloride', '101', 'mmol/L', '98-107', ''],
  ['Bicarbonate (CO2)', '26', 'mmol/L', '22-29', ''],
  ['Calcium', '9.6', 'mg/dL', '8.6-10.3', ''],
  ['Total Protein', '7.2', 'g/dL', '6.0-8.3', ''],
  ['Albumin', '4.5', 'g/dL', '3.5-5.0', ''],
  ['Bilirubin, Total', '0.8', 'mg/dL', '0.1-1.2', ''],
  ['ALT (SGPT)', '28', 'U/L', '7-56', ''],
  ['AST (SGOT)', '24', 'U/L', '10-40', ''],
  ['Alkaline Phosphatase', '70', 'U/L', '44-147', '']],

  interpretation: 'All values within reference ranges.'
},
{
  patientId: 'P-10044', slug: 'complete-blood-count', title: 'Complete Blood Count (CBC)',
  department: 'Hematology', sample: 'Whole blood (EDTA)', date: '2023-10-23',
  rows: [
  ['Hemoglobin', '14.9', 'g/dL', '13.5-17.5', ''],
  ['Red Blood Cells', '5.0', 'million/µL', '4.5-5.9', ''],
  ['Hematocrit', '44', '%', '41-53', ''],
  ['MCV', '88', 'fL', '80-100', ''],
  ['White Blood Cells', '6,800', '/µL', '4,000-11,000', ''],
  ['Platelets', '250,000', '/µL', '150,000-400,000', ''],
  ['ESR', '8', 'mm/hr', '0-15', '']],

  interpretation: 'Normal blood count.'
},
{
  patientId: 'P-10044', slug: 'vitamin-b12-and-d', title: 'Vitamin B12 & Vitamin D',
  department: 'Endocrinology & Immunoassay', sample: 'Serum', date: '2023-10-23',
  rows: [
  ['Vitamin B12', '310', 'pg/mL', '200-900', ''],
  ['25-Hydroxy Vitamin D', '18', 'ng/mL', '30-100', 'L']],

  interpretation: 'Vitamin D deficiency (below 20 ng/mL). Vitamin B12 within range.'
},
{
  patientId: 'P-10045', slug: 'cardiac-markers', title: 'Cardiac Markers',
  department: 'Clinical Biochemistry', sample: 'Serum', date: '2023-10-05',
  rows: [
  ['Troponin I (high-sensitivity)', '<0.01', 'ng/mL', '<0.04', ''],
  ['CK-MB', '1.8', 'ng/mL', '<5.0', ''],
  ['NT-proBNP', '45', 'pg/mL', '<125', '']],

  interpretation: 'No biochemical evidence of heart muscle injury or heart failure.'
},
{
  patientId: 'P-10045', slug: 'electrolytes-and-thyroid', title: 'Electrolytes & Thyroid Function',
  department: 'Clinical Biochemistry', sample: 'Serum', date: '2023-10-05',
  rows: [
  ['Sodium', '140', 'mmol/L', '136-145', ''],
  ['Potassium', '4.1', 'mmol/L', '3.5-5.1', ''],
  ['Magnesium', '2.0', 'mg/dL', '1.7-2.2', ''],
  ['Calcium', '9.3', 'mg/dL', '8.6-10.3', ''],
  ['TSH', '2.4', 'mIU/L', '0.4-4.0', ''],
  ['Free T4', '1.3', 'ng/dL', '0.8-1.8', '']],

  interpretation: 'Electrolytes and thyroid function within normal limits.'
},
{
  patientId: 'P-10045', slug: 'complete-blood-count', title: 'Complete Blood Count (CBC)',
  department: 'Hematology', sample: 'Whole blood (EDTA)', date: '2023-10-05',
  rows: [
  ['Hemoglobin', '11.2', 'g/dL', '12.0-15.5', 'L'],
  ['Red Blood Cells', '4.3', 'million/µL', '4.1-5.1', ''],
  ['Hematocrit', '34', '%', '36-46', 'L'],
  ['MCV', '76', 'fL', '80-100', 'L'],
  ['White Blood Cells', '7,200', '/µL', '4,000-11,000', ''],
  ['Platelets', '310,000', '/µL', '150,000-400,000', ''],
  ['Ferritin', '9', 'ng/mL', '15-150', 'L']],

  interpretation: 'Mild microcytic anemia with low ferritin, consistent with iron deficiency.'
},
{
  patientId: 'P-10046', slug: 'diabetes-panel', title: 'Diabetes Panel',
  department: 'Clinical Biochemistry', sample: 'Whole blood (EDTA) and serum', date: '2023-10-20',
  rows: [
  ['HbA1c', '8.1', '%', '<7.0 (treatment target)', 'H'],
  ['Estimated Average Glucose', '186', 'mg/dL', '-', ''],
  ['Glucose (Fasting)', '162', 'mg/dL', '70-99', 'H']],

  interpretation: 'HbA1c above the treatment target for diabetes. Fasting glucose raised.'
},
{
  patientId: 'P-10046', slug: 'kidney-function', title: 'Kidney Function Test',
  department: 'Clinical Biochemistry', sample: 'Serum and spot urine', date: '2023-10-20',
  rows: [
  ['Urea Nitrogen (BUN)', '18', 'mg/dL', '7-20', ''],
  ['Creatinine', '1.0', 'mg/dL', '0.6-1.1', ''],
  ['eGFR', '68', 'mL/min/1.73m²', '>60', ''],
  ['Uric Acid', '5.1', 'mg/dL', '2.4-6.0', ''],
  ['Urine Albumin/Creatinine Ratio', '24', 'mg/g', '<30', '']],

  interpretation: 'Kidney function adequate for age (eGFR stage G2). No significant albumin in the urine.'
},
{
  patientId: 'P-10046', slug: 'thyroid-profile', title: 'Thyroid Profile',
  department: 'Endocrinology & Immunoassay', sample: 'Serum', date: '2023-10-20',
  rows: [
  ['TSH', '5.6', 'mIU/L', '0.4-4.0', 'H'],
  ['Free T4', '1.0', 'ng/dL', '0.8-1.8', '']],

  interpretation: 'Mildly raised TSH with normal free T4. Suggests under-replaced hypothyroidism; repeat in 6 weeks.'
},
{
  patientId: 'P-10046', slug: 'lipid-profile', title: 'Lipid Profile',
  department: 'Clinical Biochemistry', sample: 'Serum (12-hour fasting)', date: '2023-10-20',
  rows: [
  ['Total Cholesterol', '178', 'mg/dL', '<200', ''],
  ['LDL Cholesterol', '96', 'mg/dL', '<100', ''],
  ['HDL Cholesterol', '52', 'mg/dL', '>50', ''],
  ['Triglycerides', '148', 'mg/dL', '<150', ''],
  ['VLDL Cholesterol', '30', 'mg/dL', '5-40', '']],

  interpretation: 'Lipid levels within target.'
}];


// ---------- minimal single-page PDF writer (Helvetica, WinAnsi text) ----------

const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

function page() {
  const ops = [];
  return {
    text(x, y, str, { size = 9.5, bold = false, color = [0.12, 0.16, 0.23] } = {}) {
      ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${color.join(' ')} rg ${x} ${y} Td (${esc(str)}) Tj ET`);
    },
    line(x1, y1, x2, y2, gray = 0.8, width = 0.6) {
      ops.push(`${gray} G ${width} w ${x1} ${y1} m ${x2} ${y2} l S`);
    },
    rect(x, y, w, h, color) {
      ops.push(`${color.join(' ')} rg ${x} ${y} ${w} ${h} re f`);
    },
    content: () => ops.join('\n')
  };
}

function wrap(text, maxChars) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    if ((line + ' ' + word).trim().length > maxChars) {
      lines.push(line);
      line = word;
    } else line = (line + ' ' + word).trim();
  }
  if (line) lines.push(line);
  return lines;
}

function buildPdf(title, content) {
  const objects = [
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 4 0 R >>',
  `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`,
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  `<< /Title (${esc(title)}) /Producer (MedScribe AI sample report generator) >>`];

  let pdf = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

const fmt = (iso) => {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};

function renderReport(r, index) {
  const p = PATIENTS[r.patientId];
  const pg = page();
  const gray = [0.4, 0.45, 0.52];
  const red = [0.75, 0.1, 0.1];

  // Header
  pg.rect(0, 792, 595, 50, [0.93, 0.95, 0.99]);
  pg.text(50, 818, 'MedScribe General Hospital', { size: 15, bold: true, color: [0.11, 0.3, 0.75] });
  pg.text(50, 802, `Department of ${r.department}  |  Laboratory Services`, { size: 9, color: gray });
  pg.text(390, 818, 'SAMPLE REPORT', { size: 10, bold: true, color: red });
  pg.text(390, 804, 'For software testing only', { size: 8, color: gray });

  pg.text(50, 760, r.title.toUpperCase(), { size: 13, bold: true });

  // Patient and sample details
  const reportId = `LAB-${r.date.replace(/-/g, '')}-${String(index + 1).padStart(3, '0')}`;
  const left = [['Patient Name', p.name], ['Patient ID', r.patientId], ['Age / Sex', `${p.age} / ${p.sex}`], ['Referred By', p.doctor]];
  const right = [['Report ID', reportId], ['Sample Type', r.sample], ['Collected On', `${fmt(r.date)} 08:00`], ['Reported On', `${fmt(r.date)} 16:30`]];
  left.forEach(([k, v], i) => {
    pg.text(50, 735 - i * 15, k, { size: 9, color: gray });
    pg.text(130, 735 - i * 15, v, { size: 9.5 });
  });
  right.forEach(([k, v], i) => {
    pg.text(320, 735 - i * 15, k, { size: 9, color: gray });
    pg.text(400, 735 - i * 15, v, { size: 9.5 });
  });
  pg.line(50, 672, 545, 672);

  // Results table
  const cols = [50, 235, 300, 385, 510];
  pg.rect(50, 645, 495, 18, [0.94, 0.95, 0.97]);
  ['TEST', 'RESULT', 'UNITS', 'REFERENCE RANGE', 'FLAG'].forEach((h, i) =>
  pg.text(cols[i] + 4, 651, h, { size: 8, bold: true, color: gray })
  );
  let y = 628;
  for (const [test, result, units, range, flag] of r.rows) {
    const color = flag ? red : undefined;
    pg.text(cols[0] + 4, y, test, { size: 9.5 });
    pg.text(cols[1] + 4, y, result, { size: 9.5, bold: !!flag, color });
    pg.text(cols[2] + 4, y, units, { size: 9 });
    pg.text(cols[3] + 4, y, range, { size: 9 });
    if (flag) pg.text(cols[4] + 4, y, flag === 'H' ? 'HIGH' : 'LOW', { size: 8.5, bold: true, color: red });
    pg.line(50, y - 6, 545, y - 6, 0.9, 0.4);
    y -= 20;
  }

  // Interpretation
  y -= 14;
  pg.text(50, y, 'Interpretation', { size: 10, bold: true });
  for (const line of wrap(r.interpretation, 100)) {
    y -= 14;
    pg.text(50, y, line, { size: 9.5 });
  }

  // Sign-off
  pg.line(50, 150, 220, 150, 0.5);
  pg.text(50, 136, 'Dr. Anita Kapoor, MD (Pathology)', { size: 9.5, bold: true });
  pg.text(50, 123, 'Consultant Pathologist', { size: 9, color: gray });
  pg.line(375, 150, 545, 150, 0.5);
  pg.text(375, 136, 'Rahul Mehta', { size: 9.5, bold: true });
  pg.text(375, 123, 'Laboratory Technologist', { size: 9, color: gray });
  pg.text(235, 90, '*** End of Report ***', { size: 9, color: gray });
  pg.line(50, 60, 545, 60);
  pg.text(50, 45, 'Computer-generated sample report created for testing the MedScribe AI prototype. Not a real patient record.', { size: 7.5, color: gray });

  return buildPdf(`${r.title} - ${p.name}`, pg.content());
}

mkdirSync(OUT_DIR, { recursive: true });
REPORTS.forEach((r, i) => {
  const fileName = `${r.patientId}-${r.slug}.pdf`;
  const pdf = renderReport(r, i);
  writeFileSync(new URL(fileName, OUT_DIR), pdf);
  console.log(`${fileName}\t${pdf.length}`);
});
