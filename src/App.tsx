import { useCallback, useEffect, useRef, useState } from 'react';
import type { HealthResponse } from './core/schema';
import type { DemoScenario } from './core/demo-scenarios';
import { MIN_TEXT_CHARS } from './core/limits';
import { fetchHealth } from './lib/api';
import { URGENCY_COPY } from './lib/format';
import { useAnalysis } from './hooks/useAnalysis';
import { Header } from './components/Header';
import { Hero } from './components/Hero';
import { ScenarioGallery } from './components/ScenarioGallery';
import { InputPanel, type DraftImage } from './components/InputPanel';
import { AnalysisReport } from './components/AnalysisReport';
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

  const statusMessage = loading
    ? 'Analysing your description.'
    : state.status === 'error'
      ? `Analysis failed. ${state.error.message}`
      : state.status === 'success'
        ? `Analysis ready. Urgency ${URGENCY_COPY[state.response.analysis.urgency.level].label}. ${state.response.analysis.actions.length} actions suggested.`
        : '';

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

          <section className="results" id="results" aria-labelledby="results-heading" aria-busy={loading}>
            <h2 id="results-heading" ref={resultsHeadingRef} tabIndex={-1}>
              Analysis
            </h2>

            {state.status === 'idle' ? (
              <div className="panel results__empty">
                <h3>Your structured result appears here</h3>
                <p>
                  You will get: what the situation appears to be, an urgency level with the wording
                  that set it, prioritised actions, the questions only you can answer, risks, and an
                  explicit evidence label on every claim.
                </p>
                <ul className="plain-list">
                  <li>Text, dictation or a photo - all three combine.</li>
                  <li>Phone numbers only ever come from a fixed directory.</li>
                  <li>Nothing is called, sent or shared without your confirmation.</li>
                </ul>
              </div>
            ) : null}

            {loading ? (
              <div className="panel results__loading">
                <p className="results__loading-title">Reading the description</p>
                <ol className="loading-steps">
                  <li>Normalising the input and screening for injected instructions</li>
                  <li>Scoring hazard, urgency and vulnerability cues</li>
                  <li>Structuring the situation and validating the result</li>
                  <li>Resolving allowlisted actions and contacts</li>
                </ol>
                <div className="skeleton" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            ) : null}

            {state.status === 'error' ? (
              <div className="panel results__error" role="alert">
                <h3>That analysis did not complete</h3>
                <p>{state.error.message}</p>
                {state.error.fieldErrors.length > 0 ? (
                  <ul className="plain-list">
                    {state.error.fieldErrors.map((fieldError) => (
                      <li key={fieldError}>{fieldError}</li>
                    ))}
                  </ul>
                ) : null}
                <div className="form-actions">
                  <button type="button" className="button button--primary" onClick={handleSubmit}>
                    Try again
                  </button>
                  <button
                    type="button"
                    className="button button--ghost"
                    onClick={() => textareaRef.current?.focus()}
                  >
                    Edit the description
                  </button>
                </div>
                <p className="hint">
                  Error code: {state.error.code}. No description content is included in error
                  messages.
                </p>
              </div>
            ) : null}

            {state.status === 'success' ? (
              <AnalysisReport
                analysis={state.response.analysis}
                engine={state.response.engine}
                notices={state.response.notices}
              />
            ) : null}
          </section>
        </div>
        </div>

        <HowItWorks />
      </main>

      <Footer />
      <StatusRegion message={statusMessage} />
    </div>
  );
}
