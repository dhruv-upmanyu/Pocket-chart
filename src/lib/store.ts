/**
 * The signed-in person's records.
 *
 * Postgres is the source of truth. This is an in-memory copy kept current by live updates.
 * No patient data is written to localStorage. Drafts autosave to the server.
 */
import { useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { api, ApiError, errorMessage, TAB_ID } from './api';
import type { AppSnapshot, ChartDraft, Collections, DataChange, RecordChange, TextFieldKey, User } from '../types';

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export interface AppData extends AppSnapshot {
  loaded: boolean;
  loadError: string;
  saveState: SaveState;
}

type RecordDraft = Partial<Record<TextFieldKey, RecordChange>>;
type DraftKind = 'chart' | 'record';

const NOBODY: User = { id: '', name: '', email: '', role: 'Doctor', department: '', specialty: '', qualification: '' };

const empty = (): AppData => ({
  user: NOBODY,
  patients: [],
  charts: [],
  reports: [],
  imaging: [],
  appointments: [],
  activities: [],
  notifications: [],
  doctors: [],
  accounts: [],
  drafts: {},
  recordDrafts: {},
  loaded: false,
  loadError: '',
  saveState: 'idle'
});

let data = empty();
const listeners = new Set<() => void>();

function set(next: AppData) {
  data = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const getData = () => data;
export const useData = () => useSyncExternalStore(subscribe, getData);

// ---------- draft autosave ----------

interface Pending {
  patientId: string;
  kind: DraftKind;
  value: ChartDraft | RecordDraft | null;
  timer?: ReturnType<typeof setTimeout>;
  attempts: number;
}

const SAVE_DELAY = 700;
const pending = new Map<string, Pending>();
const sending = new Map<string, Promise<void>>();
let owner = ''; // whose data this is
let active = false; // signed in and connected

const keyOf = (patientId: string, kind: DraftKind) => `${patientId}:${kind}`;
const collectionOf = (kind: DraftKind) => (kind === 'chart' ? 'drafts' : 'recordDrafts');
const draftPath = (patientId: string, kind: DraftKind) => `/api/patients/${patientId}/drafts/${kind}`;

function withDraft(d: AppData, patientId: string, kind: DraftKind, value: unknown): AppData {
  const name = collectionOf(kind);
  return { ...d, [name]: { ...d[name], [patientId]: value ?? undefined } };
}

function updateSaveState(failed = false) {
  const saveState: SaveState = failed
    ? 'error'
    : [...pending.values()].some((p) => p.attempts)
      ? 'error'
      : pending.size || sending.size
        ? 'saving'
        : 'saved';
  if (data.saveState !== saveState) set({ ...data, saveState });
}

async function send(key: string): Promise<void> {
  await sending.get(key); // one at a time per draft, so saves land in order
  const item = pending.get(key);
  if (!item || !active) return;
  clearTimeout(item.timer);
  pending.delete(key);

  const request = api.put(draftPath(item.patientId, item.kind), { data: item.value }).then(
    () => undefined,
    (e: unknown) => {
      // A 4xx will not succeed on retry (access lost, too large); anything else is retried
      const final = e instanceof ApiError && e.status >= 400 && e.status < 500 && ![401, 409, 429].includes(e.status);
      if (final) {
        toast.error('Draft not saved', { id: 'draft-failed', description: errorMessage(e), duration: 15000 });
        updateSaveState(true);
        return;
      }
      if (pending.has(key)) return; // a newer value is already queued
      item.attempts++;
      item.timer = setTimeout(() => void send(key), Math.min(30_000, 1000 * 2 ** item.attempts));
      pending.set(key, item);
    }
  );
  sending.set(key, request);
  await request;
  if (sending.get(key) === request) sending.delete(key);
  updateSaveState();
}

export function setDraft(patientId: string, kind: DraftKind, value: ChartDraft | RecordDraft | null) {
  const key = keyOf(patientId, kind);
  clearTimeout(pending.get(key)?.timer);
  pending.set(key, { patientId, kind, value, attempts: 0, timer: setTimeout(() => void send(key), SAVE_DELAY) });
  data = withDraft(data, patientId, kind, value);
  set({ ...data, saveState: data.saveState === 'error' ? 'error' : 'saving' });
}

/** Before a save that replaces the draft: waits out a request in flight and drops any queued one. */
export async function holdDraft(patientId: string, kind: DraftKind) {
  const key = keyOf(patientId, kind);
  clearTimeout(pending.get(key)?.timer);
  pending.delete(key);
  await sending.get(key);
}

/** The draft was saved as a real record, which also removed it on the server. */
export function dropDraft(patientId: string, kind: DraftKind) {
  const key = keyOf(patientId, kind);
  clearTimeout(pending.get(key)?.timer);
  pending.delete(key);
  set(withDraft(data, patientId, kind, null));
  updateSaveState();
}

/** Saves everything waiting. Resolves to false if something could not be saved. */
export async function flushDrafts() {
  await Promise.all([...pending.keys()].map(send));
  await Promise.all(sending.values());
  return pending.size === 0;
}

// ---------- changes ----------

const ADD_FIRST: (keyof Collections)[] = ['activities', 'notifications', 'reports', 'imaging', 'charts'];
const PATIENT_OWNED = ['charts', 'reports', 'imaging', 'appointments', 'notifications'] as const;

let early: DataChange[] | null = null; // changes that arrive while loading

export function applyChange(change: DataChange | undefined) {
  if (!change) return;
  if (early) early.push(change);

  let next: AppData = { ...data };
  const { upsert, remove, removePatient } = change;

  for (const name of Object.keys(upsert ?? {}) as (keyof Collections)[]) {
    const list = [...next[name]] as { id: string; version?: number }[];
    for (const item of (upsert?.[name] ?? []) as { id: string; version?: number }[]) {
      const at = list.findIndex((x) => x.id === item.id);
      if (at < 0) {
        if (ADD_FIRST.includes(name)) list.unshift(item);
        else list.push(item);
      } else if (!list[at].version || !item.version || item.version >= (list[at].version ?? 0)) {
        list[at] = item; // an older version arriving late is ignored
      }
    }
    next = { ...next, [name]: name === 'activities' ? list.slice(0, 1000) : list };
  }

  for (const name of Object.keys(remove ?? {}) as (keyof Collections)[]) {
    const ids = new Set(remove?.[name]);
    next = { ...next, [name]: (next[name] as { id: string }[]).filter((x) => !ids.has(x.id)) };
  }

  if (removePatient) {
    next.patients = next.patients.filter((p) => p.id !== removePatient);
    for (const name of PATIENT_OWNED)
      next = { ...next, [name]: (next[name] as { patientId?: string }[]).filter((x) => x.patientId !== removePatient) };
    for (const kind of ['chart', 'record'] as const) {
      const key = keyOf(removePatient, kind);
      clearTimeout(pending.get(key)?.timer);
      pending.delete(key);
      next = withDraft(next, removePatient, kind, null);
    }
  }

  for (const d of change.drafts ?? [])
    if (!pending.has(keyOf(d.patientId, d.kind))) next = withDraft(next, d.patientId, d.kind, d.data);

  set(next);
  if (change.resync) void reload();
}

// ---------- loading and live updates ----------

let loading: Promise<void> | null = null;
let loadAgain = false;

export function reload(): Promise<void> {
  if (!active) return Promise.resolve();
  if (loading) {
    loadAgain = true;
    return loading;
  }
  loading = (async () => {
    early = [];
    try {
      const fresh = await api.get<AppSnapshot>('/api/data');
      if (!active) return;
      if (fresh.user.id !== owner) {
        // Someone else signed in from another tab
        window.location.reload();
        return;
      }
      let next: AppData = { ...fresh, loaded: true, loadError: '', saveState: data.saveState };
      // What is being typed wins over what the server has
      for (const p of pending.values()) next = withDraft(next, p.patientId, p.kind, p.value);
      const missed = early ?? [];
      early = null;
      set(next);
      missed.forEach((change) => applyChange({ ...change, resync: false }));
    } catch (e) {
      if (active) set({ ...data, loadError: errorMessage(e) });
    } finally {
      early = null;
      loading = null;
      if (loadAgain) {
        loadAgain = false;
        void reload();
      }
    }
  })();
  return loading;
}

let stream: EventSource | null = null;
let streamRetry: ReturnType<typeof setTimeout> | undefined;
let firstLoad: ReturnType<typeof setTimeout> | undefined;
let failures = 0;

function listen() {
  clearTimeout(streamRetry);
  stream?.close();
  if (!active) return;

  const es = new EventSource('/api/events');
  stream = es;
  es.onmessage = (e) => {
    const message = JSON.parse(e.data) as { type: string; change?: DataChange; by?: string };
    if (message.type === 'ready') {
      failures = 0;
      clearTimeout(firstLoad);
      // Also after every reconnect, for anything missed meanwhile
      void reload();
      for (const key of pending.keys()) void send(key);
    } else if (message.type === 'change' && message.change) {
      // This tab already applied its own change, and its draft may be newer
      applyChange(message.by === TAB_ID ? { ...message.change, drafts: undefined } : message.change);
    } else if (message.type === 'signed-out') {
      // The API answers 401 now, which shows the sign-in page
      api.get('/api/auth/sessions').catch(() => undefined);
    }
  };
  es.onerror = () => {
    // EventSource gives up for good on a 401 or 502, so it is restarted by hand
    if (stream !== es || es.readyState !== EventSource.CLOSED) return;
    failures++;
    if (failures % 3 === 1) api.get('/api/auth/sessions').catch(() => undefined);
    streamRetry = setTimeout(listen, Math.min(30_000, 1000 * 2 ** failures));
  };
}

// Plain HTTP allows six connections per browser, so hidden tabs let go of theirs
let hiddenTimer: ReturnType<typeof setTimeout> | undefined;
function onVisibility() {
  if (window.location.protocol !== 'http:') return;
  clearTimeout(hiddenTimer);
  if (document.hidden) {
    hiddenTimer = setTimeout(() => {
      stream?.close();
      stream = null;
    }, 30_000);
  } else if (!stream && active) {
    listen();
  }
}

/** The page is going away: free its connection, and send what is waiting with requests that outlive it. */
function onPageHide() {
  // A page kept in the back/forward cache would otherwise hold its stream open, and six hang the browser
  clearTimeout(streamRetry);
  stream?.close();
  stream = null;
  for (const [key, p] of pending) {
    const body = { data: p.value };
    if (new Blob([JSON.stringify(body)]).size > 60_000) continue; // the keepalive limit
    clearTimeout(p.timer);
    pending.delete(key);
    api.put(draftPath(p.patientId, p.kind), body, true).catch(() => pending.set(key, p));
  }
}

function onBeforeUnload(e: BeforeUnloadEvent) {
  const stuck = [...pending.values()].some((p) => p.attempts > 0 || JSON.stringify(p.value).length > 20_000);
  if (!stuck) return;
  e.preventDefault();
  e.returnValue = '';
}

export function connectData(user: User) {
  if (owner !== user.id) {
    forgetData(); // never carry one person's drafts into another's account
    owner = user.id;
  }
  active = true;
  listen();
  clearTimeout(firstLoad);
  firstLoad = setTimeout(() => void reload(), 3000); // if live updates cannot connect
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('beforeunload', onBeforeUnload);
}

export function disconnectData() {
  active = false;
  stream?.close();
  stream = null;
  clearTimeout(streamRetry);
  clearTimeout(firstLoad);
  clearTimeout(hiddenTimer);
  document.removeEventListener('visibilitychange', onVisibility);
  window.removeEventListener('pagehide', onPageHide);
  window.removeEventListener('beforeunload', onBeforeUnload);
}

export function forgetData() {
  pending.forEach((p) => clearTimeout(p.timer));
  pending.clear();
  owner = '';
  set(empty());
}
