import { useMemo, useState } from 'react';
import { CheckCircle2Icon, EarIcon, MicIcon, PlayIcon, RotateCcwIcon, SquareIcon, XCircleIcon } from 'lucide-react';
import { extractFields } from '../lib/extractFields';
import { checkUnderstanding, hearingAccuracy, VOICE_CASES, type VoiceCase } from '../lib/voiceTests';
import { appendSpeech, LANGUAGES, useSpeech, useSpeechLanguage } from '../lib/useSpeech';
import { PageHeader } from '../components/ui';
import { scoreStyle } from '../lib/scoreStyle';

const TABS = [
  ['read', 'Read aloud test'],
  ['free', 'Say anything'],
  ['all', 'Test all sentences']
] as const;

function Result({ ok }: { ok: boolean }) {
  return ok ? (
    <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-emerald-700">
      <CheckCircle2Icon className="h-4 w-4" /> Pass
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-red-600">
      <XCircleIcon className="h-4 w-4" /> Fail
    </span>
  );
}

function Recorder({ value, onChange }: { value: string; onChange: (change: (v: string) => string) => void }) {
  const [lang, setLang] = useSpeechLanguage();
  const { supported, listening, interim, start, stop } = useSpeech(lang, (p) => onChange((v) => appendSpeech(v, p)));
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={listening ? stop : start} disabled={!supported} className={`btn ${listening ? 'btn-danger' : 'btn-primary'}`}>
          {listening ? <SquareIcon className="h-4 w-4" /> : <MicIcon className="h-4 w-4" />}
          {listening ? 'Stop' : 'Record'}
        </button>
        <select
          value={lang}
          disabled={listening}
          onChange={(e) => setLang(e.target.value)}
          aria-label="Recognition language"
          className="input w-auto py-2">
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label}
            </option>
          ))}
        </select>
        <button onClick={() => onChange(() => '')} disabled={listening || !value} className="btn btn-secondary">
          <RotateCcwIcon className="h-4 w-4" />
          Clear
        </button>
      </div>
      <textarea
        value={value}
        onChange={(e) => {
          const { value: next } = e.target;
          onChange(() => next);
        }}
        rows={3}
        name="heard"
        aria-label="What was heard"
        placeholder={supported ? 'What the browser hears appears here. You can also type.' : 'Voice needs Chrome or Edge. Type here instead.'}
        className="input"
      />
      {interim && <p className="text-xs italic text-slate-500">{interim}</p>}
    </div>
  );
}

function ReadAloud() {
  const cases = VOICE_CASES.filter((c) => c.language !== 'Conversation');
  const [test, setTest] = useState<VoiceCase>(cases[0]);
  const [heard, setHeard] = useState('');
  const results = heard.trim() ? checkUnderstanding(test, heard) : [];
  const accuracy = heard.trim() ? hearingAccuracy(test.say, heard) : null;

  return (
    <div className="grid gap-5 lg:grid-cols-5">
      <ul className="card max-h-[32rem] divide-y divide-slate-100 overflow-y-auto lg:col-span-2">
        {cases.map((c) => (
          <li key={c.id}>
            <button
              onClick={() => {
                setTest(c);
                setHeard('');
              }}
              className={`w-full px-4 py-3 text-left hover:bg-slate-50 ${c.id === test.id ? 'bg-blue-50' : ''}`}>
              <span className="block text-sm font-medium text-slate-900">{c.skill}</span>
              <span className="text-xs text-slate-500">{c.language}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="card space-y-4 p-5 lg:col-span-3" key={test.id}>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Read this aloud</p>
          <p className="mt-2 text-xl font-semibold leading-relaxed text-slate-900">"{test.say}"</p>
          {test.language === 'Hindi' && <p className="text-xs text-slate-500">Choose हिंदी as the language first.</p>}
        </div>
        <Recorder value={heard} onChange={setHeard} />
        {accuracy !== null && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-slate-200 p-3">
                <p className="text-xs text-slate-500">Hearing (words correct)</p>
                <p className="text-2xl font-semibold text-slate-900">{accuracy}%</p>
              </div>
              <div className="rounded-xl border border-slate-200 p-3" data-testid="understanding">
                <p className="text-xs text-slate-500">Understanding (fields correct)</p>
                <p className="text-2xl font-semibold text-slate-900">
                  {results.filter((r) => r.ok).length}/{results.length}
                </p>
              </div>
            </div>
            <ul className="divide-y divide-slate-100 text-sm">
              {results.map((r) => (
                <li key={r.key} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 break-words text-slate-700">
                    {r.key}: expected <b>{r.expected ?? 'nothing'}</b>, got <b>{r.actual ?? 'nothing'}</b>
                  </span>
                  <Result ok={r.ok} />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}

function FreeText() {
  const [heard, setHeard] = useState('');
  const fields = useMemo(() => extractFields(heard), [heard]);
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="card h-fit space-y-3 p-5">
        <p className="text-sm text-slate-500">
          Try English, Hinglish or Hindi. Start lines with "Doctor:" and "Patient:" to test a conversation.
        </p>
        <Recorder value={heard} onChange={setHeard} />
      </div>
      <div className="card p-5">
        <h2 className="mb-2 font-semibold text-slate-900">What was understood</h2>
        {fields.length ? (
          <ul className="divide-y divide-slate-100">
            {fields.map((f) => (
              <li key={f.key} className="py-2.5">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  {f.label}
                  <span className={`rounded px-1.5 py-0.5 font-semibold ${scoreStyle(f.confidenceScore)}`}>{f.confidenceScore}%</span>
                </div>
                <p className="break-words text-sm font-semibold text-slate-900">{f.value}</p>
                {f.note && <p className="text-xs text-amber-700">{f.note}</p>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-6 text-center text-sm text-slate-500">Nothing yet.</p>
        )}
      </div>
    </div>
  );
}

function AllCases() {
  const [results, setResults] = useState<{ test: VoiceCase; ok: boolean }[]>();
  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
        <p className="max-w-xl text-sm text-slate-500" data-testid="suite-result">
          {results
            ? `${results.filter((r) => r.ok).length} of ${results.length} sentences understood correctly.`
            : 'Checks understanding on fixed sentences without the microphone.'}{' '}
          These sentences are a regression check, not a clinical accuracy figure.
        </p>
        <button
          onClick={() =>
            setResults(VOICE_CASES.map((test) => ({ test, ok: checkUnderstanding(test, test.say).every((r) => r.ok) })))
          }
          className="btn btn-primary">
          <PlayIcon className="h-4 w-4" />
          Run all
        </button>
      </div>
      <ul className="divide-y divide-slate-100">
        {VOICE_CASES.map((test) => {
          const result = results?.find((r) => r.test.id === test.id);
          return (
            <li key={test.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-900">
                  {test.skill} <span className="font-normal text-slate-500">· {test.language}</span>
                </p>
                <p className="whitespace-pre-line text-xs text-slate-500">{test.say}</p>
              </div>
              {result && <Result ok={result.ok} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function VoiceTestPage() {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('read');
  return (
    <div className="space-y-5">
      <PageHeader title="Voice Understanding Test" subtitle="See what the assistant hears and what it understands, before using it on a chart.">
        <EarIcon className="hidden h-8 w-8 text-blue-600 sm:block" />
      </PageHeader>
      <div className="flex gap-1 overflow-x-auto" role="tablist">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`btn ${tab === id ? 'btn-primary' : 'btn-secondary'}`}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'read' ? <ReadAloud /> : tab === 'free' ? <FreeText /> : <AllCases />}
    </div>
  );
}
