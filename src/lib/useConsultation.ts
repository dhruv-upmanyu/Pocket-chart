/**
 * One side of a video consultation.
 *
 * The doctor always makes the WebRTC offer and the patient always answers, so the two sides
 * can never collide. A data channel next to the media carries captions, chat and mic/camera state.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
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
  | 'elsewhere' // this visit was opened in another tab
  | 'error';

interface SendResult {
  status: number; // 0 when the server could not be reached
  reason: string;
}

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
  | { type: 'open' | 'waiting' | 'admitted' | 'no-room' | 'busy' | 'denied' | 'ended' | 'guest-left' | 'elsewhere' }
  | { type: 'doctor'; present: boolean }
  | { type: 'guest'; name: string; admitted: boolean; tab: string }
  | { type: 'guest-away'; admitted: boolean }
  | { type: 'signal'; data: Signal };

export function randomId() {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Text from the other side is one line, so it cannot pose as another speaker in the transcript. */
const oneLine = (value: unknown) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 1000) : '';

/** STUN/TURN from the server: relay credentials must not be built into the public bundle. */
async function loadIceServers(room: string): Promise<RTCIceServer[]> {
  try {
    const res = await fetch(`/api/ice?room=${room}`);
    return res.ok ? ((await res.json()) as { iceServers: RTCIceServer[] }).iceServers : [];
  } catch {
    return []; // still works on the same network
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
  const post = useRef<(type: string, data?: unknown) => Promise<SendResult>>(async () => ({ status: 0, reason: '' }));
  const reconnect = useRef<() => void>(() => undefined);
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
    let refusals = 0;
    let ice: Promise<RTCIceServer[]> | undefined;
    let iceLoadedAt = 0;
    let iceServers: RTCIceServer[] = [];
    // Relay credentials expire, so they are refreshed during long visits
    async function prepareIce() {
      if (!ice || Date.now() - iceLoadedAt > 30 * 60_000) {
        iceLoadedAt = Date.now();
        ice = loadIceServers(room);
      }
      iceServers = await ice;
    }

    const send = (type: string, data?: unknown): Promise<SendResult> => {
      const result = outgoing
        .then(() =>
          fetch('/api/consult/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ room, key: secret, type, data }),
            keepalive: true
          })
        )
        .then(async (res) => ({ status: res.status, reason: String((await res.json().catch(() => ({}))).reason ?? '') }))
        .catch(() => ({ status: 0, reason: '' }));
      outgoing = result.then(() => undefined);
      return result;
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
      const conn = new RTCPeerConnection({ iceServers });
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
      await prepareIce();
      if (closed) return;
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
        await prepareIce();
        if (closed) return;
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
            // The server restarted and forgot. This is the same tab we are still talking to: its id
            // is random and known only to it, so nobody else can be let in this way.
            if (e.tab === peerTab && pc?.connectionState === 'connected') {
              void send('admit');
              break;
            }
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
          if (pc?.connectionState === 'connected') break; // keep talking while the doctor's side re-admits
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
          if (pc?.connectionState !== 'connected') setStatus('no-room');
          retry = setTimeout(listen, 3000);
          break;
        case 'busy':
        case 'denied':
        case 'ended':
        case 'elsewhere':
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
      es.onmessage = (e) => {
        refusals = 0;
        handle(JSON.parse(e.data) as ServerEvent);
      };
      es.onerror = () => {
        if (closed || source !== es) return;
        // CLOSED means the server refused; otherwise the browser retries by itself
        if (es.readyState !== EventSource.CLOSED || retry) return;
        // Also how a restarting server looks, so try for about two minutes before giving up
        if (++refusals <= 12) {
          if (!pc) setStatus('connecting');
          retry = setTimeout(listen, Math.min(15_000, 1000 * 2 ** refusals));
        } else {
          setStatus('error');
          closed = true;
        }
      };
    }

    shutdown.current = () => finish('ended');
    // Opens the event stream again, so the screen shows what the server knows now
    reconnect.current = () => {
      if (closed || pc) return;
      clearTimeout(retry);
      source?.close();
      refusals = 0;
      setStatus('connecting');
      listen();
    };
    const onPageHide = () => source?.close();
    window.addEventListener('pagehide', onPageHide);
    setStatus('connecting');
    listen();

    return () => {
      window.removeEventListener('pagehide', onPageHide);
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
    admit: async () => {
      const { status, reason } = await post.current('admit');
      if (status === 200) return true;
      if (reason === 'guest-away')
        toast.error('The patient is no longer connected', {
          id: 'admit',
          description: 'Ask them to open the invite link again. They appear here when they knock.'
        });
      else
        toast.error('Lost touch with the call server', {
          id: 'admit',
          description: 'Reconnecting now. If the patient does not appear again, ask them to reopen the invite link.'
        });
      reconnect.current();
      return false;
    },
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
