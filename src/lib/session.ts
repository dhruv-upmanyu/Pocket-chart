/** Who is signed in. The session itself is an HttpOnly cookie that scripts cannot read. */
import { useSyncExternalStore } from 'react';
import { api, bindApi, errorMessage } from './api';
import { disconnectData, flushDrafts, forgetData } from './store';
import type { User } from '../types';

export interface SessionState {
  phase: 'loading' | 'unreachable' | 'setup' | 'out' | 'in';
  user: User | null;
  setupNeedsCode: boolean;
  setupConfigured: boolean;
  error: string;
  /** Shown on the sign-in page */
  notice: string;
  /** Signed out on purpose: the next person should not land on this person's page */
  left: boolean;
}

let state: SessionState = {
  phase: 'loading',
  user: null,
  setupNeedsCode: true,
  setupConfigured: true,
  error: '',
  notice: '',
  left: false
};
const listeners = new Set<() => void>();

function set(next: Partial<SessionState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const useSession = () => useSyncExternalStore(subscribe, () => state);

function signedOutByServer() {
  if (state.phase !== 'in') return;
  // Unsaved drafts stay in memory for the same person to come back to
  disconnectData();
  bindApi('');
  set({ phase: 'out', user: null, notice: 'You were signed out. Sign in again to continue where you left off.' });
}

bindApi('', signedOutByServer);

export function signedIn(user: User) {
  bindApi(user.id);
  set({ phase: 'in', user, error: '', notice: '', left: false });
}

export function updateUser(user: User) {
  if (state.user?.id === user.id) set({ user });
}

export async function checkSession() {
  set({ phase: 'loading', error: '' });
  try {
    const s = await api.get<{ needsSetup: boolean; setupNeedsCode: boolean; setupConfigured: boolean; user: User | null }>(
      '/api/auth/status'
    );
    set({ setupNeedsCode: s.setupNeedsCode, setupConfigured: s.setupConfigured });
    if (s.user) signedIn(s.user);
    else set({ phase: s.needsSetup ? 'setup' : 'out', user: null });
  } catch (e) {
    set({ phase: 'unreachable', error: errorMessage(e) });
  }
}

export async function signOut() {
  if (!(await flushDrafts()) && !window.confirm('Some changes are not saved yet. Sign out anyway and lose them?')) return;
  disconnectData();
  await api.post('/api/auth/logout').catch(() => undefined);
  forgetData();
  bindApi('');
  set({ phase: 'out', user: null, notice: '', left: true });
}
