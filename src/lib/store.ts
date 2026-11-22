/**
 * App data, saved in this browser (localStorage) and shared between its tabs.
 * There is no server: clearing site data or using another browser starts from the sample data.
 */
import { useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import {
  mockActivities,
  mockLabReports,
  mockNotifications,
  mockPatients,
  mockSavedCharts,
  mockSchedule
} from '../data/mockData';
import type {
  ActivityItem,
  ChartDraft,
  LabReport,
  Notification,
  Patient,
  RecordChange,
  SavedChart,
  ScheduleItem,
  TextFieldKey
} from '../types';

const STORAGE_KEY = 'medscribe_data_v1';

export interface AppData {
  patients: Patient[];
  charts: SavedChart[];
  reports: LabReport[];
  schedule: ScheduleItem[];
  activities: ActivityItem[];
  notifications: Notification[];
  /** Unsaved new charts, by patient id */
  drafts: Record<string, ChartDraft | undefined>;
  /** Unsaved medical record edits, by patient id */
  recordDrafts: Record<string, Partial<Record<TextFieldKey, RecordChange>> | undefined>;
}

const sampleData = (): AppData => ({
  patients: mockPatients,
  charts: mockSavedCharts,
  reports: mockLabReports,
  schedule: mockSchedule,
  activities: mockActivities,
  notifications: mockNotifications,
  drafts: {},
  recordDrafts: {}
});

function read(): AppData {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return sampleData();
    const parsed = JSON.parse(saved) as Partial<AppData>;
    if (!Array.isArray(parsed.patients) || !Array.isArray(parsed.charts)) return sampleData();
    return { ...sampleData(), ...parsed };
  } catch {
    return sampleData();
  }
}

let data = read();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

window.addEventListener('storage', (e) => {
  if (e.key !== STORAGE_KEY && e.key !== null) return;
  data = read();
  emit();
});

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const getData = () => data;
export const useData = () => useSyncExternalStore(subscribe, getData);

export function update(recipe: (current: AppData) => AppData) {
  const next = recipe(data);
  if (next === data) return;
  data = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    toast.error('Could not save in this browser', {
      id: 'storage-failed',
      description: 'Storage is full or blocked. Changes will be lost on refresh.'
    });
  }
  emit();
}

export function resetData() {
  update(sampleData);
}
