/** Video rooms. Only a signed-in clinician can create one, and only for a patient they can see. */
import { networkInterfaces } from 'node:os';
import { commit, careTeam, log, patientFor, type AuthedCtx, type Ctx, type Route } from '../lib/context.ts';
import { forbidden, notFound, RateLimit, readSessionCookie } from '../lib/http.ts';
import { roomOf } from '../consultation.ts';
import { findSession } from '../lib/sessions.ts';
import { newToken, sha256 } from '../lib/security.ts';
import * as v from '../lib/validate.ts';

const ROOM_DAYS = 30; // long enough to send the link ahead of the appointment
const TURN_TTL = 4 * 3600;

/** This computer's Wi-Fi/LAN addresses, most likely one first. */
function lanAddresses() {
  return Object.entries(networkInterfaces())
    .filter(([name]) => !/vethernet|virtualbox|vmware|wsl|docker|loopback/i.test(name))
    .flatMap(([, list]) => list ?? [])
    .filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))
    .map((a) => a.address)
    .sort((a, b) => Number(b.startsWith('192.168.')) - Number(a.startsWith('192.168.')));
}

/** The room stays the same until the visit is ended, so a link sent earlier keeps working. */
async function openRoom(c: AuthedCtx) {
  const patientId = v.text(c.body.patientId, 'Patient', { max: 40, required: true });
  const room = await c.db.transaction(async (tx) => {
    const patient = await patientFor(tx, c.user, patientId, { lock: true });
    const [open] = await tx.query(
      `SELECT * FROM consult_rooms
       WHERE doctor_id = $1 AND patient_id = $2 AND ended_at IS NULL AND expires_at > now()
       ORDER BY created_at DESC LIMIT 1`,
      [c.user.id, patient.id]
    );
    if (open) return { id: open.id as string, secret: open.secret as string };

    const secret = sha256(newToken()).slice(0, 32);
    const id = roomOf(secret);
    await tx.query('INSERT INTO consult_rooms (id, secret, patient_id, doctor_id, expires_at) VALUES ($1, $2, $3, $4, $5)', [
      id, secret, patient.id, c.user.id, new Date(Date.now() + ROOM_DAYS * 86_400_000).toISOString()
    ]);
    await log(tx, c.user, 'access', `Video room created for ${patient.name}`, patient.id);
    return { id, secret };
  });
  return { room: room.id, secret: room.secret, addresses: c.config.lan ? lanAddresses() : [] };
}

async function endRoom(c: AuthedCtx) {
  const result = await c.db.transaction(async (tx) => {
    const [room] = await tx.query('SELECT * FROM consult_rooms WHERE id = $1 AND doctor_id = $2', [c.params.id, c.user.id]);
    if (!room) throw notFound('Room');
    if (room.ended_at) return null;
    await tx.query('UPDATE consult_rooms SET ended_at = now() WHERE id = $1', [room.id]);
    const [patient] = await tx.query('SELECT * FROM patients WHERE id = $1', [room.patient_id]);
    const activity = await log(tx, c.user, 'consultation', `Video visit with ${patient.name} ended`, patient.id);
    return { patient, activity };
  });
  c.calls.close(c.params.id);
  return { change: result ? commit(c, { upsert: { activities: [result.activity] } }, careTeam(result.patient)) : {} };
}

export function callRoutes(): Route[] {
  const iceIp = new RateLimit(120, 10 * 60_000);
  let cached: { servers: object[]; until: number } | undefined;

  async function turnServers(c: Ctx): Promise<object[]> {
    const turn = c.config.cloudflareTurn;
    if (!turn) return [];
    if (cached && cached.until > Date.now()) return cached.servers;
    try {
      const res = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${turn.keyId}/credentials/generate-ice-servers`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${turn.apiToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ttl: TURN_TTL }),
        signal: AbortSignal.timeout(5000)
      });
      if (!res.ok) throw new Error(`status ${res.status}`);
      const { iceServers } = (await res.json()) as { iceServers: object[] | object };
      const servers = Array.isArray(iceServers) ? iceServers : [iceServers];
      cached = { servers, until: Date.now() + (TURN_TTL / 4) * 1000 };
      return servers;
    } catch (e) {
      console.error('TURN credentials unavailable:', (e as Error).message);
      return [];
    }
  }

  /** TURN costs money, so credentials only go to staff or to someone holding a live room's link. */
  async function ice(c: Ctx) {
    iceIp.take(c.ip);
    if (!c.calls.isOpen(c.query.get('room') ?? '') && !(await findSession(c.db, readSessionCookie(c.req, c.secure))))
      throw forbidden('That room is not open');
    return { iceServers: [...c.config.iceServers, ...(await turnServers(c))] };
  }

  return [
    { method: 'POST', path: '/api/rooms', access: 'user', handle: openRoom },
    { method: 'DELETE', path: '/api/rooms/:id', access: 'user', handle: endRoom },
    { method: 'GET', path: '/api/ice', access: 'public', handle: ice }
  ];
}
