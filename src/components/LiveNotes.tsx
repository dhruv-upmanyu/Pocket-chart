import { useEffect, useRef, useState } from 'react';
import { CaptionsIcon, CircleDotIcon, PencilIcon, SendIcon, SparklesIcon } from 'lucide-react';
import { LANGUAGES, useSpeech, useSpeechLanguage } from '../lib/useSpeech';
import { appendLine, type Speaker } from '../lib/transcript';
import type { Scribe } from '../lib/scribe';
import { UnderstoodFields } from './UnderstoodFields';

interface LiveNotesProps {
  scribe: Scribe;
  notes: boolean;
  onNotes: (on: boolean) => void;
  micOn: boolean;
  /** Google Meet / Zoom: this computer's mic is all we hear, so the doctor picks who is talking */
  external: boolean;
  patientCaptions: boolean;
}

/** Transcript on the left tab, the chart filling itself on the right tab. */
export function LiveNotes({ scribe, notes, onNotes, micOn, external, patientCaptions }: LiveNotesProps) {
  const [lang, setLang] = useSpeechLanguage();
  const [tab, setTab] = useState<'fields' | 'transcript'>('fields');
  const [editing, setEditing] = useState(false);
  const [speaker, setSpeaker] = useState<Speaker>('Doctor');
  const [typedBy, setTypedBy] = useState<Speaker>('Doctor');
  const [typed, setTyped] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const speakerNow = useRef(speaker);
  speakerNow.current = external ? speaker : 'Doctor';

  const { setTranscript } = scribe;
  const { supported, listening, interim, start, stop } = useSpeech(lang, (phrase) =>
    setTranscript((t) => appendLine(t, speakerNow.current, phrase))
  );

  const shouldListen = notes && micOn && supported;
  useEffect(() => {
    if (shouldListen) start();
    else stop();
  }, [shouldListen, start, stop]);

  const { transcript } = scribe.draft;
  useEffect(() => {
    if (tab === 'transcript') end.current?.scrollIntoView({ block: 'nearest' });
  }, [transcript, tab]);

  return (
    <section className="card flex min-h-[26rem] flex-col overflow-hidden lg:min-h-0">
      <div className="brand-panel space-y-2 p-4 text-white">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 font-semibold">
            <SparklesIcon className="h-5 w-5 text-teal-300" />
            Live Scribe
          </h3>
          <button
            type="button"
            onClick={() => onNotes(!notes)}
            className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${notes ? 'bg-red-500' : 'bg-glass/15 hover:bg-glass/25'}`}>
            <CircleDotIcon className={`h-3.5 w-3.5 ${listening ? 'animate-pulse' : ''}`} />
            {notes ? 'Stop notes' : 'Start notes'}
          </button>
        </div>
        <p className="line-clamp-2 text-xs text-white/75" aria-live="polite">
          {interim ||
            (!supported
              ? 'Voice needs Chrome or Edge. Type lines below instead.'
              : !notes
                ? 'Tell the patient before you start notes.'
                : !micOn
                  ? 'Paused while you are muted.'
                  : external
                    ? `Listening. Writing as ${speaker}.`
                    : patientCaptions
                      ? 'Listening to you and the patient.'
                      : 'Listening to you. The patient is not sharing captions.')}
        </p>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={lang}
            disabled={notes}
            onChange={(e) => setLang(e.target.value)}
            aria-label="Language you will speak"
            className="rounded-md bg-ink-800 px-2 py-1 text-white disabled:opacity-60">
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={scribe.autoFill} onChange={(e) => scribe.setAutoFill(e.target.checked)} />
            Auto-fill
          </label>
          {external &&
            (['Doctor', 'Patient'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSpeaker(s)}
                className={`rounded-md px-2 py-1 ${speaker === s ? 'bg-teal-400 font-semibold text-ink-950' : 'bg-glass/15'}`}>
                {s} talking
              </button>
            ))}
        </div>
      </div>

      <div className="flex border-b border-slate-200 text-sm" role="tablist">
        {(['fields', 'transcript'] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`flex-1 py-2.5 font-medium ${tab === t ? 'border-b-2 border-blue-600 text-blue-600' : 'text-slate-500'}`}>
            {t === 'fields' ? `Chart fields (${scribe.fields.length})` : 'Transcript'}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {tab === 'fields' ? (
          <UnderstoodFields scribe={scribe} />
        ) : editing ? (
          <textarea
            autoFocus
            value={transcript}
            onChange={(e) => setTranscript(() => e.target.value)}
            onBlur={() => setEditing(false)}
            aria-label="Edit transcript"
            className="input h-full min-h-[12rem]"
          />
        ) : (
          <div className="space-y-2 text-sm" data-testid="transcript">
            {transcript && (
              <button onClick={() => setEditing(true)} className="flex items-center gap-1 text-xs font-medium text-blue-600">
                <PencilIcon className="h-3 w-3" />
                Fix a mis-heard word
              </button>
            )}
            {transcript
              .split('\n')
              .filter((l) => l.trim())
              .map((line, i) => (
                <p
                  key={i}
                  className={`rounded-xl px-3 py-2 text-slate-900 ${line.startsWith('Patient:') ? 'mr-6 bg-slate-100' : 'ml-6 bg-blue-50'}`}>
                  {line}
                </p>
              ))}
            {!transcript && (
              <p className="flex items-center justify-center gap-2 p-6 text-xs text-slate-500">
                <CaptionsIcon className="h-4 w-4" />
                The conversation will appear here.
              </p>
            )}
            <div ref={end} />
          </div>
        )}
      </div>

      <form
        className="flex gap-2 border-t border-slate-200 p-2"
        onSubmit={(e) => {
          e.preventDefault();
          setTranscript((t) => appendLine(t, typedBy, typed));
          setTyped('');
        }}>
        <select
          value={typedBy}
          onChange={(e) => setTypedBy(e.target.value as Speaker)}
          aria-label="Who said it"
          className="rounded-lg border border-slate-200 bg-white px-1 text-xs text-slate-700">
          <option>Doctor</option>
          <option>Patient</option>
        </select>
        <input
          name="typed-line"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="Or type what was said"
          aria-label="Type what was said"
          className="input min-w-0 py-2"
        />
        <button className="btn btn-primary px-3" aria-label="Add line">
          <SendIcon className="h-4 w-4" />
        </button>
      </form>
    </section>
  );
}
