import { useCallback, useEffect, useRef, useState } from 'react';
import type { HealthResponse } from './core/schema';
import type { DemoScenario } from './core/demo-scenarios';
import { MIN_TEXT_CHARS } from './core/limits';
import { fetchHealth } from './lib/api';
import { statusMessageFor } from './lib/status';
import { useAnalysis } from './hooks/useAnalysis';
import { Header } from './components/Header';
import { Hero } from './components/Hero';
import { ScenarioGallery } from './components/ScenarioGallery';
import { InputPanel, type DraftImage } from './components/InputPanel';
import { ResultsPanel } from './components/ResultsPanel';
import { HowItWorks } from './components/HowItWorks';
import { Footer } from './components/Footer';
import { StatusRegion } from './components/StatusRegion';
import { DashboardNav } from './components/DashboardNav';

export default function App() {
  const [text, setText] = useState('');
  const [image, setImage] = useState<DraftImage | null>(null);
  const [voiceTranscript, setVoiceTranscript] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthChecked, setHealthChecked] = useState(false);

  const { state, run, cancel, reset } = useAnalysis();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const resultsHeadingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetchHealth(controller.signal).then((result) => {
      setHealth(result);
      setHealthChecked(true);
    });
    return () => controller.abort();
  }, []);

  const successId = state.status === 'success' ? state.response.analysis.id : null;
  useEffect(() => {
    if (successId) resultsHeadingRef.current?.focus();
  }, [successId]);

  const loading = state.status === 'loading';
  const inputMode = voiceTranscript ? (image ? 'voice+image' : 'voice') : image ? 'image' : 'text';
  const aiConfigured = healthChecked ? Boolean(health?.aiConfigured) : null;

  const appendTranscript = useCallback((transcript: string) => {
    setText((previous) => (previous.trim().length > 0 ? `${previous.trim()} ${transcript}` : transcript));
    setVoiceTranscript((previous) => (previous ? `${previous} ${transcript}` : transcript));
  }, []);

  const focusDescription = useCallback(() => textareaRef.current?.focus(), []);

  const handleSubmit = useCallback(() => {
    const trimmed = text.trim();
    if (trimmed.length < MIN_TEXT_CHARS) {
      setFormError('Add a sentence or two about what is happening. Even a partial description works.');
      textareaRef.current?.focus();
      return;
    }
    setFormError(null);
    void run({
      text: trimmed,
      transcript: voiceTranscript ?? undefined,
      inputMode,
      image: image ? { mimeType: image.mimeType, dataBase64: image.dataBase64 } : undefined,
      locale: typeof navigator !== 'undefined' ? navigator.language : undefined,
    });
  }, [text, voiceTranscript, inputMode, image, run]);

  const handleScenario = useCallback(
    (scenario: DemoScenario) => {
      setText(scenario.text);
      setImage(null);
      setVoiceTranscript(null);
      setFormError(null);
      reset();
      textareaRef.current?.focus();
    },
    [reset],
  );

  return (
    <div className="app" id="top">
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <Header />

      <main id="main">
        <DashboardNav />
        <div id="home">
          <Hero />
        </div>
        <div id="analyze">
          <ScenarioGallery onSelect={handleScenario} disabled={loading} />

          <div className="wrap workspace">
            <InputPanel
              text={text}
              onTextChange={(value) => {
                setText(value);
                if (formError) setFormError(null);
              }}
              onAppendTranscript={appendTranscript}
              image={image}
              onImageChange={setImage}
              onSubmit={handleSubmit}
              onCancel={cancel}
              loading={loading}
              formError={formError}
              aiConfigured={aiConfigured}
              textareaRef={textareaRef}
            />

            <ResultsPanel
              state={state}
              loading={loading}
              headingRef={resultsHeadingRef}
              onRetry={handleSubmit}
              onEditDescription={focusDescription}
            />
          </div>
        </div>

        <HowItWorks />
      </main>

      <Footer />
      <StatusRegion message={statusMessageFor(state)} />
    </div>
  );
}
