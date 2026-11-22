/** Camera, microphone and screen sharing for a consultation. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

type Kind = 'audio' | 'video';

const CONSTRAINTS: Record<Kind, MediaTrackConstraints> = {
  audio: { echoCancellation: true, noiseSuppression: true },
  video: { width: { ideal: 1280 }, height: { ideal: 720 } }
};
const DEVICE: Record<Kind, string> = { audio: 'microphone', video: 'camera' };
// A device that drops out (unplugged, sleep, taken by another app) is reopened after these delays
const RETRY_DELAYS = [300, 1000, 2500, 5000];
const STABLE_AFTER = 20_000;

export function useLocalMedia() {
  const [audio, setAudio] = useState<MediaStreamTrack | null>(null);
  const [camera, setCamera] = useState<MediaStreamTrack | null>(null);
  const [screen, setScreen] = useState<MediaStreamTrack | null>(null);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState('');
  const tracks = useRef(new Set<MediaStreamTrack>());
  const stopped = useRef(false);
  const reopen = useRef<(kind: Kind) => void>(() => undefined);

  const release = useCallback(() => {
    stopped.current = true;
    tracks.current.forEach((t) => t.stop());
    tracks.current.clear();
    setAudio(null);
    setCamera(null);
    setScreen(null);
  }, []);

  useEffect(() => {
    stopped.current = false;
    const held = tracks.current;
    const timers: Partial<Record<Kind, ReturnType<typeof setTimeout>>> = {};
    const attempts: Record<Kind, number> = { audio: 0, video: 0 };
    let unmounted = false;
    const gone = () => unmounted || stopped.current;

    function adopt(track: MediaStreamTrack) {
      const kind = track.kind as Kind;
      const openedAt = Date.now();
      const lost = () => {
        if (!held.delete(track) || gone()) return;
        if (kind === 'audio') setAudio(null);
        else setCamera(null);
        if (Date.now() - openedAt > STABLE_AFTER) attempts[kind] = 0;
        recover(kind);
      };
      held.add(track);
      if (kind === 'audio') setAudio(track);
      else setCamera(track);
      track.addEventListener('ended', lost);
      // It can end before the listener is attached
      if (track.readyState === 'ended') lost();
    }

    function recover(kind: Kind) {
      clearTimeout(timers[kind]);
      const delay = RETRY_DELAYS[attempts[kind]++];
      if (delay === undefined) {
        const message = `The ${DEVICE[kind]} stopped. Close other apps using it, then tap its button to retry.`;
        setProblem(message);
        toast.error(message, { id: `lost-${kind}` });
        return;
      }
      timers[kind] = setTimeout(async () => {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ [kind]: CONSTRAINTS[kind] });
          if (gone()) return stream.getTracks().forEach((t) => t.stop());
          setProblem('');
          stream.getTracks().forEach(adopt);
        } catch {
          if (!gone()) recover(kind);
        }
      }, delay);
    }

    reopen.current = (kind) => {
      attempts[kind] = 0;
      recover(kind);
    };

    async function open() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setProblem('Camera and microphone need HTTPS or localhost. Start the app with "npm run share" for other devices.');
        setReady(true);
        return;
      }
      const options: MediaStreamConstraints[] = [
        { audio: CONSTRAINTS.audio, video: CONSTRAINTS.video },
        { audio: true },
        { video: true }
      ];
      for (const [i, constraints] of options.entries()) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia(constraints);
          if (gone()) return stream.getTracks().forEach((t) => t.stop());
          if (i === 1) setProblem('No camera available, so you will join with audio only.');
          if (i === 2) setProblem('No microphone available. Others will not hear you.');
          stream.getTracks().forEach(adopt);
          setReady(true);
          return;
        } catch {
          /* try the next combination */
        }
        if (gone()) return;
      }
      setProblem('Camera and microphone are blocked or missing. You can still watch, listen and use chat.');
      setReady(true);
    }
    void open();

    return () => {
      unmounted = true;
      Object.values(timers).forEach(clearTimeout);
      held.forEach((t) => t.stop());
      held.clear();
    };
  }, []);

  useEffect(() => {
    if (audio) audio.enabled = micOn;
  }, [audio, micOn]);
  useEffect(() => {
    if (camera) camera.enabled = camOn;
  }, [camera, camOn]);

  const toggle = (kind: Kind) => {
    const track = kind === 'audio' ? audio : camera;
    const setOn = kind === 'audio' ? setMicOn : setCamOn;
    if (track) {
      setOn((v) => !v);
    } else if (navigator.mediaDevices) {
      // No device right now, so the button means "try again"
      setOn(true);
      reopen.current(kind);
    }
  };

  const toggleScreen = async () => {
    if (screen) {
      screen.stop();
      tracks.current.delete(screen);
      setScreen(null);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const track = stream.getVideoTracks()[0];
      if (stopped.current) return track.stop();
      tracks.current.add(track);
      // Fired by the browser's own "Stop sharing" button
      track.onended = () => {
        tracks.current.delete(track);
        setScreen(null);
      };
      setScreen(track);
    } catch (e) {
      if ((e as DOMException)?.name !== 'NotAllowedError') toast.error('Screen sharing is not available here');
    }
  };

  return {
    ready,
    problem,
    audio,
    video: screen ?? camera,
    sharing: !!screen,
    hasMic: !!audio,
    hasCamera: !!camera,
    micOn: !!audio && micOn,
    camOn: !!camera && camOn,
    toggleMic: () => toggle('audio'),
    toggleCam: () => toggle('video'),
    toggleScreen,
    release
  };
}

export type LocalMedia = ReturnType<typeof useLocalMedia>;
