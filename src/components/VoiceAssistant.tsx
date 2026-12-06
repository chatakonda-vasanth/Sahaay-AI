import { useState } from 'react';
import type { Analysis } from '../core/schema';
import {
  SPEECH_LANGUAGES,
  SPEECH_LANGUAGE_LABELS,
  SPEECH_LOCALES,
  isSpeechLanguage,
  speechLanguageFromTag,
  type SpeechLanguage,
} from '../lib/speech';
import { useSpeechSynthesis, type SpeechStatus } from '../hooks/useSpeechSynthesis';

type Props = {
  analysis: Analysis;
};

const STATUS_COPY: Record<SpeechStatus, string> = {
  idle: 'Ready to listen.',
  preparing: 'Preparing speech.',
  speaking: 'Reading the action plan.',
  paused: 'Paused.',
  stopping: 'Stopping.',
  completed: 'Playback completed.',
  unsupported: 'Speech is not available in this browser.',
  error: 'Playback failed.',
};

export function VoiceAssistant({ analysis }: Props) {
  const [language, setLanguage] = useState<SpeechLanguage>(() =>
    typeof navigator !== 'undefined' ? speechLanguageFromTag(navigator.language) : 'en',
  );

  const {
    supported,
    status,
    voices,
    selectedVoice,
    error,
    setSelectedVoice,
    listen,
    pause,
    resume,
    stop,
    replay,
  } = useSpeechSynthesis(analysis, language);

  const statusText = error ?? STATUS_COPY[status];
  const busy = status === 'speaking' || status === 'preparing' || status === 'paused';

  const noVoice = supported && voices.length === 0;

  return (
    <section className="panel voice-assistant" aria-labelledby="voice-heading">
      <div className="section__head section__head--tight">
        <h3 id="voice-heading">Listen to this plan</h3>
        <p>
          Uses your device's speech engine. The plan text is never sent anywhere. Playback never
          starts automatically.
        </p>
      </div>

      <div className="voice-controls">
        <div className="voice-controls__row">
          <label className="voice-field">
            <span>Speech language</span>
            <select
              value={language}
              onChange={(event) => {
                const next = event.target.value;
                if (isSpeechLanguage(next)) setLanguage(next);
              }}
              aria-label="Speech language"
            >
              {SPEECH_LANGUAGES.map((code) => (
                <option key={code} value={code}>
                  {SPEECH_LANGUAGE_LABELS[code]}
                </option>
              ))}
            </select>
          </label>

          <label className="voice-field">
            <span>Voice</span>
            <select
              value={selectedVoice?.voiceURI ?? ''}
              onChange={(event) => {
                const next = voices.find((voice) => voice.voiceURI === event.target.value) ?? null;
                setSelectedVoice(next);
              }}
              aria-label="Voice"
              disabled={voices.length === 0}
            >
              {voices.length === 0 ? (
                <option value="">No compatible voice</option>
              ) : (
                voices.map((voice) => (
                  <option key={voice.voiceURI} value={voice.voiceURI}>
                    {voice.name} ({voice.lang})
                  </option>
                ))
              )}
            </select>
          </label>
        </div>

        <div className="form-actions">
          <button
            type="button"
            className="button button--primary"
            onClick={listen}
            disabled={!supported || noVoice || status === 'speaking' || status === 'preparing' || status === 'paused'}
            aria-pressed={status === 'speaking'}
          >
            Listen
          </button>
          <button
            type="button"
            className="button button--secondary"
            onClick={pause}
            disabled={status !== 'speaking'}
          >
            Pause
          </button>
          <button
            type="button"
            className="button button--secondary"
            onClick={resume}
            disabled={status !== 'paused'}
          >
            Resume
          </button>
          <button
            type="button"
            className="button button--ghost"
            onClick={stop}
            disabled={status !== 'speaking' && status !== 'paused' && status !== 'preparing'}
          >
            Stop
          </button>
          <button
            type="button"
            className="button button--ghost"
            onClick={replay}
            disabled={!supported || noVoice || busy}
          >
            Replay
          </button>
        </div>

        <p className="hint" aria-live="polite" aria-atomic="true">
          {statusText}
          {!supported ? ' Use the visual plan instead.' : ''}
          {noVoice ? ' No compatible voice was found for this language on this device.' : ''}
        </p>

        {supported && selectedVoice ? (
          <p className="hint hint--inline">
            Selected voice language tag: {SPEECH_LOCALES[language]} (voice reports {selectedVoice.lang}).
          </p>
        ) : null}
      </div>
    </section>
  );
}