import { useCallback, useEffect, useRef, useState } from 'react';
import type { Analysis } from '../core/schema';
import { buildSpeechChunks, SPEECH_LOCALES, type SpeechLanguage } from '../lib/speech';

export type SpeechStatus =
  | 'idle'
  | 'preparing'
  | 'speaking'
  | 'paused'
  | 'stopping'
  | 'completed'
  | 'unsupported'
  | 'error';

export type SpeechControls = {
  supported: boolean;
  status: SpeechStatus;
  voices: SpeechSynthesisVoice[];
  selectedVoice: SpeechSynthesisVoice | null;
  error: string | null;
  setSelectedVoice: (voice: SpeechSynthesisVoice | null) => void;
  listen: () => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  replay: () => void;
};

function hasSynthesis(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

function localeFor(language: SpeechLanguage): string {
  return SPEECH_LOCALES[language];
}

function compatibleVoices(
  voices: SpeechSynthesisVoice[],
  language: SpeechLanguage,
): SpeechSynthesisVoice[] {
  const target = language; // en | te | hi
  const locale = SPEECH_LOCALES[language].toLowerCase();
  const matches = voices.filter((voice) => {
    const lang = voice.lang.toLowerCase();
    return lang === locale || lang.startsWith(`${target}-`) || lang.startsWith(`${target}_`) || lang === target;
  });
  // Rank: exact locale first, then local service, then name.
  return matches.sort((a, b) => {
    const aExact = a.lang.toLowerCase() === locale ? 2 : 0;
    const bExact = b.lang.toLowerCase() === locale ? 2 : 0;
    const aLocal = a.localService ? 1 : 0;
    const bLocal = b.localService ? 1 : 0;
    if (aExact !== bExact) return bExact - aExact;
    if (aLocal !== bLocal) return bLocal - aLocal;
    return a.name.localeCompare(b.name);
  });
}

export function useSpeechSynthesis(
  analysis: Analysis | null,
  language: SpeechLanguage,
): SpeechControls {
  const supported = hasSynthesis();
  const [status, setStatus] = useState<SpeechStatus>(supported ? 'idle' : 'unsupported');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoice, setSelectedVoiceState] = useState<SpeechSynthesisVoice | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sessionRef = useRef(0);
  const chunksRef = useRef<string[]>([]);
  const indexRef = useRef(0);
  const analysisRef = useRef<Analysis | null>(analysis);
  const languageRef = useRef<SpeechLanguage>(language);
  const selectedVoiceRef = useRef<SpeechSynthesisVoice | null>(null);

  useEffect(() => {
    analysisRef.current = analysis;
  }, [analysis]);

  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  useEffect(() => {
    selectedVoiceRef.current = selectedVoice;
  }, [selectedVoice]);

  // Load voices asynchronously and refresh on voice list changes.
  useEffect(() => {
    if (!supported) return;
    const synth = window.speechSynthesis;
    const load = () => {
      const list = synth.getVoices();
      setVoices(list);
    };
    load();
    synth.addEventListener('voiceschanged', load);
    return () => {
      synth.removeEventListener('voiceschanged', load);
    };
  }, [supported]);

  // Re-select a compatible voice when language or voice list changes.
  useEffect(() => {
    if (!supported) return;
    const compatible = compatibleVoices(voices, language);
    setSelectedVoiceState((current) => {
      if (current && compatible.some((voice) => voice === current)) return current;
      return compatible.length > 0 ? compatible[0]! : null;
    });
  }, [supported, voices, language]);

  // Reset playback whenever the analysis changes.
  useEffect(() => {
    if (!supported) return;
    const synth = window.speechSynthesis;
    sessionRef.current += 1;
    synth.cancel();
    chunksRef.current = analysis ? buildSpeechChunks(analysis) : [];
    indexRef.current = 0;
    setError(null);
    setStatus(analysis ? 'idle' : 'idle');
  }, [supported, analysis]);

  // Reset on language change while speaking.
  useEffect(() => {
    if (!supported) return;
    const synth = window.speechSynthesis;
    if (status === 'speaking' || status === 'paused' || status === 'preparing') {
      sessionRef.current += 1;
      synth.cancel();
      indexRef.current = 0;
      setStatus('idle');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language]);

  const setSelectedVoice = useCallback((voice: SpeechSynthesisVoice | null) => {
    setSelectedVoiceState(voice);
  }, []);

  const speakChunk = useCallback(
    (session: number, index: number) => {
      if (!supported) return;
      const synth = window.speechSynthesis;
      if (session !== sessionRef.current) return;
      const chunks = chunksRef.current;
      if (index >= chunks.length) {
        if (session !== sessionRef.current) return;
        setStatus('completed');
        return;
      }
      const text = chunks[index];
      if (!text || text.trim().length === 0) {
        speakChunk(session, index + 1);
        return;
      }
      indexRef.current = index;
      setStatus('speaking');
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = localeFor(languageRef.current);
      const voice = selectedVoiceRef.current;
      if (voice) utterance.voice = voice;
      utterance.rate = 0.95;
      utterance.pitch = 1;
      utterance.volume = 1;

      utterance.onend = () => {
        if (session !== sessionRef.current) return;
        speakChunk(session, index + 1);
      };
      utterance.onerror = (event) => {
        if (session !== sessionRef.current) return;
        // 'interrupted' and 'canceled' are expected during stop/replay.
        if (event.error === 'interrupted' || event.error === 'canceled') return;
        setError('Speech playback failed. You can try again.');
        setStatus('error');
      };

      try {
        synth.speak(utterance);
      } catch {
        setError('Speech playback could not start. You can try again.');
        setStatus('error');
      }
    },
    [supported],
  );

  const listen = useCallback(() => {
    if (!supported) {
      setStatus('unsupported');
      return;
    }
    const currentAnalysis = analysisRef.current;
    if (!currentAnalysis) return;
    const chunks = buildSpeechChunks(currentAnalysis);
    if (chunks.length === 0) {
      setError('There is nothing to read in this plan.');
      setStatus('error');
      return;
    }
    const voice = selectedVoiceRef.current;
    if (!voice && compatibleVoices(window.speechSynthesis.getVoices(), languageRef.current).length === 0) {
      // Allow playback without an explicit voice object; the browser picks by lang.
    }
    const synth = window.speechSynthesis;
    synth.cancel();
    sessionRef.current += 1;
    const session = sessionRef.current;
    chunksRef.current = chunks;
    indexRef.current = 0;
    setError(null);
    setStatus('preparing');
    // Defer one tick so cancel() settles before speak().
    window.setTimeout(() => {
      if (session !== sessionRef.current) return;
      speakChunk(session, 0);
    }, 0);
  }, [supported, speakChunk]);

  const pause = useCallback(() => {
    if (!supported) return;
    if (status !== 'speaking') return;
    try {
      window.speechSynthesis.pause();
    } catch {
      // ignore
    }
    setStatus('paused');
  }, [supported, status]);

  const resume = useCallback(() => {
    if (!supported) return;
    if (status !== 'paused') return;
    try {
      window.speechSynthesis.resume();
    } catch {
      // ignore
    }
    setStatus('speaking');
  }, [supported, status]);

  const stop = useCallback(() => {
    if (!supported) return;
    sessionRef.current += 1;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
    indexRef.current = 0;
    setError(null);
    setStatus('idle');
  }, [supported]);

  const replay = useCallback(() => {
    stop();
    // Small delay to let cancel settle.
    window.setTimeout(() => {
      listen();
    }, 50);
  }, [stop, listen]);

  // Cleanup on unmount.
  useEffect(() => {
    if (!supported) return;
    return () => {
      sessionRef.current += 1;
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    };
  }, [supported]);

  return {
    supported,
    status,
    voices: compatibleVoices(voices, language),
    selectedVoice,
    error,
    setSelectedVoice,
    listen,
    pause,
    resume,
    stop,
    replay,
  };
}
