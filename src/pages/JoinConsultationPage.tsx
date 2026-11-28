import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CaptionsIcon, CrossIcon, ShieldCheckIcon, VideoIcon } from 'lucide-react';
import { useLocalMedia } from '../lib/useLocalMedia';
import { randomId, useConsultation, type CallStatus } from '../lib/useConsultation';
import { LANGUAGES, useSpeech, useSpeechLanguage } from '../lib/useSpeech';
import { CallStage, DeviceToggles, SelfView } from '../components/CallStage';

const MESSAGES: Partial<Record<CallStatus, string>> = {
  connecting: 'Connecting...',
  'waiting-admit': 'You are in the waiting room. The doctor will let you in shortly.',
  'no-room': 'The doctor has not opened the room yet. This page joins automatically when they do.',
  linking:
    'The doctor let you in. Starting video... If this takes over 20 seconds, try another network or ask for a Meet link.',
  reconnecting: 'Connection lost. Reconnecting...'
};
const FINISHED: Partial<Record<CallStatus, [string, string]>> = {
  ended: ['Consultation ended', 'Thank you. You can close this tab now.'],
  denied: ['Not admitted', 'The doctor could not admit you. Ask the clinic for a new link.'],
  elsewhere: ['Open in another tab', 'This consultation is open in another tab or window. Continue there.'],
  busy: ['Room is occupied', 'Someone else is already in this consultation. Ask the clinic for a new link.'],
  error: ['Could not connect', 'Check your connection, then refresh this page.']
};

function Brand() {
  return (
    <div className="flex items-center gap-2 font-bold text-slate-900">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
        <CrossIcon className="h-4 w-4 fill-current" />
      </span>
      MedScribe AI
      <span className="font-normal text-slate-500">Video Visit</span>
    </div>
  );
}

/** What the patient sees after opening the doctor's link. */
export function JoinConsultationPage() {
  const { room = '' } = useParams();
  const media = useLocalMedia();
  const [lang, setLang] = useSpeechLanguage();

  // sessionStorage, so a refresh keeps this patient's place in the room
  const [secret] = useState(() => {
    const key = `consult-guest:${room}`;
    const saved = sessionStorage.getItem(key) ?? randomId();
    sessionStorage.setItem(key, saved);
    return saved;
  });
  const [name, setName] = useState('');
  const [joined, setJoined] = useState(false);
  const [consent, setConsent] = useState(false);

  const call = useConsultation({ role: 'guest', room, secret, name: name.trim(), active: joined, media, notes: consent });
  const { listening, start, stop, supported } = useSpeech(lang, (phrase) => {
    call.sendCaption(phrase);
  });

  // Captions run only while the doctor is taking notes, the patient agreed, and the mic is on
  const shouldCaption = call.status === 'connected' && !!call.peer?.notes && consent && media.micOn && supported;
  useEffect(() => {
    if (shouldCaption) start();
    else stop();
  }, [shouldCaption, start, stop]);

  const { release } = media;
  const finished = joined ? FINISHED[call.status] : undefined;
  useEffect(() => {
    if (finished) release();
  }, [finished, release]);

  if (!/^[a-f0-9]{32}$/.test(room) || finished) {
    const [title, text] = finished ?? ['This link is not valid', 'Ask the clinic to send the link again.'];
    return (
      <main className="page-bg flex min-h-screen items-center justify-center p-4">
        <div className="card w-full max-w-md space-y-4 p-8 text-center">
          <div className="flex justify-center">
            <Brand />
          </div>
          <h1 className="text-xl font-bold text-slate-900">{title}</h1>
          <p className="text-sm text-slate-500">{text}</p>
        </div>
      </main>
    );
  }

  if (!joined)
    return (
      <main className="page-bg flex min-h-screen items-center justify-center p-4">
        <div className="card grid w-full max-w-4xl overflow-hidden md:grid-cols-2">
          <div className="relative min-h-[18rem] bg-ink-950">
            <SelfView media={media} name="Camera is off" className="absolute inset-0" />
            <div className="absolute inset-x-0 bottom-3 flex justify-center gap-3">
              <DeviceToggles media={media} />
            </div>
          </div>
          <form
            className="space-y-4 p-6 sm:p-8"
            onSubmit={(e) => {
              e.preventDefault();
              setJoined(true);
            }}>
            <Brand />
            <h1 className="text-2xl font-bold text-slate-900">Ready to see the doctor?</h1>
            <label className="block text-sm font-medium text-slate-700">
              Your name
              <input
                required
                maxLength={60}
                name="guest-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="input mt-1.5"
              />
            </label>
            <label className="flex cursor-pointer items-start gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                name="consent"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-1 accent-blue-600"
              />
              <span>
                I agree that what I say may be turned into text for the doctor's notes.
                <span className="block text-xs text-slate-500">
                  Optional. Your browser's speech service processes the audio. Video is never recorded.
                </span>
              </span>
            </label>
            {consent && (
              <select value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Language you will speak" className="input">
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            )}
            {media.problem && <p className="text-xs text-amber-700">{media.problem}</p>}
            <button disabled={!media.ready} className="btn btn-primary w-full py-3">
              <VideoIcon className="h-4 w-4" />
              {media.ready ? 'Ask to join' : 'Allow camera and microphone...'}
            </button>
            <p className="flex items-center gap-1.5 text-xs text-slate-500">
              <ShieldCheckIcon className="h-4 w-4 text-emerald-600" />
              The doctor has to admit you. Video goes directly between your devices.
            </p>
            <p className="text-xs text-amber-700">Test prototype: do not share real health information.</p>
          </form>
        </div>
      </main>
    );

  return (
    <main className="page-bg flex h-[100dvh] flex-col gap-3 p-3 sm:p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <Brand />
        {call.peer?.notes && (
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
            <CaptionsIcon className="h-4 w-4 text-blue-600" />
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            {consent
              ? listening
                ? 'Sharing captions with the doctor'
                : 'Captions paused'
              : 'The doctor is taking notes. Share my captions'}
          </label>
        )}
      </header>
      {!call.doctorPresent && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-700">
          The doctor stepped away for a moment. Please stay on this page.
        </p>
      )}
      <CallStage
        call={call}
        media={media}
        myName={name}
        peerName="Doctor"
        messages={MESSAGES}
        onLeave={() => {
          if (window.confirm('Leave the consultation?')) void call.leave();
        }}
      />
    </main>
  );
}
