/**
 * Signalling for video consultations, served by the Vite servers and by server/start.mjs.
 *
 * Audio, video and captions go straight between the two browsers (WebRTC). This server only
 * introduces them to each other, and only after the doctor has admitted the patient.
 * Rooms live in memory: nothing is written to disk or logged.
 *
 * A room id is a hash of the doctor's secret, so knowing the invite link is not enough to
 * open that room as the doctor, even before the doctor has opened it.
 */
import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';
import type { Connect, Plugin } from 'vite';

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
  seen: number;
  guest?: Guest;
  turnedAway: Set<string>;
}

const push = (res: ServerResponse | undefined, message: object) => {
  if (res && !res.writableEnded) res.write(`data: ${JSON.stringify(message)}\n\n`);
};

const roomOf = (doctorKey: string) => createHash('sha256').update(doctorKey).digest('hex').slice(0, 32);

const json = (res: ServerResponse, status: number, body: object = {}) => {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
};

function sameOrigin(req: IncomingMessage) {
  if (req.headers['sec-fetch-site'] === 'cross-site') return false;
  const { origin } = req.headers;
  if (!origin) return true;
  // HTTP/2 sends :authority in place of Host
  const host = req.headers.host ?? req.headers[':authority'];
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** This computer's Wi-Fi/LAN addresses, most likely one first. */
function lanAddresses() {
  return Object.entries(networkInterfaces())
    .filter(([name]) => !/vethernet|virtualbox|vmware|wsl|docker|loopback/i.test(name))
    .flatMap(([, list]) => list ?? [])
    .filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))
    .map((a) => a.address)
    .sort((a, b) => Number(b.startsWith('192.168.')) - Number(a.startsWith('192.168.')));
}

export function createHandler(lan: boolean, ipHeader = ''): Connect.NextHandleFunction {
  const rooms = new Map<string, Room>();
  const streamsByIp = new Map<string, number>();
  let streams = 0;

  // ipHeader is only set behind a proxy that overwrites it
  const ipOf = (req: IncomingMessage) => (ipHeader ? String(req.headers[ipHeader] ?? '') : '');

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

  function events(req: IncomingMessage, res: ServerResponse, query: URLSearchParams) {
    const id = query.get('room') ?? '';
    const key = query.get('key') ?? '';
    const tab = query.get('tab') ?? '';
    if (!ID.test(id) || !ID.test(key) || !ID.test(tab)) return json(res, 400);
    if (query.get('role') === 'doctor' && roomOf(key) !== id) return json(res, 403);
    if (!hasCapacity(req)) return json(res, 429);

    let room = rooms.get(id);

    if (query.get('role') === 'doctor') {
      if (!room) {
        if (!makeSpace()) return json(res, 503);
        room = { doctorKey: key, seen: Date.now(), turnedAway: new Set() };
        rooms.set(id, room);
      }
      if (room.doctorKey !== key) return json(res, 403);
      const current = room;
      openStream(req, res);
      current.doctor?.end();
      current.doctor = res;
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
        if (type === 'admit' && guest?.stream) {
          guest.admitted = true;
          push(guest.stream, { type: 'admitted' });
          push(room.doctor, { type: 'guest', name: guest.name, admitted: true, tab: guest.tab });
        } else if (type === 'deny' && guest) {
          room.turnedAway.add(guest.key);
          push(guest.stream, { type: 'denied' });
          guest.stream?.end();
          room.guest = undefined;
          push(room.doctor, { type: 'guest-left' });
        } else if (type === 'signal' && guest?.admitted) {
          push(guest.stream, { type: 'signal', data });
        } else if (type === 'end') {
          push(guest?.stream, { type: 'ended' });
          guest?.stream?.end();
          room.doctor?.end();
          rooms.delete(body.room);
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

  return (req, res, next) => {
    if (!req.url?.startsWith(API)) return next();
    if (!sameOrigin(req)) return json(res, 403);
    const url = new URL(req.url, 'http://local');
    const action = url.pathname.slice(API.length);
    if (action === 'events' && req.method === 'GET') return events(req, res, url.searchParams);
    if (action === 'send' && req.method === 'POST') return receive(req, res);
    if (action === 'info' && req.method === 'GET') return json(res, 200, { addresses: lan ? lanAddresses() : [] });
    json(res, 404);
  };
}

export function consultationServer({ lan }: { lan: boolean }): Plugin {
  return {
    name: 'medscribe-consultation',
    configureServer(server) {
      server.middlewares.use(createHandler(lan));
    },
    configurePreviewServer(server) {
      server.middlewares.use(createHandler(lan));
    }
  };
}
