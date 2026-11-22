/** Connects speech, the understanding engine and a patient's chart draft. */
import { useMemo, useState } from 'react';
import { extractFields, type ExtractedField } from './extractFields';
import { acceptField, clearTranscript, rejectField, syncDraft } from './autofill';
import { checkAgainstRecord } from './clinical';
import { editDraft, emptyDraft } from './actions';
import { sortChartsNewestFirst } from './chartForm';
import { getData, useData } from './store';
import type { ChartDraft } from '../types';

const AUTO_KEY = 'medscribe_autofill';

const understand = (transcript: string, patientId: string) =>
  checkAgainstRecord(
    extractFields(transcript),
    sortChartsNewestFirst(getData().charts.filter((c) => c.patientId === patientId))
  );

export function useScribe(patientId: string) {
  const { drafts, charts } = useData();
  const [autoFill, setAuto] = useState(() => localStorage.getItem(AUTO_KEY) !== 'off');

  const draft = useMemo<ChartDraft>(() => drafts[patientId] ?? emptyDraft(), [drafts, patientId]);
  const history = useMemo(
    () => sortChartsNewestFirst(charts.filter((c) => c.patientId === patientId)),
    [charts, patientId]
  );
  const fields = useMemo(
    () => checkAgainstRecord(extractFields(draft.transcript), history),
    [draft.transcript, history]
  );

  const setTranscript = (change: (text: string) => string) =>
    editDraft(patientId, (d) => {
      const transcript = change(d.transcript);
      const next = { ...d, transcript };
      // Read the setting fresh: speech callbacks can outlive a render
      return localStorage.getItem(AUTO_KEY) === 'off' ? next : syncDraft(next, understand(transcript, patientId));
    });

  const setAutoFill = (on: boolean) => {
    setAuto(on);
    localStorage.setItem(AUTO_KEY, on ? 'on' : 'off');
    if (on) editDraft(patientId, (d) => syncDraft(d, understand(d.transcript, patientId)));
  };

  return {
    draft,
    history,
    fields,
    autoFill,
    setAutoFill,
    setTranscript,
    accept: (...list: ExtractedField[]) => editDraft(patientId, (d) => list.reduce(acceptField, d)),
    reject: (field: ExtractedField) => editDraft(patientId, (d) => rejectField(d, field)),
    clear: () => editDraft(patientId, clearTranscript)
  };
}

export type Scribe = ReturnType<typeof useScribe>;
