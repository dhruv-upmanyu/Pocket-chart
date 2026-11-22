import { useEffect, useRef, useState } from 'react';
import {
  Maximize2Icon,
  MessageSquareIcon,
  MicIcon,
  MicOffIcon,
  MonitorUpIcon,
  PhoneOffIcon,
  SendIcon,
  VideoIcon,
  VideoOffIcon,
  XIcon
} from 'lucide-react';
import { toast } from 'sonner';
import type { LocalMedia } from '../lib/useLocalMedia';
import type { CallStatus, Consultation } from '../lib/useConsultation';
import { clock } from '../lib/format';

/** The local picture, always muted so you do not hear yourself. */
export function SelfView({ media, name, className = '' }: { media: LocalMedia; name: string; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const { video, sharing, camOn } = media;
  useEffect(() => {
    if (ref.current) ref.current.srcObject = video ? new MediaStream([video]) : null;
  }, [video]);
  const visible = !!video && (sharing || camOn);
  return (
    <div className={`overflow-hidden bg-ink-800 ${className}`}>
      <video
        ref={ref}
        autoPlay
        muted
        playsInline
        data-testid="self-video"
        className={`h-full w-full object-cover ${visible ? '' : 'invisible'} ${sharing ? '' : '-scale-x-100'}`}
      />
      {!visible && (
        <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 p-2 text-center text-xs text-ink-300">
          <VideoOffIcon className="h-5 w-5" />
          {name}
        </span>
      )}
    </div>
  );
}

function ControlButton({ label, on = true, danger, disabled, onClick, children }: {
  label: string;
  on?: boolean;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`flex h-11 w-11 items-center justify-center rounded-full text-white transition-colors disabled:opacity-40 sm:h-12 sm:w-12 ${
        danger ? 'w-14 bg-red-500 hover:bg-red-500/80 sm:w-16' : on ? 'bg-ink-700 hover:bg-ink-700/70' : 'bg-red-500'
      }`}>
      {children}
    </button>
  );
}

export function DeviceToggles({ media }: { media: LocalMedia }) {
  return (
    <>
      <ControlButton label={media.micOn ? 'Mute microphone' : 'Unmute microphone'} on={media.micOn} onClick={media.toggleMic}>
        {media.micOn ? <MicIcon className="h-5 w-5" /> : <MicOffIcon className="h-5 w-5" />}
      </ControlButton>
      <ControlButton label={media.camOn ? 'Turn camera off' : 'Turn camera on'} on={media.camOn} onClick={media.toggleCam}>
        {media.camOn ? <VideoIcon className="h-5 w-5" /> : <VideoOffIcon className="h-5 w-5" />}
      </ControlButton>
    </>
  );
}

interface CallStageProps {
  call: Consultation;
  media: LocalMedia;
  myName: string;
  peerName: string;
  messages: Partial<Record<CallStatus, string>>;
  onLeave: () => void;
  /** Shown over the stage while there is no remote picture, e.g. the admit prompt */
  overlay?: React.ReactNode;
}

export function CallStage({ call, media, myName, peerName, messages, onLeave, overlay }: CallStageProps) {
  const stage = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [seen, setSeen] = useState(0);
  const [text, setText] = useState('');
  const [needsTap, setNeedsTap] = useState(false);
  const [, tick] = useState(0);

  const { remote, status, peer, connectedAt } = call;

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    el.srcObject = remote;
    if (remote)
      el.play()
        .then(() => setNeedsTap(false))
        .catch((e: DOMException) => setNeedsTap(e.name === 'NotAllowedError'));
  }, [remote]);

  useEffect(() => {
    if (!connectedAt) return;
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [connectedAt]);

  useEffect(() => {
    if (chatOpen) setSeen(call.messages.length);
  }, [chatOpen, call.messages.length]);

  const unread = call.messages.length - seen;
  const live = status === 'connected';
  const showPicture = live && !!peer && (peer.cam || peer.sharing);

  return (
    <div ref={stage} className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl bg-ink-950 text-white">
      <div className="relative min-h-[22rem] flex-1">
        <video
          ref={video}
          autoPlay
          playsInline
          data-testid="remote-video"
          className={`absolute inset-0 h-full w-full object-contain ${showPicture ? '' : 'opacity-0'}`}
        />

        {!showPicture && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 pb-20 text-center" aria-live="polite">
            <span className="flex h-20 w-20 items-center justify-center rounded-full bg-ink-700 text-2xl font-semibold">
              {peerName.replace(/^Dr\.\s*/i, '').charAt(0).toUpperCase() || '?'}
            </span>
            {overlay ?? <p className="max-w-sm text-sm text-ink-300">{live ? `${peerName}'s camera is off` : messages[status]}</p>}
          </div>
        )}

        <div className="absolute left-3 top-3 flex flex-wrap gap-2 text-xs">
          <span className="flex items-center gap-1.5 rounded-full bg-ink-900/80 px-3 py-1.5" data-testid="call-status" data-status={status}>
            <span className={`h-2 w-2 rounded-full ${live ? 'bg-emerald-400' : 'animate-pulse bg-amber-400'}`} />
            {live && connectedAt ? `Connected · ${clock((Date.now() - connectedAt) / 1000)}` : 'Not connected'}
          </span>
          {live && peer && !peer.mic && (
            <span className="flex items-center gap-1 rounded-full bg-ink-900/80 px-3 py-1.5">
              <MicOffIcon className="h-3.5 w-3.5" />
              {peerName} is muted
            </span>
          )}
        </div>

        <button
          type="button"
          title="Full screen"
          aria-label="Full screen"
          onClick={() => {
            if (document.fullscreenElement) void document.exitFullscreen();
            else void stage.current?.requestFullscreen?.();
          }}
          className="absolute right-3 top-3 rounded-full bg-ink-900/80 p-2">
          <Maximize2Icon className="h-4 w-4" />
        </button>

        <div className="absolute bottom-3 right-3 h-24 w-32 overflow-hidden rounded-xl border border-ink-700 sm:h-32 sm:w-48">
          <SelfView media={media} name={myName} className="relative h-full w-full" />
        </div>

        {needsTap && (
          <button
            onClick={() => video.current?.play().then(() => setNeedsTap(false))}
            className="btn btn-primary absolute bottom-3 left-3">
            Tap to hear {peerName}
          </button>
        )}

        {chatOpen && (
          <div className="absolute inset-y-0 right-0 z-10 flex w-full max-w-xs flex-col bg-ink-900">
            <div className="flex items-center justify-between px-3 py-2 text-sm font-semibold">
              Chat
              <button onClick={() => setChatOpen(false)} aria-label="Close chat" className="p-1">
                <XIcon className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto p-3 text-sm">
              {call.messages.map((m, i) => (
                <p key={i} className={`w-fit max-w-[85%] break-words rounded-xl px-3 py-1.5 ${m.from === 'me' ? 'ml-auto bg-blue-600' : 'bg-ink-700'}`}>
                  {m.text}
                </p>
              ))}
              {!call.messages.length && <p className="text-xs text-ink-400">Messages go directly to {peerName}.</p>}
            </div>
            <form
              className="flex gap-2 p-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!text.trim()) return;
                if (call.sendChat(text.trim())) setText('');
                else toast.error('Chat works once the call is connected');
              }}>
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={1000}
                placeholder="Message"
                aria-label="Chat message"
                className="min-w-0 flex-1 rounded-lg bg-ink-800 px-3 py-2 text-sm outline-none"
              />
              <button aria-label="Send message" className="rounded-lg bg-blue-600 px-3">
                <SendIcon className="h-4 w-4" />
              </button>
            </form>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2 bg-ink-900 p-3 sm:gap-3">
        <DeviceToggles media={media} />
        {'getDisplayMedia' in (navigator.mediaDevices ?? {}) && (
          <ControlButton label={media.sharing ? 'Stop sharing screen' : 'Share screen'} on={!media.sharing} onClick={media.toggleScreen}>
            <MonitorUpIcon className="h-5 w-5" />
          </ControlButton>
        )}
        <div className="relative">
          <ControlButton label="Chat" onClick={() => setChatOpen((o) => !o)}>
            <MessageSquareIcon className="h-5 w-5" />
          </ControlButton>
          {!chatOpen && unread > 0 && <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full bg-red-500" />}
        </div>
        <ControlButton label="End call" danger onClick={onLeave}>
          <PhoneOffIcon className="h-5 w-5" />
        </ControlButton>
      </div>
    </div>
  );
}
