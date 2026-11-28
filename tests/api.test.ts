/**
 * The server's promises, tested over HTTP: logins, who may see what, data integrity, live updates.
 * Tests share one database and run in order.
 */
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { request } from 'node:http';
import { after, before, describe, test } from 'node:test';
import { gunzipSync, gzipSync } from 'node:zlib';
import { emptyChartForm } from '../src/lib/chartForm.ts';
import { roomOf } from '../server/consultation.ts';
import { openDatabase } from '../server/db/index.ts';
import { restoreBackup } from '../server/lib/backup.ts';
import { sha256 } from '../server/lib/security.ts';
import { chartId, hex32, PASSWORD, SETUP_CODE, sleep, startServer, type Client } from './helpers.ts';

let srv: Awaited<ReturnType<typeof startServer>>;
let admin: Client;
let alice: Client;
let bob: Client;
let aliceId = '';
let bobId = '';
let alicePatient = '';
let bobPatient = '';

const form = (fields: object = {}) => ({ ...emptyChartForm('2026-11-22'), ...fields });
const PDF = Buffer.from('%PDF-1.4\n%test file\n');

async function data(client: Client) {
  const r = await client.get('/api/data');
  assert.equal(r.status, 200);
  return r.body;
}

async function doctorAccount(email: string, name: string) {
  const c = srv.client();
  assert.equal((await c.post('/api/auth/register', { email, name, password: PASSWORD, department: 'Cardiology' })).status, 200);
  const id = (await data(admin)).accounts.find((a: { email: string }) => a.email === email).id as string;
  assert.equal((await admin.patch(`/api/users/${id}`, { status: 'active' })).status, 200);
  assert.equal((await c.post('/api/auth/login', { email, password: PASSWORD })).status, 200);
  return { c, id };
}

async function patient(client: Client, name: string, extra: object = {}) {
  const r = await client.post('/api/patients', { name, dob: '1990-02-03', gender: 'Female', bloodType: 'O+', ...extra });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.id as string;
}

async function saveChart(client: Client, patientId: string, fields: object, extra: object = {}) {
  return client.post(`/api/patients/${patientId}/charts`, { id: chartId(), data: form(fields), ...extra });
}

before(async () => {
  srv = await startServer();
});
after(async () => {
  await srv.stop();
});

describe('first-run setup', () => {
  test('reports that setup is needed', async () => {
    const r = await srv.client().get('/api/auth/status');
    assert.equal(r.body.needsSetup, true);
    assert.equal(r.body.user, null);
  });

  test('nobody can register before setup', async () => {
    await srv.client().post('/api/auth/register', { email: 'early@example.com', name: 'Early', password: PASSWORD });
    assert.equal((await srv.client().get('/api/auth/status')).body.needsSetup, true);
  });

  test('a wrong setup code is refused', async () => {
    const r = await srv.client().post('/api/auth/setup', { code: 'nope', email: 'a@example.com', name: 'A', password: PASSWORD });
    assert.equal(r.status, 403);
  });

  test('a hashed setup code works without the plain one', async () => {
    const { setupCode } = srv.config;
    Object.assign(srv.config, { setupCode: '', setupCodeHash: sha256(SETUP_CODE) });
    try {
      assert.equal((await srv.client().get('/api/auth/status')).body.setupConfigured, true);
      const attempt = (code: string) =>
        srv.client().post('/api/auth/setup', { code, email: 'h@example.com', name: 'H', password: 'short' });
      assert.equal((await attempt('wrong code')).status, 403);
      assert.equal((await attempt(sha256(SETUP_CODE))).status, 403); // knowing the hash is not enough
      assert.equal((await attempt(SETUP_CODE)).status, 400); // code accepted, then the password refused
    } finally {
      Object.assign(srv.config, { setupCode, setupCodeHash: '' });
    }
  });

  test('weak passwords are refused', async () => {
    for (const password of ['short', 'password123', 'aaaaaaaaaaaa', '1234567890']) {
      const r = await srv.client().post('/api/auth/setup', { code: SETUP_CODE, email: 'a@example.com', name: 'A', password });
      assert.equal(r.status, 400, password);
    }
  });

  test('two simultaneous setups make one administrator', async () => {
    const one = srv.client();
    const two = srv.client();
    const body = (email: string) => ({ code: SETUP_CODE, email, name: 'Admin', password: PASSWORD, samples: true });
    const [a, b] = await Promise.all([
      one.post('/api/auth/setup', body('admin@example.com')),
      two.post('/api/auth/setup', body('admin2@example.com'))
    ]);
    assert.deepEqual([a.status, b.status].sort(), [200, 409]);
    admin = a.status === 200 ? one : two;
    assert.equal((await data(admin)).accounts.filter((u: { role: string }) => u.role === 'Administrator').length, 1);
  });

  test('setup cannot run again', async () => {
    const r = await srv.client().post('/api/auth/setup', { code: SETUP_CODE, email: 'x@example.com', name: 'X', password: PASSWORD });
    assert.equal(r.status, 409);
  });

  test('sample data is complete and its doctors cannot sign in', async () => {
    const d = await data(admin);
    assert.equal(d.patients.length, 5);
    assert.equal(d.charts.length, 15);
    assert.equal(d.reports.length, 16);
    assert.equal(d.imaging.length, 9);
    assert.equal(d.appointments.length, 6);
    const demo = d.accounts.filter((a: { isDemo: boolean }) => a.isDemo);
    assert.equal(demo.length, 3);
    for (const account of demo) {
      assert.equal(account.hasPassword, false);
      assert.equal((await srv.client().post('/api/auth/login', { email: account.email, password: PASSWORD })).status, 401);
    }
  });
});

describe('accounts and sign-in', () => {
  test('every protected route needs a login', async () => {
    const anon = srv.client();
    const calls: [string, string][] = [
      ['GET', '/api/data'], ['GET', '/api/events'], ['GET', '/api/export'], ['GET', '/api/system'],
      ['GET', '/api/patients/P-10042/export'], ['GET', '/api/files/fil_x'], ['GET', '/api/charts/c/revisions'],
      ['GET', '/api/auth/sessions'], ['GET', '/api/activity'],
      ['POST', '/api/patients'], ['PATCH', '/api/patients/P-10042'], ['DELETE', '/api/patients/P-10042'],
      ['POST', '/api/patients/P-10042/charts'], ['PATCH', '/api/patients/P-10042/record'],
      ['PUT', '/api/patients/P-10042/drafts/chart'], ['POST', '/api/patients/P-10042/documents'],
      ['PATCH', '/api/charts/c'], ['PATCH', '/api/documents/d'], ['DELETE', '/api/documents/d'],
      ['POST', '/api/appointments'], ['PATCH', '/api/appointments/a'], ['POST', '/api/rooms'], ['DELETE', '/api/rooms/r'],
      ['POST', '/api/users'], ['PATCH', '/api/users/u'], ['POST', '/api/users/u/password-link'], ['DELETE', '/api/users/u'],
      ['POST', '/api/samples'], ['DELETE', '/api/samples'], ['POST', '/api/notifications/read'], ['POST', '/api/backup'],
      ['POST', '/api/auth/password'], ['PATCH', '/api/auth/profile'], ['DELETE', '/api/auth/sessions/s']
    ];
    for (const [method, path] of calls) assert.equal((await anon.send(method, path)).status, 401, `${method} ${path}`);
  });

  test('sign-up waits for approval and cannot choose its role', async () => {
    const c = srv.client();
    const r = await c.post('/api/auth/register', {
      email: 'Mallory@Example.com', name: 'Mallory', password: PASSWORD, role: 'Administrator', status: 'active'
    });
    assert.equal(r.status, 200);
    const login = await c.post('/api/auth/login', { email: 'mallory@example.com', password: PASSWORD });
    assert.equal(login.status, 403);
    assert.equal(login.body.code, 'pending');
    const d = await data(admin);
    const account = d.accounts.find((a: { email: string }) => a.email === 'mallory@example.com');
    assert.equal(account.role, 'Doctor');
    assert.equal(account.status, 'pending');
    assert.ok(d.notifications.some((n: { type: string }) => n.type === 'account'));
  });

  test('sign-up does not reveal which emails exist', async () => {
    const used = await srv.client().post('/api/auth/register', { email: 'mallory@example.com', name: 'Again', password: PASSWORD });
    const fresh = await srv.client().post('/api/auth/register', { email: 'fresh@example.com', name: 'Fresh', password: PASSWORD });
    assert.deepEqual([used.status, used.body], [fresh.status, fresh.body]);
  });

  test('wrong password and unknown email look the same', async () => {
    const wrong = await srv.client().post('/api/auth/login', { email: 'mallory@example.com', password: 'wrong password 1' });
    const unknown = await srv.client().post('/api/auth/login', { email: 'nobody@example.com', password: 'wrong password 1' });
    assert.deepEqual([wrong.status, wrong.body], [unknown.status, unknown.body]);
  });

  test('approved doctors can sign in', async () => {
    ({ c: alice, id: aliceId } = await doctorAccount('alice@example.com', 'Dr. Alice'));
    ({ c: bob, id: bobId } = await doctorAccount('bob@example.com', 'Dr. Bob'));
    assert.equal((await alice.get('/api/auth/status')).body.user.name, 'Dr. Alice');
  });

  test('the session cookie is HttpOnly, Strict, and Secure in production', async () => {
    assert.match(alice.lastSetCookie, /HttpOnly/);
    assert.match(alice.lastSetCookie, /SameSite=Strict/);
    srv.config.production = true;
    try {
      const c = srv.client();
      const r = await c.send('POST', '/api/auth/login', { email: 'alice@example.com', password: PASSWORD }, { host: 'app.example.com' });
      assert.equal(r.status, 200);
      assert.match(c.lastSetCookie, /^__Host-ms_session=.*; Secure$/);
    } finally {
      srv.config.production = false;
    }
  });

  test('tokens and passwords are stored only as hashes', async () => {
    const token = alice.cookie.split('=')[1];
    assert.equal((await srv.app.db.query('SELECT 1 FROM sessions WHERE token_hash = $1', [token])).length, 0);
    const [{ password_hash }] = await srv.app.db.query('SELECT password_hash FROM users WHERE id = $1', [aliceId]);
    assert.match(password_hash, /^scrypt\$32768\$8\$3\$/);
  });

  test('responses never contain password hashes', async () => {
    for (const path of ['/api/data', '/api/export']) assert.doesNotMatch((await admin.get(path)).raw.toString(), /scrypt\$|password_hash/);
  });

  test('guessing is rate limited, even in parallel', async () => {
    const attacker = srv.client();
    const tries = await Promise.all(
      Array.from({ length: 14 }, () => attacker.post('/api/auth/login', { email: 'bob@example.com', password: 'guess guess guess' }))
    );
    assert.equal(tries.filter((r) => r.status === 429).length, 6);
    // Bob, from his own address, is not locked out
    assert.equal((await srv.client().post('/api/auth/login', { email: 'bob@example.com', password: PASSWORD })).status, 200);
  });

  test('cross-site requests are refused', async () => {
    const body = { name: 'CSRF', dob: '1990-01-01', gender: 'Male', bloodType: 'A+' };
    const attacks: Record<string, string | null>[] = [
      { origin: 'https://evil.example' },
      { origin: 'null' },
      { 'sec-fetch-site': 'cross-site' },
      { 'sec-fetch-site': 'same-site' },
      { 'x-client': null }
    ];
    for (const headers of attacks)
      assert.equal((await alice.send('POST', '/api/patients', body, headers)).status, 403, JSON.stringify(headers));
    assert.equal((await alice.send('POST', '/api/patients', 'name=x', { 'content-type': 'application/x-www-form-urlencoded' })).status, 415);
  });

  test('a tab left open by someone else cannot write as the new user', async () => {
    const body = { name: 'Wrong tab', dob: '1990-01-01', gender: 'Male', bloodType: 'A+' };
    const r = await alice.send('POST', '/api/patients', body, { 'x-user': bobId });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'user_changed');
  });

  test('bad requests are 4xx, never 500', async () => {
    assert.equal((await alice.send('POST', '/api/patients', '{')).status, 400);
    assert.equal((await alice.send('POST', '/api/patients', '[]')).status, 400);
    assert.equal((await alice.send('POST', '/api/patients', `{"name":"${'x'.repeat(300_000)}"}`)).status, 413);
    assert.equal((await alice.get('/api/nope')).status, 404);
    assert.equal((await alice.get("/api/patients/P-1'%20OR%201=1--/export")).status, 404);
  });
});

describe('who can see what', () => {
  test('doctors register patients only for themselves', async () => {
    alicePatient = await patient(alice, 'Anita Rao', { assignedDoctorId: bobId });
    bobPatient = await patient(bob, 'Bharat Singh');
    const p = (await data(admin)).patients.find((x: { id: string }) => x.id === alicePatient);
    assert.equal(p.assignedDoctorId, aliceId);
  });

  test('a doctor loads only their own patients', async () => {
    assert.equal((await saveChart(bob, bobPatient, { reasonForVisit: 'BOB PRIVATE COMPLAINT' })).status, 200);
    const d = await data(alice);
    assert.deepEqual(d.patients.map((p: { id: string }) => p.id), [alicePatient]);
    assert.deepEqual(d.accounts, []);
    for (const key of ['charts', 'reports', 'imaging', 'appointments'])
      for (const row of d[key]) assert.equal(row.patientId, alicePatient, key);
    assert.doesNotMatch(JSON.stringify(d), /Bharat|BOB PRIVATE|Eleanor|@demo\.example|bob@example/);
  });

  test("another doctor's patient cannot be read or written by id", async () => {
    const bobData = await data(bob);
    const chart = bobData.charts[0];
    const p = `/api/patients/${bobPatient}`;
    const calls: [string, string, object?][] = [
      ['GET', `${p}/export`],
      ['PATCH', p, { name: 'Hacked' }],
      ['PATCH', p, { assignedDoctorId: aliceId }],
      ['POST', `${p}/viewed`],
      ['POST', `${p}/charts`, { id: chartId(), data: form({ reasonForVisit: 'x' }) }],
      ['PATCH', `${p}/record`, { changes: [{ key: 'pulseRate', value: '80' }], baseId: chart.id, baseVersion: 1 }],
      ['PUT', `${p}/drafts/record`, { data: {} }],
      ['PATCH', `/api/charts/${chart.id}`, { version: 1, data: form({ reasonForVisit: 'x' }) }],
      ['GET', `/api/charts/${chart.id}/revisions`],
      ['POST', '/api/appointments', { patientId: bobPatient, startsAt: '2030-01-01T10:00:00Z', minutes: 30, type: 'Consultation', mode: 'Video' }],
      ['POST', '/api/rooms', { patientId: bobPatient }]
    ];
    for (const [method, path, body] of calls) assert.equal((await alice.send(method, path, body)).status, 404, `${method} ${path}`);
    assert.equal((await data(bob)).patients[0].name, 'Bharat Singh');
  });

  test('administrator actions are refused to doctors', async () => {
    const calls: [string, string, object?][] = [
      ['GET', '/api/export'],
      ['GET', '/api/system'],
      ['POST', '/api/backup', { password: PASSWORD }],
      ['POST', '/api/users', { email: 'z@example.com', name: 'Z', role: 'Administrator' }],
      ['PATCH', `/api/users/${aliceId}`, { role: 'Administrator' }],
      ['POST', `/api/users/${bobId}/password-link`],
      ['DELETE', `/api/patients/${alicePatient}`, { confirm: alicePatient }],
      ['POST', `/api/patients/${alicePatient}/documents`, { kind: 'lab' }],
      ['POST', '/api/samples'],
      ['DELETE', '/api/samples']
    ];
    for (const [method, path, body] of calls) assert.equal((await alice.send(method, path, body)).status, 403, `${method} ${path}`);
  });

  test('profile updates cannot change role, status or email', async () => {
    const r = await alice.send('PATCH', '/api/auth/profile', {
      name: 'Dr. Alice', department: 'Cardiology', role: 'Administrator', status: 'active', email: 'root@example.com'
    });
    assert.equal(r.status, 200);
    assert.equal(r.body.user.role, 'Doctor');
    assert.equal(r.body.user.email, 'alice@example.com');
  });
});

describe('charts', () => {
  test('invalid values are refused', async () => {
    for (const fields of [{ pulseRate: '999' }, { bloodPressure: '80/120' }, { visitDate: '2026-02-31', reasonForVisit: 'x' }, {}])
      assert.equal((await saveChart(alice, alicePatient, fields)).status, 400, JSON.stringify(fields));
  });

  test('a repeated save is stored once', async () => {
    const body = { id: chartId(), data: form({ reasonForVisit: 'Fever', bloodPressure: '120/80', allergies: 'Penicillin' }) };
    const statuses = await Promise.all([1, 2, 3].map(() => alice.post(`/api/patients/${alicePatient}/charts`, body).then((r) => r.status)));
    assert.deepEqual(statuses.sort(), [200, 409, 409]);
    assert.equal((await data(alice)).charts.length, 1);
  });

  test('the author comes from the session, not the request', async () => {
    const r = await saveChart(alice, alicePatient, { reasonForVisit: 'Author check', visitDate: '2026-11-01' }, { doctorName: 'Dr. Forged', authorId: bobId });
    assert.equal(r.status, 200);
    const chart = r.body.change.upsert.charts[0];
    assert.equal(chart.doctorName, 'Dr. Alice');
    assert.equal(chart.authorId, aliceId);
  });

  test('an allergy clash needs acknowledgement, which is logged', async () => {
    const fields = { prescriptions: [{ medicineName: 'Amoxicillin', dosage: '500 mg', frequency: '', duration: '', instructions: '' }] };
    const refused = await saveChart(alice, alicePatient, fields);
    assert.equal(refused.status, 409);
    assert.equal(refused.body.code, 'safety');
    assert.match(refused.body.details.alerts[0], /Amoxicillin/);
    assert.equal((await saveChart(alice, alicePatient, fields, { acknowledged: true })).status, 200);
    assert.ok((await data(alice)).activities.some((a: { type: string }) => a.type === 'safety'));
  });

  test('concurrent edits cannot overwrite each other', async () => {
    const chart = (await data(alice)).charts.find((c: { data: { bloodPressure: string } }) => c.data.bloodPressure === '120/80');
    const edits = await Promise.all(
      ['130/80', '140/90'].map((bloodPressure) =>
        alice.patch(`/api/charts/${chart.id}`, { version: chart.version, data: { ...chart.data, bloodPressure } })
      )
    );
    assert.deepEqual(edits.map((r) => r.status).sort(), [200, 409]);
    const revisions = (await alice.get(`/api/charts/${chart.id}/revisions`)).body.revisions;
    assert.equal(revisions.length, 1);
    assert.equal(revisions[0].data.bloodPressure, '120/80');
  });

  test('clearing a field is remembered', async () => {
    const chart = (await data(alice)).charts.find((c: { data: { bloodPressure: string } }) => c.data.bloodPressure);
    const r = await alice.patch(`/api/charts/${chart.id}`, { version: chart.version, data: { ...chart.data, bloodPressure: '' } });
    assert.equal(r.status, 200);
    assert.ok(r.body.change.upsert.charts[0].clearedFields.includes('bloodPressure'));
  });

  test('record edits need the latest chart', async () => {
    const id = await patient(alice, 'Record Test');
    const changes = (value: string) => [{ key: 'pulseRate', value }];
    const first = await alice.patch(`/api/patients/${id}/record`, { changes: changes('70'), baseId: null });
    assert.equal(first.status, 200);
    const chart = first.body.change.upsert.charts[0];
    assert.equal((await alice.patch(`/api/patients/${id}/record`, { changes: changes('71'), baseId: null })).status, 409);
    const next = await alice.patch(`/api/patients/${id}/record`, { changes: changes('72'), baseId: chart.id, baseVersion: chart.version });
    assert.equal(next.status, 200);
    assert.equal(next.body.change.upsert.charts[0].data.pulseRate, '72');
  });

  test('NUL bytes, bad surrogates and Hindi are stored safely', async () => {
    const id = await patient(alice, "Robert'); DROP TABLE patients;--");
    const r = await saveChart(alice, id, { reasonForVisit: 'बुखार\u0000 \ud800 और खांसी' });
    assert.equal(r.status, 200);
    assert.match(r.body.change.upsert.charts[0].data.reasonForVisit, /^बुखार .* और खांसी$/);
    assert.ok((await data(alice)).patients.some((p: { name: string }) => p.name.startsWith("Robert');")));
  });

  test('drafts are private to their author', async () => {
    const draft = { form: form({ reasonForVisit: 'DRAFT SECRET ' }), transcript: 'spoken words ', ai: {}, rejected: {} };
    assert.equal((await alice.put(`/api/patients/${alicePatient}/drafts/chart`, { data: draft })).status, 200);
    const mine = (await data(alice)).drafts[alicePatient];
    assert.equal(mine.form.reasonForVisit, 'DRAFT SECRET '); // not trimmed mid-typing
    assert.equal(mine.transcript, 'spoken words ');
    assert.equal((await data(admin)).drafts[alicePatient], undefined);
  });

  test('saving a chart clears its draft', async () => {
    assert.equal((await saveChart(alice, alicePatient, { reasonForVisit: 'From draft' })).status, 200);
    assert.equal((await data(alice)).drafts[alicePatient], undefined);
  });

  test('the activity log cannot be rewritten', async () => {
    await assert.rejects(srv.app.db.query(`UPDATE activities SET description = 'edited'`), /append-only/);
    await assert.rejects(srv.app.db.query('DELETE FROM activities'), /append-only/);
  });
});

describe('files', () => {
  const upload = (name: string, bytes: Buffer) =>
    admin.post(`/api/patients/${bobPatient}/documents`, {
      kind: 'lab', title: 'CBC', department: 'Hematology', reportDate: '2026-11-20',
      file: { name, base64: bytes.toString('base64') }
    });
  let url = '';

  test('content must match the file type', async () => {
    assert.equal((await upload('evil.pdf', Buffer.from('<script>alert(1)</script>'))).status, 400);
    assert.equal((await upload('page.html', Buffer.from('<html>'))).status, 400);
    assert.equal((await upload('empty.pdf', Buffer.alloc(0))).status, 400);
  });

  test('an upload round-trips byte for byte', async () => {
    const r = await upload('cbc.pdf', PDF);
    assert.equal(r.status, 200);
    url = r.body.change.upsert.reports[0].fileUrl;
    const file = await bob.get(url);
    assert.equal(file.status, 200);
    assert.deepEqual(file.raw, PDF);
    assert.equal(file.headers['content-type'], 'application/pdf');
    assert.equal(file.headers['x-content-type-options'], 'nosniff');
    assert.match(String(file.headers['cache-control']), /no-store/);
  });

  test('files need a login and the right doctor', async () => {
    assert.equal((await srv.client().get(url)).status, 401);
    assert.equal((await alice.get(url)).status, 404);
  });

  test('a 9 MB file works and 11 MB is refused', async () => {
    const big = (mb: number) => Buffer.concat([PDF, Buffer.alloc(mb * 1024 * 1024)]);
    assert.equal((await upload('big.pdf', big(9))).status, 200);
    // The server may cut the connection while the body is still being sent
    const status = await upload('huge.pdf', big(11)).then((r) => r.status, () => 413);
    assert.equal(status, 413);
  });

  test('removing a report deletes its bytes', async () => {
    const report = (await data(admin)).reports.find((r: { fileUrl: string }) => r.fileUrl === url);
    assert.equal((await admin.del(`/api/documents/${report.id}`)).status, 200);
    assert.equal((await bob.get(url)).status, 404);
    assert.equal((await srv.app.db.query('SELECT 1 FROM files WHERE id = $1', [url.split('/').pop()])).length, 0);
  });

  test('the storage quota is enforced', async () => {
    const quota = srv.config.fileQuotaBytes;
    srv.config.fileQuotaBytes = 10;
    try {
      assert.equal((await upload('over.pdf', PDF)).status, 409);
    } finally {
      srv.config.fileQuotaBytes = quota;
    }
  });
});

describe('appointments', () => {
  const book = (client: Client, patientId: string, time: string) =>
    client.post('/api/appointments', { patientId, startsAt: `2030-05-06T${time}:00+05:30`, minutes: 30, type: 'Consultation', mode: 'Video' });

  test('two overlapping bookings at once: one wins', async () => {
    const other = await patient(alice, 'Second Patient');
    const statuses = await Promise.all([book(alice, alicePatient, '10:00'), book(alice, other, '10:15')]);
    assert.deepEqual(statuses.map((r) => r.status).sort(), [200, 409]);
  });

  test('back to back is fine and times keep their zone', async () => {
    const r = await book(alice, alicePatient, '11:00');
    assert.equal(r.status, 200);
    assert.equal(r.body.change.upsert.appointments[0].startsAt, '2030-05-06T05:30:00.000Z');
    assert.equal((await book(alice, alicePatient, '11:30')).status, 200);
  });

  test('a cancelled slot can be booked again', async () => {
    const a = (await book(alice, alicePatient, '15:00')).body.change.upsert.appointments[0];
    assert.equal((await alice.patch(`/api/appointments/${a.id}`, { version: a.version, status: 'Cancelled' })).status, 200);
    assert.equal((await book(alice, alicePatient, '15:00')).status, 200);
    assert.equal((await alice.patch(`/api/appointments/${a.id}`, { version: a.version + 1, status: 'Scheduled' })).status, 409);
  });

  test("another doctor's appointment cannot be changed", async () => {
    const a = (await data(alice)).appointments[0];
    assert.equal((await bob.patch(`/api/appointments/${a.id}`, { version: a.version, status: 'Cancelled' })).status, 404);
  });
});

describe('live updates', () => {
  test('changes reach only people who may see them', async () => {
    const [a, b, ad] = await Promise.all([alice.stream('/api/events'), bob.stream('/api/events'), admin.stream('/api/events')]);
    await sleep(200);
    assert.equal((await saveChart(bob, bobPatient, { reasonForVisit: 'LIVE SECRET', visitDate: '2026-10-10' })).status, 200);
    await sleep(400);
    assert.match(JSON.stringify(b.events), /LIVE SECRET/);
    assert.match(JSON.stringify(ad.events), /LIVE SECRET/);
    assert.doesNotMatch(JSON.stringify(a.events), /LIVE SECRET|Bharat/);

    assert.equal((await admin.post(`/api/patients/${bobPatient}/documents`, {
      kind: 'imaging', type: 'SECRET SCAN', date: '2026-11-21', status: 'Pending'
    })).status, 200);
    await sleep(400);
    assert.match(JSON.stringify(b.events), /SECRET SCAN/);
    assert.doesNotMatch(JSON.stringify(a.events), /SECRET SCAN/);
    [a, b, ad].forEach((s) => s.close());
  });

  test('a transfer moves access immediately', async () => {
    const id = await patient(alice, 'Transfer Me');
    const [a, b] = await Promise.all([alice.stream('/api/events'), bob.stream('/api/events')]);
    await sleep(200);
    const r = await alice.patch(`/api/patients/${id}`, { assignedDoctorId: bobId });
    assert.equal(r.body.change.removePatient, id);
    await sleep(400);
    assert.ok(a.events.some((e) => e.change?.removePatient === id));
    assert.ok(b.events.some((e) => e.change?.resync));
    assert.equal((await alice.get(`/api/patients/${id}/export`)).status, 404);
    assert.equal((await bob.get(`/api/patients/${id}/export`)).status, 200);
    a.close();
    b.close();
  });
});

describe('video rooms', () => {
  let room = '';
  let secret = '';
  const doctorPath = () => `/api/consult/events?room=${room}&key=${secret}&role=doctor&tab=${hex32()}`;

  test('the same link is returned until the visit ends', async () => {
    const one = await alice.post('/api/rooms', { patientId: alicePatient });
    const two = await alice.post('/api/rooms', { patientId: alicePatient });
    assert.equal(one.status, 200);
    assert.equal(one.body.room, two.body.room);
    ({ room, secret } = one.body);
    assert.equal(roomOf(secret), room);
  });

  test('the secret is useless without the owning login', async () => {
    for (const c of [srv.client(), bob, admin]) {
      const s = await c.stream(doctorPath());
      assert.equal(s.status, 403);
      s.close();
    }
  });

  test('self-made rooms are refused', async () => {
    const key = hex32();
    for (const c of [srv.client(), alice]) {
      const s = await c.stream(`/api/consult/events?room=${roomOf(key)}&key=${key}&role=doctor&tab=${hex32()}`);
      assert.equal(s.status, 403);
      s.close();
    }
  });

  test('connection details need a login or a live room', async () => {
    assert.equal((await srv.client().get(`/api/ice?room=${room}`)).status, 403);
    assert.equal((await alice.get('/api/ice')).status, 200);
  });

  test('admitting a patient who has left says so and updates the doctor', async () => {
    const doctor = await alice.stream(doctorPath());
    const visitor = srv.client();
    const guest = await visitor.stream(`/api/consult/events?room=${room}&key=${hex32()}&role=guest&tab=${hex32()}&name=Ravi`);
    await sleep(300);
    assert.ok(doctor.events.some((e) => e.type === 'guest' && e.name === 'Ravi'));
    guest.close();
    await sleep(300);
    const admit = await alice.post('/api/consult/send', { room, key: secret, type: 'admit' });
    assert.equal(admit.status, 409);
    assert.equal(admit.body.reason, 'guest-away');
    assert.ok(doctor.events.some((e) => e.type === 'guest-away' && e.admitted === false));
    doctor.close();
  });

  test('a second tab takes over the visit and the first one stops', async () => {
    const tab = hex32();
    const first = await alice.stream(`/api/consult/events?room=${room}&key=${secret}&role=doctor&tab=${tab}`);
    const second = await alice.stream(doctorPath());
    await sleep(300);
    assert.ok(first.events.some((e) => e.type === 'elsewhere'));
    assert.ok(first.ended());
    assert.ok(!second.events.some((e) => e.type === 'elsewhere'));
    // The same tab reconnecting is not "another tab"
    const again = await alice.stream(`/api/consult/events?room=${room}&key=${secret}&role=doctor&tab=${tab}`);
    const back = await alice.stream(`/api/consult/events?room=${room}&key=${secret}&role=doctor&tab=${tab}`);
    await sleep(300);
    assert.ok(second.events.some((e) => e.type === 'elsewhere'));
    assert.ok(!again.events.some((e) => e.type === 'elsewhere'));
    [first, second, again, back].forEach((s) => s.close());
  });

  test('the owner opens, a guest waits, ending closes both', async () => {
    const doctor = await alice.stream(doctorPath());
    assert.equal(doctor.status, 200);
    const visitor = srv.client();
    const guest = await visitor.stream(`/api/consult/events?room=${room}&key=${hex32()}&role=guest&tab=${hex32()}&name=Anita`);
    await sleep(300);
    assert.ok(guest.events.some((e) => e.type === 'waiting'));
    assert.equal((await visitor.get(`/api/ice?room=${room}`)).status, 200);

    assert.equal((await alice.del(`/api/rooms/${room}`)).status, 200);
    await sleep(300);
    assert.ok(guest.events.some((e) => e.type === 'ended'));
    assert.ok(doctor.ended());
    const reopened = await alice.stream(doctorPath());
    assert.equal(reopened.status, 403);
    assert.notEqual((await alice.post('/api/rooms', { patientId: alicePatient })).body.room, room);
    [doctor, guest, reopened].forEach((s) => s.close());
  });
});

describe('ending access', () => {
  test('changing a password signs out other devices', async () => {
    const { c } = await doctorAccount('carol@example.com', 'Dr. Carol');
    const other = srv.client();
    await other.post('/api/auth/login', { email: 'carol@example.com', password: PASSWORD });
    assert.equal((await c.post('/api/auth/password', { current: 'not it at all', password: 'a brand new phrase 7' })).status, 400);
    assert.equal((await c.post('/api/auth/password', { current: PASSWORD, password: 'a brand new phrase 7' })).status, 200);
    assert.equal((await c.get('/api/data')).status, 200);
    assert.equal((await other.get('/api/data')).status, 401);
  });

  test('a reset link works once', async () => {
    const { c, id } = await doctorAccount('dan@example.com', 'Dr. Dan');
    const link = (await admin.post(`/api/users/${id}/password-link`)).body.link as string;
    const token = link.split('#')[1];
    const visitor = srv.client();
    assert.equal((await visitor.post('/api/auth/token', { token })).body.email, 'dan@example.com');
    assert.equal((await visitor.post('/api/auth/reset', { token, password: 'reset phrase number 9' })).status, 200);
    assert.equal((await c.get('/api/data')).status, 401);
    assert.equal((await visitor.post('/api/auth/reset', { token, password: 'reset phrase number 10' })).status, 404);
    assert.equal((await srv.client().post('/api/auth/login', { email: 'dan@example.com', password: 'reset phrase number 9' })).status, 200);
  });

  test('forgot password answers the same for any email and tells admins', async () => {
    const known = await srv.client().post('/api/auth/forgot', { email: 'alice@example.com' });
    const unknown = await srv.client().post('/api/auth/forgot', { email: 'ghost@example.com' });
    assert.deepEqual([known.status, known.body], [unknown.status, unknown.body]);
    assert.ok((await data(admin)).notifications.some((n: { message: string }) => /alice@example\.com.*reset/.test(n.message)));
  });

  test('logout kills the token, not just the cookie', async () => {
    const c = srv.client();
    await c.post('/api/auth/login', { email: 'alice@example.com', password: PASSWORD });
    const copy = c.cookie;
    await c.post('/api/auth/logout');
    c.cookie = copy;
    assert.equal((await c.get('/api/data')).status, 401);
  });

  test('idle and expired sessions stop working', async () => {
    for (const sql of [`seen_at = now() - interval '5 hours'`, `expires_at = now() - interval '1 minute'`]) {
      const c = srv.client();
      await c.post('/api/auth/login', { email: 'alice@example.com', password: PASSWORD });
      await srv.app.db.query(
        `UPDATE sessions SET ${sql} WHERE id = (SELECT id FROM sessions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1)`,
        [aliceId]
      );
      assert.equal((await c.get('/api/data')).status, 401, sql);
    }
  });

  test('disabling an account cuts every session and stream', async () => {
    const { c, id } = await doctorAccount('eve@example.com', 'Dr. Eve');
    const s = await c.stream('/api/events');
    await sleep(200);
    assert.equal((await admin.patch(`/api/users/${id}`, { status: 'disabled' })).status, 200);
    await sleep(300);
    assert.ok(s.ended());
    assert.equal((await c.get('/api/data')).status, 401);
    const again = await srv.client().post('/api/auth/login', { email: 'eve@example.com', password: PASSWORD });
    assert.equal(again.body.code, 'disabled');
  });

  test('an administrator cannot demote themselves', async () => {
    const me = (await admin.get('/api/auth/status')).body.user.id;
    assert.equal((await admin.patch(`/api/users/${me}`, { role: 'Doctor' })).status, 409);
  });

  test('deleting a patient needs the id typed and removes everything', async () => {
    const id = await patient(alice, 'Delete Me');
    await saveChart(alice, id, { reasonForVisit: 'temp' });
    await admin.post(`/api/patients/${id}/documents`, {
      kind: 'lab', title: 'X', department: 'Y', reportDate: '2026-01-01', file: { name: 'x.pdf', base64: PDF.toString('base64') }
    });
    assert.equal((await admin.del(`/api/patients/${id}`, { confirm: 'yes' })).status, 400);
    assert.equal((await admin.del(`/api/patients/${id}`, { confirm: id })).status, 200);
    for (const table of ['charts', 'documents'])
      assert.equal((await srv.app.db.query(`SELECT 1 FROM ${table} WHERE patient_id = $1`, [id])).length, 0, table);
    const [{ n }] = await srv.app.db.query('SELECT count(*)::int AS n FROM files f WHERE NOT EXISTS (SELECT 1 FROM documents d WHERE d.file_id = f.id)');
    assert.equal(n, 0);
  });

  test('samples can be removed and loaded again without touching real data', async () => {
    assert.equal((await admin.del('/api/samples')).status, 200);
    let d = await data(admin);
    assert.ok(d.patients.every((p: { isDemo: boolean }) => !p.isDemo));
    assert.ok(d.patients.some((p: { id: string }) => p.id === alicePatient));
    assert.equal((await admin.post('/api/samples')).status, 200);
    d = await data(admin);
    assert.equal(d.patients.filter((p: { isDemo: boolean }) => p.isDemo).length, 5);
  });
});

describe('backup and restore', () => {
  let file: Buffer;

  test('needs the administrator password', async () => {
    assert.equal((await admin.post('/api/backup', { password: 'not the password' })).status, 400);
  });

  test('downloads without sessions or one-time links', async () => {
    const r = await admin.post('/api/backup', { password: PASSWORD });
    assert.equal(r.status, 200);
    assert.equal(r.headers['content-type'], 'application/gzip');
    file = r.raw;
    assert.doesNotMatch(gunzipSync(file).toString(), /"table":"(?:sessions|password_tokens|consult_rooms)"/);
  });

  test('a cancelled download releases the database', async () => {
    await new Promise<void>((resolve, reject) => {
      const body = JSON.stringify({ password: PASSWORD });
      const req = request(
        {
          host: '127.0.0.1', port: srv.port, method: 'POST', path: '/api/backup',
          headers: { cookie: admin.cookie, 'x-client': 'test', 'x-test-ip': admin.ip, 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) }
        },
        (res) => {
          assert.equal(res.statusCode, 200);
          res.on('error', () => undefined);
          req.destroy();
          resolve();
        }
      );
      req.on('error', reject);
      req.end(body);
    });
    await sleep(1500);
    assert.equal((await admin.get('/api/data')).status, 200);
    assert.equal((await admin.post('/api/backup', { password: PASSWORD })).status, 200);
  });

  test('restores identically into an empty database', async () => {
    const copy = await openDatabase({});
    try {
      await restoreBackup(copy, Readable.from([file]));
      for (const table of ['users', 'patients', 'files', 'documents', 'charts', 'chart_revisions', 'appointments', 'drafts']) {
        const sql = `SELECT count(*)::int AS n, COALESCE(md5(string_agg(md5(r), '' ORDER BY md5(r))), '') AS hash
          FROM (SELECT to_jsonb(t)::text AS r FROM ${table} t) x`;
        const [original] = await srv.app.db.query(sql);
        const [restored] = await copy.query(sql);
        assert.equal(restored.n, original.n, table);
        // Text forms of timestamps can differ between engines, so bytes are compared below
        if (srv.app.db.kind === 'local') assert.equal(restored.hash, original.hash, table);
      }
      const bytes = `SELECT id, md5(bytes) AS md5 FROM files ORDER BY id`;
      assert.deepEqual(await copy.query(bytes), await srv.app.db.query(bytes));
      const people = `SELECT id, email, role, status, password_hash FROM users ORDER BY id`;
      assert.deepEqual(await copy.query(people), await srv.app.db.query(people));
      const charts = `SELECT id, version, data, ai_confidence, cleared, transcript FROM charts ORDER BY id`;
      assert.deepEqual(await copy.query(charts), await srv.app.db.query(charts));
      const next = `SELECT last_value::text AS v FROM patient_number`;
      assert.deepEqual(await copy.query(next), await srv.app.db.query(next));
      await assert.rejects(restoreBackup(copy, Readable.from([file])), /not empty/);
      await assert.rejects(copy.query('DELETE FROM activities'), /append-only/);
    } finally {
      await copy.close();
    }
  });

  test('a damaged file restores nothing', async () => {
    const lines = gunzipSync(file).toString().trimEnd().split('\n');
    const hostile = [lines[0], JSON.stringify({ table: 'users; DROP TABLE users', row: {} }), lines[lines.length - 1]];
    const bad = [
      gzipSync(lines.slice(0, -1).join('\n')), // no trailer
      gzipSync([...lines.slice(0, 3), lines[lines.length - 1]].join('\n')), // rows missing
      file.subarray(0, Math.floor(file.length / 2)), // cut off
      gzipSync(hostile.join('\n'))
    ];
    for (const [i, broken] of bad.entries()) {
      const copy = await openDatabase({});
      try {
        await assert.rejects(restoreBackup(copy, Readable.from([broken])), `case ${i}`);
        assert.equal((await copy.query('SELECT count(*)::int AS n FROM users'))[0].n, 0, `case ${i}`);
      } finally {
        await copy.close();
      }
    }
  });
});
