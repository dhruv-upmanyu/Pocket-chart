/** Browser speech recognition (Chrome / Edge / Safari) with automatic restart after pauses. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

interface SpeechResultLike {
  isFinal: boolean;
  0: { transcript: string };
}
interface SpeechEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechResultLike>;
}
interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SpeechEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

function recognitionCtor(): (new () => RecognitionLike) | null {
  const w = window as unknown as {
    SpeechRecognition?: new () => RecognitionLike;
    webkitSpeechRecognition?: new () => RecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const LANGUAGES = [
  { code: 'en-IN', label: 'English / Hinglish' },
  { code: 'hi-IN', label: 'हिंदी (Hindi)' },
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-GB', label: 'English (UK)' }
];

const LANG_KEY = 'medscribe_speech_lang';

export function useSpeechLanguage() {
  const [lang, setLang] = useState(() => {
    const saved = localStorage.getItem(LANG_KEY);
    return LANGUAGES.find((l) => l.code === saved)?.code ?? 'en-IN';
  });
  const change = (code: string) => {
    setLang(code);
    localStorage.setItem(LANG_KEY, code);
  };
  return [lang, change] as const;
}

/** Adds a recognised phrase to a transcript. */
export function appendSpeech(transcript: string, phrase: string) {
  const p = phrase.trim();
  if (!p) return transcript;
  const separator = transcript && !/\s$/.test(transcript) ? ' ' : '';
  return `${transcript}${separator}${p}${/[.!?।]$/.test(p) ? '' : '.'} `;
}

const ERRORS: Record<string, [string, string]> = {
  'not-allowed': ['Microphone access blocked', 'Allow the microphone from the address bar, then try again.'],
  'service-not-allowed': ['Speech service blocked', 'Use Chrome or Edge and allow the microphone.'],
  network: ['Speech service unreachable', 'Voice typing needs an internet connection. You can type instead.'],
  'audio-capture': ['No microphone found', 'Plug in or enable a microphone.'],
  'language-not-supported': ['Language not supported here', 'Pick another language and try again.']
};

export function useSpeech(lang: string, onPhrase: (phrase: string) => void) {
  const [supported] = useState(() => recognitionCtor() !== null);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const current = useRef<RecognitionLike | null>(null);
  const wanted = useRef(false);
  const callback = useRef(onPhrase);
  callback.current = onPhrase;

  const stop = useCallback(() => {
    wanted.current = false;
    current.current?.stop(); // still delivers the last phrase
    setListening(false);
    setInterim('');
  }, []);

  const start = useCallback(() => {
    const Ctor = recognitionCtor();
    if (!Ctor) {
      toast.error('Voice input is not supported in this browser', {
        description: 'Use Chrome or Edge, or type instead.'
      });
      return;
    }
    current.current?.abort();

    const rec = new Ctor();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    let startedAt = Date.now();
    let quickEnds = 0;

    rec.onresult = (e) => {
      if (current.current !== rec) return;
      quickEnds = 0;
      let live = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) callback.current(r[0].transcript);
        else live += r[0].transcript;
      }
      setInterim(wanted.current ? live : '');
    };
    rec.onerror = ({ error }) => {
      if (current.current !== rec || error === 'no-speech' || error === 'aborted') return;
      wanted.current = false;
      setListening(false);
      const [title, description] = ERRORS[error] ?? ['Voice input error', error];
      toast.error(title, { id: 'speech-error', description });
    };
    // Chrome ends the session after a pause, so restart while still wanted
    rec.onend = () => {
      if (current.current !== rec) return;
      quickEnds = Date.now() - startedAt < 700 ? quickEnds + 1 : 0;
      if (wanted.current && quickEnds < 6) {
        try {
          rec.start();
          startedAt = Date.now();
          return;
        } catch {
          /* treated as stopped */
        }
      }
      if (wanted.current)
        toast.error('Voice input keeps stopping', {
          id: 'speech-error',
          description: 'Another tab or app may be using speech recognition.'
        });
      wanted.current = false;
      setListening(false);
      setInterim('');
    };

    try {
      rec.start();
    } catch {
      toast.error('Could not start the microphone. Try again.');
      return;
    }
    current.current = rec;
    wanted.current = true;
    setListening(true);
  }, [lang]);

  useEffect(
    () => () => {
      wanted.current = false;
      const rec = current.current;
      current.current = null;
      rec?.abort();
    },
    []
  );

  return { supported, listening, interim, start, stop };
}
