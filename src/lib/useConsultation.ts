/**
 * One side of a video consultation.
 *
 * The doctor always makes the WebRTC offer and the patient always answers, so the two sides
 * can never collide. A data channel next to the media carries captions, chat and mic/camera state.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { LocalMedia } from './useLocalMedia';

export type CallStatus =
  | 'connecting' // reaching the signalling server
  | 'waiting-guest' // doctor: nobody has opened the link
  | 'knocking' // doctor: patient asks to come in
  | 'waiting-admit' // patient: in the waiting room
  | 'no-room' // patient: doctor has not opened the room
  | 'linking' // admitted, media connecting
  | 'connected'
  | 'reconnecting'
  | 'busy'
  | 'denied'
  | 'ended'
  | 'error';

export interface PeerState {
  mic: boolean;
  cam: boolean;
  sharing: boolean;
  /** Doctor: live notes are running. Patient: agreed to share captions. */
  notes: boolean;
}

export interface ChatMessage {
  from: 'me' | 'them';
  text: string;
  at: number;
}

interface Options {
  role: 'doctor' | 'guest';
  room: string;
  /** This participant's secret */
  secret: string;
  name: string;
  active: boolean;
  media: LocalMedia;
  notes: boolean;
  onCaption?: (text: string) => void;
}

type Signal =
  | { kind: 'description'; session: string; description: RTCSessionDescriptionInit }
  | { kind: 'ice'; session: string; candidate: RTCIceCandidateInit };

type ServerEvent =
  | { type: 'open' | 'waiting' | 'admitted' | 'no-room' | 'busy' | 'denied' | 'ended' | 'guest-left' }
  | { type: 'doctor'; present: boolean }
  | { type: 'guest'; name: string; admitted: boolean; tab: string }
  | { type: 'guest-away'; admitted: boolean }
  | { type: 'signal'; data: Signal };

export function randomId() {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The public room id for a doctor's secret. The server checks the same hash. */
export async function roomIdFor(secret: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

/** Text from the other side is one line, so it cannot pose as another speaker in the transcript. */
const oneLine = (value: unknown) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 1000) : '';

function iceServers(): RTCIceServer[] {
  // None needed on one computer or one Wi-Fi. Set VITE_ICE_SERVERS (STUN/TURN JSON) for calls over the internet.
  try {
    const env = (import.meta as unknown as { env: Record<string, string | undefined> }).env;
    return env.VITE_ICE_SERVERS ? JSON.parse(env.VITE_ICE_SERVERS) : [];
  } catch {
    return [];
  }
}

export function useConsultation({ role, room, secret, name, active, media, notes, onCaption }: Options) {
  const [status, setStatus] = useState<CallStatus>('connecting');
  const [guestName, setGuestName] = useState('');
  const [doctorPresent, setDoctorPresent] = useState(true);
  const [remote, setRemote] = useState<MediaStream | null>(null);
  const [peer, setPeer] = useState<PeerState | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [connectedAt, setConnectedAt] = useState<number | null>(null);

  const local = useRef({ audio: media.audio, video: media.video });
  local.current = { audio: media.audio, video: media.video };
  const senders = useRef<{ audio?: RTCRtpSender; video?: RTCRtpSender }>({});
  const channel = useRef<RTCDataChannel | null>(null);
  const post = useRef<(type: string, data?: unknown) => Promise<void>>(async () => undefined);
  const shutdown = useRef<() => void>(() => undefined);
  const caption = useRef(onCaption);
  caption.current = onCaption;
  const myState = useRef<PeerState>({ mic: false, cam: false, sharing: false, notes });
  myState.current = { mic: media.micOn, cam: media.camOn, sharing: media.sharing, notes };

  const sendData = useCallback((payload: object) => {
    if (channel.current?.readyState !== 'open') return false;
    channel.current.send(JSON.stringify(payload));
    return true;
  }, []);

  useEffect(() => {
    if (!active) return;

    const tab = randomId();
    let source: EventSource | null = null;
    let pc: RTCPeerConnection | null = null;
    let session = '';
    let peerTab = '';
    let closed = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    let pendingIce: RTCIceCandidateInit[] = [];
    // Both queues keep signalling messages in order
    let outgoing = Promise.resolve();
    let incoming = Promise.resolve();

    const send = (type: string, data?: unknown) => {
      outgoing = outgoing
        .then(() =>
          fetch('/api/consult/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ room, key: secret, type, data }),
            keepalive: true
          })
        )
        .then(() => undefined)
        .catch(() => undefined);
      return outgoing;
    };
    post.current = send;

    function closePeer() {
      clearTimeout(watchdog);
      channel.current?.close();
      channel.current = null;
      senders.current = {};
      pendingIce = [];
      const old = pc;
      pc = null;
      old?.close();
      setRemote(null);
      setPeer(null);
    }

    function createPeer(id: string) {
      closePeer();
      session = id;
      const conn = new RTCPeerConnection({ iceServers: iceServers() });
      pc = conn;

      const dc = conn.createDataChannel('medscribe', { negotiated: true, id: 0 });
      channel.current = dc;
      dc.onopen = () => dc.send(JSON.stringify({ t: 'state', ...myState.current }));
      dc.onmessage = ({ data }) => {
        try {
          const m = JSON.parse(String(data));
          if (m.t === 'state') setPeer({ mic: !!m.mic, cam: !!m.cam, sharing: !!m.sharing, notes: !!m.notes });
          const text = oneLine(m.text);
          if (!text || !withinLimit()) return;
          if (m.t === 'caption') caption.current?.(text);
          if (m.t === 'chat') setMessages((list) => [...list, { from: 'them' as const, text, at: Date.now() }].slice(-200));
        } catch {
          /* ignore malformed messages */
        }
      };

      const stream = new MediaStream();
      let windowStart = 0;
      let received = 0;
      const withinLimit = () => {
        if (Date.now() - windowStart > 5000) {
          windowStart = Date.now();
          received = 0;
        }
        return ++received <= 25;
      };
      conn.ontrack = ({ track }) => {
        stream.addTrack(track);
        setRemote(new MediaStream(stream.getTracks()));
      };
      conn.onicecandidate = ({ candidate }) => {
        if (candidate) void send('signal', { kind: 'ice', session: id, candidate: candidate.toJSON() });
      };
      conn.onconnectionstatechange = () => {
        if (pc !== conn) return;
        const state = conn.connectionState;
        if (state === 'connected') {
          clearTimeout(watchdog);
          setStatus('connected');
          setConnectedAt((t) => t ?? Date.now());
        } else if (state === 'disconnected' || state === 'failed') {
          setStatus('reconnecting');
          if (role === 'doctor') retryOffer(state === 'failed' ? 1000 : 5000);
        }
      };
      return conn;
    }

    function retryOffer(delay: number) {
      clearTimeout(watchdog);
      watchdog = setTimeout(() => {
        if (!closed && peerTab && pc?.connectionState !== 'connected') void makeOffer();
      }, delay);
    }

    async function makeOffer() {
      setStatus('linking');
      const id = randomId();
      const conn = createPeer(id);
      try {
        const a = conn.addTransceiver('audio', { direction: 'sendrecv' });
        const v = conn.addTransceiver('video', { direction: 'sendrecv' });
        senders.current = { audio: a.sender, video: v.sender };
        await Promise.all([a.sender.replaceTrack(local.current.audio), v.sender.replaceTrack(local.current.video)]);
        await conn.setLocalDescription(await conn.createOffer());
        if (pc !== conn) return;
        void send('signal', { kind: 'description', session: id, description: conn.localDescription?.toJSON() });
        retryOffer(15000);
      } catch {
        if (pc === conn) retryOffer(2000);
      }
    }

    async function handleSignal(signal: Signal) {
      if (signal.kind === 'ice') {
        if (signal.session !== session || !pc) return;
        if (pc.remoteDescription) await pc.addIceCandidate(signal.candidate);
        else pendingIce.push(signal.candidate);
        return;
      }
      if (signal.description.type === 'offer' && role === 'guest') {
        setStatus('linking');
        const conn = createPeer(signal.session);
        await conn.setRemoteDescription(signal.description);
        for (const t of conn.getTransceivers()) {
          const kind = t.receiver.track.kind as 'audio' | 'video';
          t.direction = 'sendrecv';
          senders.current[kind] = t.sender;
          await t.sender.replaceTrack(local.current[kind]);
        }
        await conn.setLocalDescription(await conn.createAnswer());
        void send('signal', {
          kind: 'description',
          session: signal.session,
          description: conn.localDescription?.toJSON()
        });
      } else if (signal.description.type === 'answer' && role === 'doctor' && signal.session === session && pc) {
        await pc.setRemoteDescription(signal.description);
      } else return;
      for (const candidate of pendingIce.splice(0)) await pc?.addIceCandidate(candidate);
    }

    function finish(next: CallStatus) {
      closed = true;
      clearTimeout(retry);
      source?.close();
      closePeer();
      setStatus(next);
    }

    function handle(e: ServerEvent) {
      switch (e.type) {
        case 'open':
          if (!pc) setStatus('waiting-guest');
          break;
        case 'guest': {
          setGuestName(e.name);
          if (!e.admitted) {
            closePeer();
            peerTab = '';
            setStatus('knocking');
            break;
          }
          const alreadyLinked =
            e.tab === peerTab && pc && (pc.connectionState === 'connected' || pc.connectionState === 'connecting');
          peerTab = e.tab;
          if (!alreadyLinked) void makeOffer();
          break;
        }
        case 'guest-away':
          if (e.admitted) {
            if (pc?.connectionState !== 'connected') setStatus('reconnecting');
            break;
          }
          setStatus('waiting-guest');
          break;
        case 'guest-left':
          closePeer();
          peerTab = '';
          setGuestName('');
          setStatus('waiting-guest');
          break;
        case 'waiting':
          closePeer();
          setStatus('waiting-admit');
          break;
        case 'admitted':
          if (pc?.connectionState !== 'connected') setStatus('linking');
          break;
        case 'doctor':
          setDoctorPresent(e.present);
          break;
        case 'no-room':
          source?.close();
          setStatus('no-room');
          retry = setTimeout(listen, 3000);
          break;
        case 'busy':
        case 'denied':
        case 'ended':
          finish(e.type);
          break;
        case 'signal':
          incoming = incoming.then(() => handleSignal(e.data)).catch(() => undefined);
      }
    }

    function listen() {
      if (closed) return;
      retry = undefined;
      const query = new URLSearchParams({ room, role, key: secret, tab, name });
      const es = new EventSource(`/api/consult/events?${query}`);
      source = es;
      es.onmessage = (e) => handle(JSON.parse(e.data) as ServerEvent);
      es.onerror = () => {
        if (closed || source !== es) return;
        // CLOSED means the server refused; otherwise the browser retries by itself
        if (es.readyState === EventSource.CLOSED && !retry) {
          setStatus('error');
          closed = true;
        }
      };
    }

    shutdown.current = () => finish('ended');
    setStatus('connecting');
    listen();

    return () => {
      closed = true;
      clearTimeout(retry);
      source?.close();
      closePeer();
    };
  }, [active, room, secret, role, name]);

  useEffect(() => {
    void senders.current.audio?.replaceTrack(media.audio).catch(() => undefined);
  }, [media.audio]);
  useEffect(() => {
    void senders.current.video?.replaceTrack(media.video).catch(() => undefined);
  }, [media.video]);
  useEffect(() => {
    sendData({ t: 'state', mic: media.micOn, cam: media.camOn, sharing: media.sharing, notes });
  }, [sendData, media.micOn, media.camOn, media.sharing, notes]);

  return {
    status,
    guestName,
    doctorPresent,
    remote,
    peer,
    messages,
    connectedAt,
    admit: () => post.current('admit'),
    deny: () => post.current('deny'),
    leave: () => {
      const sent = post.current(role === 'doctor' ? 'end' : 'leave');
      shutdown.current();
      return sent;
    },
    sendCaption: (text: string) => sendData({ t: 'caption', text }),
    sendChat: (text: string) => {
      if (!sendData({ t: 'chat', text })) return false;
      setMessages((list) => [...list, { from: 'me' as const, text, at: Date.now() }].slice(-200));
      return true;
    }
  };
}

export type Consultation = ReturnType<typeof useConsultation>;
