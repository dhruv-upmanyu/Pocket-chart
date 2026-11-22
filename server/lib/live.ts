/**
 * Live updates (Server-Sent Events).
 *
 * A change goes only to people allowed to see it and carries the changed records, so browsers
 * never poll and an idle tab never wakes the database.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DataChange, Role } from '../../src/types';
import { HttpError } from './http.ts';
import { IDLE_MS, type Session } from './sessions.ts';

const BEAT_MS = 20_000;
const MAX_TABS_PER_USER = 30;

interface Connection {
  res: ServerResponse;
  userId: string;
  role: Role;
  sessionId: string;
  expiresAt: number;
  seenAt: number;
  /** An app data stream. Otherwise it is a call's signalling stream, only tracked for sign-out. */
  data: boolean;
}

export interface Audience {
  admins?: boolean;
  users?: (string | null | undefined)[];
}

export class Live {
  private connections = new Set<Connection>();
  private beat: ReturnType<typeof setInterval>;

  constructor() {
    this.beat = setInterval(() => this.heartbeat(), BEAT_MS);
    this.beat.unref();
  }

  private heartbeat() {
    const now = Date.now();
    for (const c of this.connections) {
      // An idle session may still finish a call, but stops receiving records
      if (now > c.expiresAt || (c.data && now - c.seenAt > IDLE_MS)) this.drop(c, 'expired');
      else if (c.data && !c.res.writableEnded) c.res.write(': ping\n\n');
    }
  }

  private drop(c: Connection, reason: string) {
    this.connections.delete(c);
    if (c.res.writableEnded) return;
    if (c.data) c.res.write(`data: ${JSON.stringify({ type: 'signed-out', reason })}\n\n`);
    c.res.end();
  }

  private track(res: ServerResponse, session: Session, data: boolean) {
    const c: Connection = {
      res,
      data,
      userId: session.user.id,
      role: session.user.role,
      sessionId: session.id,
      expiresAt: session.expiresAt,
      seenAt: Date.now()
    };
    this.connections.add(c);
    res.on('close', () => this.connections.delete(c));
  }

  open(req: IncomingMessage, res: ServerResponse, session: Session) {
    const open = [...this.connections].filter((c) => c.data && c.userId === session.user.id).length;
    if (open >= MAX_TABS_PER_USER) throw new HttpError(429, 'Too many open tabs');
    if (req.socket.destroyed) return;
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no'
    });
    res.write(`data: ${JSON.stringify({ type: 'ready' })}\n\n`);
    this.track(res, session, true);
  }

  /** Closes a signalling stream when its owner signs out or is disabled. */
  watch(res: ServerResponse, session: Session) {
    this.track(res, session, false);
  }

  touch(sessionId: string) {
    for (const c of this.connections) if (c.sessionId === sessionId) c.seenAt = Date.now();
  }

  publish(change: DataChange, audience: Audience, by = '') {
    const users = new Set(audience.users?.filter(Boolean));
    let line = '';
    for (const c of this.connections) {
      if (!c.data || c.res.writableEnded) continue;
      if (!users.has(c.userId) && !(audience.admins && c.role === 'Administrator')) continue;
      line ||= `data: ${JSON.stringify({ type: 'change', change, by })}\n\n`;
      c.res.write(line);
    }
  }

  endSession(sessionId: string) {
    for (const c of this.connections) if (c.sessionId === sessionId) this.drop(c, 'revoked');
  }

  endUser(userId: string, exceptSessionId = '') {
    for (const c of this.connections)
      if (c.userId === userId && c.sessionId !== exceptSessionId) this.drop(c, 'revoked');
  }

  close() {
    clearInterval(this.beat);
    for (const c of this.connections) c.res.end();
    this.connections.clear();
  }
}
