import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertOctagonIcon,
  ArrowLeftIcon,
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  FileCheckIcon,
  UserXIcon,
  VideoIcon
} from 'lucide-react';
import { toast } from 'sonner';
import { useData } from '../lib/store';
import { editDraft, endRoom } from '../lib/actions';
import { api, errorMessage } from '../lib/api';
import { useScribe } from '../lib/scribe';
import { recordedAllergy, safetyAlerts } from '../lib/clinical';
import { ageFromDob, latestValue } from '../lib/chartForm';
import { useLocalMedia } from '../lib/useLocalMedia';
import { useConsultation, type CallStatus } from '../lib/useConsultation';
import { CallStage, DeviceToggles, SelfView } from '../components/CallStage';
import { LiveNotes } from '../components/LiveNotes';
import { appendLine } from '../lib/transcript';
import { Avatar, EmptyState } from '../components/ui';
import type { Patient, User } from '../types';

const MESSAGES: Partial<Record<CallStatus, string>> = {
  connecting: 'Opening the room...',
  'waiting-guest': 'Waiting for the patient. Share the invite link with them.',
  linking:
    'Starting video... If this takes over 20 seconds, the two networks may be blocking a direct call. Try the same Wi-Fi, or use Meet / Zoom mode.',
  reconnecting: 'Connection lost. Trying to reconnect...',
  ended: 'Consultation ended.',
  elsewhere: 'This visit is now open in another tab or window. Continue there, or refresh this page to use it here.',
  error: 'Could not reach the call server, or this room was ended. Refresh to open it again.'
};

type Mode = 'lobby' | 'call' | 'external';

const MAX_TRANSCRIPT = 60_000; // about two hours of speech

const MEETING_HOST = /^(?:meet\.google\.com|(?:[\w-]+\.)*zoom\.us|teams\.microsoft\.com|teams\.live\.com)$/;

function meetingUrl(value: string) {
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    return url.protocol === 'https:' && MEETING_HOST.test(url.hostname) ? url.href : '';
  } catch {
    return '';
  }
}

export function ConsultationRoomPage({ user }: { user: User }) {
  const { id } = useParams();
  const patient = useData().patients.find((p) => p.id === id);
  const [mode, setMode] = useState<Mode>('lobby');

  if (!patient)
    return (
      <div className="card">
        <EmptyState icon={UserXIcon} title="Patient not found" />
      </div>
    );
  // Google Meet needs the camera for itself, so our media only opens for the built-in call
  return mode === 'external' ? (
    <ExternalVisit patient={patient} onBack={() => setMode('lobby')} />
  ) : (
    <BuiltInVisit patient={patient} user={user} mode={mode} setMode={setMode} />
  );
}

function VisitHeader({ patient, children }: { patient: Patient; children?: React.ReactNode }) {
  const { history, draft } = useScribe(patient.id);
  const allergy = recordedAllergy(history);
  const alerts = safetyAlerts(draft.form, history);
  const diagnosis = latestValue(history, 'primaryDiagnosis').value;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <Link to="/consultations" className="icon-btn" aria-label="Back to consultations">
          <ArrowLeftIcon className="h-5 w-5" />
        </Link>
        <Avatar name={patient.name} />
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-bold text-slate-900">{patient.name}</h1>
          <p className="truncate text-xs text-slate-500">
            {patient.id} · {patient.gender}, {ageFromDob(patient.dob)} yrs{diagnosis && ` · ${diagnosis}`}
          </p>
        </div>
        {allergy && (
          <span className="flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-1 text-xs font-semibold text-red-700">
            <AlertOctagonIcon className="h-3.5 w-3.5" />
            Allergy: {allergy}
          </span>
        )}
        {children}
      </div>
      {alerts.map((a) => (
        <p key={a} role="alert" className="rounded-lg bg-red-100 px-3 py-2 text-sm font-medium text-red-700">
          {a}
        </p>
      ))}
    </div>
  );
}

interface Room {
  room: string;
  secret: string;
  addresses: string[]; // this computer's Wi-Fi addresses, in share mode
}

/** The server gives the same room until the visit ends, so a link sent earlier keeps working. */
function useRoom(patientId: string) {
  const [room, setRoom] = useState<Room>();
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    api.post<Room>('/api/rooms', { patientId }).then(
      (r) => live && setRoom(r),
      (e: unknown) => live && setError(errorMessage(e))
    );
    return () => {
      live = false;
    };
  }, [patientId]);

  let link = '';
  if (room) {
    const { origin, protocol, hostname, port } = window.location;
    // A "localhost" link would not open on the patient's phone
    const local = room.addresses[0] && /^(?:localhost|127\.)/.test(hostname);
    link = `${local ? `${protocol}//${room.addresses[0]}:${port}` : origin}/join/${room.room}`;
  }
  return { room: room?.room ?? '', secret: room?.secret ?? '', link, error };
}

function InviteLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex gap-2">
      <input
        readOnly
        value={link}
        data-testid="invite-link"
        aria-label="Patient invite link"
        onFocus={(e) => e.target.select()}
        className="input min-w-0 py-2 text-xs"
      />
      <button
        type="button"
        onClick={() =>
          navigator.clipboard?.writeText(link).then(
            () => {
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            },
            () => toast.error('Could not copy. Select the link and copy it.')
          )
        }
        className="btn btn-secondary">
        {copied ? <CheckIcon className="h-4 w-4" /> : <CopyIcon className="h-4 w-4" />}
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

function BuiltInVisit({ patient, user, mode, setMode }: { patient: Patient; user: User; mode: Mode; setMode: (m: Mode) => void }) {
  const navigate = useNavigate();
  const media = useLocalMedia();
  const scribe = useScribe(patient.id);
  const [notes, setNotes] = useState(false);

  const { room, secret, link, error: roomError } = useRoom(patient.id);
  const inCall = mode === 'call';

  const call = useConsultation({
    role: 'doctor',
    room,
    secret,
    name: user.name,
    active: inCall,
    media,
    notes,
    // Captions are kept only while the doctor has notes switched on
    onCaption: (text) => {
      if (!notes) return;
      scribe.setTranscript((t) => (t.length < MAX_TRANSCRIPT ? appendLine(t, 'Patient', text) : t));
      // Captions only ever arrive after the patient agreed
      editDraft(patient.id, (d) =>
        d.consultation && !d.consultation.patientConsented
          ? { ...d, consultation: { ...d.consultation, patientConsented: true } }
          : d
      );
    }
  });

  useEffect(() => {
    if (!inCall) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [inCall]);

  const { connectedAt } = call;
  useEffect(() => {
    if (connectedAt)
      editDraft(patient.id, (d) =>
        d.consultation ? d : { ...d, consultation: { startedAt: new Date(connectedAt).toISOString(), seconds: 0 } }
      );
  }, [connectedAt, patient.id]);

  const endVisit = () => {
    if (!window.confirm('End the consultation for both of you and review the chart?')) return;
    setNotes(false);
    if (connectedAt)
      editDraft(patient.id, (d) => ({
        ...d,
        consultation: (() => {
          const startedAt = d.consultation?.startedAt ?? new Date(connectedAt).toISOString();
          return { ...d.consultation, startedAt, seconds: Math.round((Date.now() - Date.parse(startedAt)) / 1000) };
        })()
      }));
    void call.leave();
    media.release();
    void endRoom(room);
    navigate(`/patients/${patient.id}?tab=new_chart`);
  };

  if (!inCall)
    return (
      <div className="space-y-5">
        <VisitHeader patient={patient} />
        <div className="grid gap-5 lg:grid-cols-5">
          <div className="relative min-h-[20rem] overflow-hidden rounded-2xl bg-ink-950 lg:col-span-3">
            <SelfView media={media} name="Camera is off" className="absolute inset-0" />
            <div className="absolute inset-x-0 bottom-4 flex justify-center gap-3">
              <DeviceToggles media={media} />
            </div>
          </div>
          <div className="space-y-4 lg:col-span-2">
            <div className="card space-y-3 p-5">
              <h2 className="font-semibold text-slate-900">Video consultation</h2>
              <p className="text-sm text-slate-500">
                Send this link to the patient. They need no login, and wait until you admit them.
              </p>
              <InviteLink link={link} />
              {roomError && <p role="alert" className="text-xs text-red-600">{roomError}</p>}
              {media.problem && <p className="text-xs text-amber-700">{media.problem}</p>}
              <button onClick={() => setMode('call')} disabled={!media.ready || !room} className="btn btn-primary w-full py-3">
                <VideoIcon className="h-4 w-4" />
                {media.ready ? 'Open room' : 'Allow camera and microphone...'}
              </button>
              {link && /^(?:localhost|127\.)/.test(new URL(link).hostname) && (
                <p className="text-xs text-slate-500">
                  This link works on this computer. For a phone on the same Wi-Fi, run <b>npm run share</b>.
                </p>
              )}
            </div>
            <div className="card space-y-2 p-5">
              <h2 className="font-semibold text-slate-900">Already using Google Meet or Zoom?</h2>
              <p className="text-sm text-slate-500">Hold the call there and let MedScribe write the chart here.</p>
              <button
                onClick={() => {
                  media.release();
                  setMode('external');
                }}
                className="btn btn-secondary w-full">
                <ExternalLinkIcon className="h-4 w-4" />
                Use Meet / Zoom
              </button>
            </div>
          </div>
        </div>
      </div>
    );

  const knocking = call.status === 'knocking';
  const waiting = call.status === 'waiting-guest';

  return (
    <div className="flex flex-col gap-4 lg:h-[calc(100vh-8rem)]">
      <VisitHeader patient={patient}>
        <button onClick={endVisit} className="btn btn-primary">
          <FileCheckIcon className="h-4 w-4" />
          End &amp; review chart
        </button>
      </VisitHeader>
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[minmax(0,1fr)]">
        <div className="flex min-h-0 flex-col">
          <CallStage
            call={call}
            media={media}
            myName="You"
            peerName={call.guestName || patient.name}
            messages={MESSAGES}
            onLeave={endVisit}
            overlay={
              knocking ? (
                <div className="space-y-3">
                  <p className="font-medium">{call.guestName} wants to join</p>
                  <p className="text-xs text-ink-300">Check that this is {patient.name} before admitting.</p>
                  <div className="flex justify-center gap-2">
                    <button onClick={() => void call.admit()} className="btn btn-primary">
                      Admit
                    </button>
                    <button onClick={() => void call.deny()} className="btn btn-danger">
                      Deny
                    </button>
                  </div>
                </div>
              ) : waiting ? (
                <div className="w-full max-w-md space-y-3">
                  <p className="text-sm text-ink-300">{MESSAGES['waiting-guest']}</p>
                  <InviteLink link={link} />
                </div>
              ) : undefined
            }
          />
        </div>
        <LiveNotes
          scribe={scribe}
          notes={notes}
          onNotes={setNotes}
          micOn={media.micOn}
          external={false}
          patientCaptions={!!call.peer?.notes}
        />
      </div>
    </div>
  );
}

function ExternalVisit({ patient, onBack }: { patient: Patient; onBack: () => void }) {
  const navigate = useNavigate();
  const scribe = useScribe(patient.id);
  const [notes, setNotes] = useState(false);
  const [value, setValue] = useState('');
  const url = meetingUrl(value.trim());
  const [startedAt] = useState(() => Date.now());

  const finish = () => {
    setNotes(false);
    if (scribe.draft.transcript)
      editDraft(patient.id, (d) => ({
        ...d,
        consultation: { startedAt: new Date(startedAt).toISOString(), seconds: Math.round((Date.now() - startedAt) / 1000) }
      }));
    navigate(`/patients/${patient.id}?tab=new_chart`);
  };

  return (
    <div className="space-y-4">
      <VisitHeader patient={patient}>
        <button onClick={finish} className="btn btn-primary">
          <FileCheckIcon className="h-4 w-4" />
          Finish &amp; review chart
        </button>
      </VisitHeader>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="card h-fit space-y-4 p-6">
          <h2 className="font-semibold text-slate-900">Google Meet / Zoom / Teams</h2>
          <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-700">
            <li>
              <a href="https://meet.google.com/new" target="_blank" rel="noreferrer" className="font-medium text-blue-600">
                Create a Google Meet
              </a>{' '}
              or paste an existing link below.
            </li>
            <li>Tell the patient you are taking notes, then press Start notes.</li>
            <li>Use speakers, not headphones, if the patient's voice should be heard.</li>
            <li>Switch "Doctor talking" / "Patient talking" as the conversation goes.</li>
          </ol>
          <div className="flex gap-2">
            <input
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="meet.google.com/abc-defg-hij"
              aria-label="Meeting link"
              className="input min-w-0"
            />
            <button
              disabled={!url}
              onClick={() => window.open(url, '_blank', 'noopener,noreferrer')}
              className="btn btn-primary">
              Open
            </button>
          </div>
          {value && !url && <p className="text-xs text-red-600">Paste a Google Meet, Zoom or Teams link.</p>}
          <button onClick={onBack} className="text-sm font-medium text-blue-600">
            Use the built-in video call instead
          </button>
        </div>
        <div className="flex flex-col lg:h-[calc(100vh-11rem)]">
          <LiveNotes scribe={scribe} notes={notes} onNotes={setNotes} micOn external patientCaptions={false} />
        </div>
      </div>
    </div>
  );
}
