/**
 * Signalling for video consultations.
 *
 * Audio, video and captions go straight between the two browsers (WebRTC). This server only
 * introduces them to each other, and only after the doctor has admitted the patient.
 *
 *   - Opening a room as the doctor needs a login that owns that room (checked by `authorizeDoctor`).
 *   - A room id is a hash of the room's secret, so the invite link alone proves nothing.
 *   - Live state is in memory. A waiting patient never causes a database query.
 */
import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { clientIp, sameOrigin, sendJson } from './lib/http.ts';

const API = '/api/consult/';
const ID = /^[a-f0-9]{32}$/;
const MAX_ROOMS = 200;
const MAX_STREAMS = 600;
const MAX_STREAMS_PER_IP = 40; // a whole classroom can share one address
const MAX_BODY = 64 * 1024;
const ROOM_LIFETIME = 4 * 60 * 60 * 1000; // after the doctor was last seen

interface Guest {
  key: string;
  tab: string;
  name: string;
  admitted: boolean;
  stream?: ServerResponse;
}
interface Room {
  doctorKey: string;
  doctor?: ServerResponse;
  /** The browser tab holding the doctor's stream */
  doctorTab?: string;
  seen: number;
  guest?: Guest;
  turnedAway: Set<string>;
}

export interface SignallingOptions {
  ipHeader: string;
  /** Resolves to null when refused, otherwise to a hook that watches the doctor's stream. */
  authorizeDoctor: (req: IncomingMessage, room: string) => Promise<((res: ServerResponse) => void) | null>;
}

export interface Signalling {
  /** Returns false when the request is not for signalling. */
  handle(req: IncomingMessage, res: ServerResponse): boolean;
  isOpen(room: string): boolean;
  /** Ends a room for both sides. */
  close(room: string): void;
  shutdown(): void;
}

export const roomOf = (doctorKey: string) => createHash('sha256').update(doctorKey).digest('hex').slice(0, 32);

const push = (res: ServerResponse | undefined, message: object) => {
  if (res && !res.writableEnded) res.write(`data: ${JSON.stringify(message)}\n\n`);
};

const json = (res: ServerResponse, status: number, body: object = {}) => sendJson(res, status, body);

export function createSignalling({ ipHeader, authorizeDoctor }: SignallingOptions): Signalling {
  const rooms = new Map<string, Room>();
  const streamsByIp = new Map<string, number>();
  let streams = 0;

  // Without a proxy header every local visitor looks the same, so only the global cap applies
  const ipOf = (req: IncomingMessage) => (ipHeader ? clientIp(req, ipHeader) : '');

  function hasCapacity(req: IncomingMessage) {
    if (streams >= MAX_STREAMS) return false;
    const ip = ipOf(req);
    return !ip || (streamsByIp.get(ip) ?? 0) < MAX_STREAMS_PER_IP;
  }

  /** When full, the longest-abandoned room goes. A returning doctor simply reopens it. */
  function makeSpace() {
    if (rooms.size < MAX_ROOMS) return true;
    const idle = Array.from(rooms).filter(([, r]) => !r.doctor && !r.guest?.stream).sort((a, b) => a[1].seen - b[1].seen)[0];
    return !!idle && rooms.delete(idle[0]);
  }

  const sweep = setInterval(() => {
    rooms.forEach((room, id) => {
      if (!room.doctor && Date.now() - room.seen > ROOM_LIFETIME) {
        room.guest?.stream?.end();
        rooms.delete(id);
      }
    });
  }, 60_000);
  sweep.unref();

  function openStream(req: IncomingMessage, res: ServerResponse) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no'
    });
    res.write(': connected\n\n');
    const ip = ipOf(req);
    streams++;
    if (ip) streamsByIp.set(ip, (streamsByIp.get(ip) ?? 0) + 1);
    res.on('close', () => {
      streams--;
      if (!ip) return;
      const left = (streamsByIp.get(ip) ?? 1) - 1;
      if (left) streamsByIp.set(ip, left);
      else streamsByIp.delete(ip);
    });
    const beat = setInterval(() => {
      if (!res.writableEnded) res.write(': ping\n\n');
    }, 15_000);
    beat.unref();
    req.on('close', () => clearInterval(beat));
    res.on('close', () => clearInterval(beat));
  }

  async function events(req: IncomingMessage, res: ServerResponse, query: URLSearchParams) {
    const id = query.get('room') ?? '';
    const key = query.get('key') ?? '';
    const tab = query.get('tab') ?? '';
    if (!ID.test(id) || !ID.test(key) || !ID.test(tab)) return json(res, 400);
    if (query.get('role') === 'doctor' && roomOf(key) !== id) return json(res, 403);
    if (!hasCapacity(req)) return json(res, 429);

    if (query.get('role') === 'doctor') {
      const watch = await authorizeDoctor(req, id);
      if (!watch) return json(res, 403);
      if (req.socket.destroyed) return; // left during the check
      // Looked up after the check: it may have changed while waiting
      let room = rooms.get(id);
      if (!room) {
        if (!makeSpace()) return json(res, 503);
        room = { doctorKey: key, seen: Date.now(), turnedAway: new Set() };
        rooms.set(id, room);
      }
      if (room.doctorKey !== key) return json(res, 403);
      const current = room;
      openStream(req, res);
      watch(res);
      // Another tab took over: tell the old one, or the two would keep cutting each other off
      if (current.doctor && current.doctorTab !== tab) push(current.doctor, { type: 'elsewhere' });
      current.doctor?.end();
      current.doctor = res;
      current.doctorTab = tab;
      push(res, { type: 'open' });
      const g = current.guest;
      if (g?.stream) {
        push(res, { type: 'guest', name: g.name, admitted: g.admitted, tab: g.tab });
        push(g.stream, { type: 'doctor', present: true });
      }
      res.on('close', () => {
        if (current.doctor !== res) return;
        current.doctor = undefined;
        current.seen = Date.now();
        push(current.guest?.stream, { type: 'doctor', present: false });
      });
      return;
    }

    if (query.get('role') !== 'guest') return json(res, 400);

    const room = rooms.get(id);
    openStream(req, res);
    const refuse = (type: string) => {
      push(res, { type });
      res.end();
    };
    if (!room) return refuse('no-room');
    if (key === room.doctorKey || room.turnedAway.has(key)) return refuse('denied');
    if (room.guest && room.guest.key !== key && room.guest.stream) return refuse('busy');

    const current = room;
    const name = (query.get('name') ?? '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Patient';
    const previous = current.guest?.key === key ? current.guest : undefined;
    if (previous && previous.tab !== tab) push(previous.stream, { type: 'elsewhere' });
    previous?.stream?.end();
    const guest: Guest = { key, tab, name, admitted: previous?.admitted ?? false, stream: res };
    current.guest = guest;

    push(res, guest.admitted ? { type: 'admitted' } : { type: 'waiting' });
    push(res, { type: 'doctor', present: !!current.doctor });
    push(current.doctor, { type: 'guest', name, admitted: guest.admitted, tab });
    res.on('close', () => {
      if (current.guest !== guest || guest.stream !== res) return;
      guest.stream = undefined;
      push(current.doctor, { type: 'guest-away', admitted: guest.admitted });
    });
  }

  function receive(req: IncomingMessage, res: ServerResponse) {
    // Requiring JSON means another website cannot post here with a plain form
    if (!req.headers['content-type']?.startsWith('application/json')) return json(res, 415);
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size <= MAX_BODY) chunks.push(chunk);
    });
    req.on('end', () => {
      if (size > MAX_BODY) return json(res, 413);
      let body: { room?: unknown; key?: unknown; type?: unknown; data?: unknown } | null;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        return json(res, 400);
      }
      if (typeof body?.room !== 'string' || typeof body.key !== 'string') return json(res, 400);
      const room = rooms.get(body.room);
      if (!room) return json(res, 404);
      const { key, type, data } = body;
      const guest = room.guest;

      if (key === room.doctorKey) {
        // The secret acts only while its owner's signed-in stream is open
        if (!room.doctor) return json(res, 409, { reason: 'doctor-away' });
        if (type === 'admit' && guest?.stream) {
          guest.admitted = true;
          push(guest.stream, { type: 'admitted' });
          push(room.doctor, { type: 'guest', name: guest.name, admitted: true, tab: guest.tab });
        } else if (type === 'admit') {
          // The patient left while the doctor was deciding: bring the doctor's screen up to date
          push(room.doctor, guest ? { type: 'guest-away', admitted: guest.admitted } : { type: 'guest-left' });
          return json(res, 409, { reason: 'guest-away' });
        } else if (type === 'deny' && guest) {
          room.turnedAway.add(guest.key);
          push(guest.stream, { type: 'denied' });
          guest.stream?.end();
          room.guest = undefined;
          push(room.doctor, { type: 'guest-left' });
        } else if (type === 'signal' && guest?.admitted) {
          push(guest.stream, { type: 'signal', data });
        } else if (type === 'end') {
          close(body.room);
        } else return json(res, 409);
      } else if (guest && key === guest.key) {
        if (type === 'signal' && guest.admitted) {
          push(room.doctor, { type: 'signal', data });
        } else if (type === 'leave') {
          room.guest = undefined;
          guest.stream?.end();
          push(room.doctor, { type: 'guest-left' });
        } else return json(res, 409);
      } else return json(res, 403);

      json(res, 200);
    });
  }

  function close(id: string) {
    const room = rooms.get(id);
    if (!room) return;
    rooms.delete(id);
    push(room.guest?.stream, { type: 'ended' });
    room.guest?.stream?.end();
    push(room.doctor, { type: 'ended' });
    room.doctor?.end();
  }

  return {
    handle(req, res) {
      if (!req.url?.startsWith(API)) return false;
      if (!sameOrigin(req)) {
        json(res, 403);
        return true;
      }
      const url = new URL(req.url, 'http://local');
      const action = url.pathname.slice(API.length);
      if (action === 'events' && req.method === 'GET') {
        events(req, res, url.searchParams).catch((e: Error) => {
          console.error('signalling failed:', e.message);
          json(res, 500);
        });
      } else if (action === 'send' && req.method === 'POST') {
        receive(req, res);
      } else {
        json(res, 404);
      }
      return true;
    },
    isOpen: (id) => rooms.has(id),
    close,
    shutdown() {
      clearInterval(sweep);
      rooms.forEach((room) => {
        room.doctor?.end();
        room.guest?.stream?.end();
      });
      rooms.clear();
    }
  };
}
