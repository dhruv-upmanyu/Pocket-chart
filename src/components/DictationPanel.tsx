import { useCallback, useEffect } from 'react';
import { AlertTriangleIcon, MicIcon, SparklesIcon, SquareIcon, Trash2Icon } from 'lucide-react';
import { appendSpeech, LANGUAGES, useSpeech, useSpeechLanguage } from '../lib/useSpeech';
import type { Scribe } from '../lib/scribe';
import { UnderstoodFields } from './UnderstoodFields';

const SAMPLES = {
  English:
    'Patient complains of mild chest pain and shortness of breath for 2 days. No fever. ' +
    'Heart rate is eighty eight beats per minute. Blood pressure one forty five over ninety. ' +
    'Temperature 99 degrees Fahrenheit. Oxygen saturation 96 percent. ' +
    'Currently taking amlodipine. Father had a heart attack. Diagnosis is stable angina. ' +
    'Prescribe atorvastatin 20 mg at night for 30 days. Avoid oily food. Follow up after one week.',
  Hinglish:
    'Patient ko teen din se bukhar aur khansi hai lekin ulti nahi hai. ' +
    'BP ek sau tees by assi hai. Temperature 101 F. Dust se allergy hai. ' +
    'Viral fever lag raha hai. Paracetamol 650 mg din mein teen baar lena. 5 din baad dikhana.'
};

export function DictationPanel({ scribe }: { scribe: Scribe }) {
  const [lang, setLang] = useSpeechLanguage();
  const { setTranscript } = scribe;
  const { supported, listening, interim, start, stop } = useSpeech(lang, (phrase) =>
    setTranscript((t) => appendSpeech(t, phrase))
  );

  const toggle = useCallback(() => (listening ? stop() : start()), [listening, start, stop]);

  // Space toggles the mic, but only when nothing else has focus
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || e.target !== document.body || !supported) return;
      if (document.querySelector('body > .fixed')) return; // a dialog is open
      e.preventDefault();
      toggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle, supported]);

  return (
    <div className="card flex flex-col overflow-hidden lg:max-h-[calc(100vh-6rem)]">
      <div className="brand-panel px-4 py-4 text-white">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 font-semibold">
            <SparklesIcon className="h-5 w-5 text-teal-300" />
            AI Dictation Assistant
          </h3>
          <label className="flex cursor-pointer items-center gap-1.5 text-xs">
            <input
              type="checkbox"
              checked={scribe.autoFill}
              onChange={(e) => scribe.setAutoFill(e.target.checked)}
              className="accent-teal-400"
            />
            Auto-fill
          </label>
        </div>
        <div className="mt-4 flex items-center gap-4">
          <button
            type="button"
            onClick={toggle}
            disabled={!supported}
            aria-label={listening ? 'Stop dictation' : 'Start dictation'}
            className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full transition-all disabled:opacity-40 ${
              listening ? 'animate-pulse bg-red-500 ring-4 ring-red-500/30' : 'bg-glass/15 hover:bg-glass/25'
            }`}>
            {listening ? <SquareIcon className="h-5 w-5 fill-current" /> : <MicIcon className="h-6 w-6" />}
          </button>
          <div className="min-w-0 text-sm" aria-live="polite">
            <p className="font-medium">
              {listening ? 'Listening...' : supported ? 'Tap and speak' : 'Voice unavailable'}
            </p>
            <p className="line-clamp-2 text-xs text-white/75">
              {interim ||
                (scribe.autoFill
                  ? 'The form fills itself as you talk. Space starts and stops.'
                  : 'Auto-fill is off. Accept fields yourself.')}
            </p>
          </div>
        </div>
      </div>

      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto p-4">
        {!supported && (
          <div className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">
            <AlertTriangleIcon className="h-4 w-4 shrink-0" />
            Voice input needs Chrome or Edge. Typing or pasting notes fills the form the same way.
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <select
            value={lang}
            onChange={(e) => setLang(e.target.value)}
            disabled={listening}
            aria-label="Recognition language"
            className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-700 disabled:opacity-60">
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500">Sample:</span>
            {Object.entries(SAMPLES).map(([name, text]) => (
              <button
                key={name}
                type="button"
                disabled={listening}
                onClick={() => setTranscript(() => text)}
                className="font-medium text-blue-600 disabled:opacity-50">
                {name}
              </button>
            ))}
          </div>
        </div>

        <div className="relative shrink-0">
          <textarea
            value={scribe.draft.transcript}
            onChange={(e) => setTranscript(() => e.target.value)}
            readOnly={listening}
            rows={5}
            aria-label="Transcript"
            placeholder={'Speak or type, e.g. "Patient has fever for 3 days, no cough. BP one forty over ninety."'}
            className="input resize-y pr-10 leading-relaxed"
          />
          <button
            type="button"
            onClick={scribe.clear}
            disabled={listening || !scribe.draft.transcript}
            title="Clear transcript (keeps filled fields)"
            className="icon-btn absolute right-1 top-1 disabled:opacity-30">
            <Trash2Icon className="h-4 w-4" />
          </button>
        </div>

        <UnderstoodFields scribe={scribe} />

        <p className="text-[11px] text-slate-500">
          Understanding runs on this computer. The browser's speech service processes audio online, so use demo data
          only.
        </p>
      </div>
    </div>
  );
}
