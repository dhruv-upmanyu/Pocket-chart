import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark' | 'system';

const KEY = 'theme';
const system = window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<() => void>();

export function getTheme(): Theme {
  const saved = localStorage.getItem(KEY);
  return saved === 'dark' || saved === 'system' ? saved : 'light';
}

export function isDark() {
  const theme = getTheme();
  return theme === 'dark' || (theme === 'system' && system.matches);
}

export function applyTheme() {
  document.documentElement.classList.toggle('dark', isDark());
  listeners.forEach((l) => l());
}

export function setTheme(theme: Theme) {
  localStorage.setItem(KEY, theme);
  applyTheme();
}

system.addEventListener('change', applyTheme);
window.addEventListener('storage', (e) => {
  if (e.key === KEY) applyTheme();
});

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, getTheme);
  const dark = useSyncExternalStore(subscribe, isDark);
  return { theme, dark };
}
