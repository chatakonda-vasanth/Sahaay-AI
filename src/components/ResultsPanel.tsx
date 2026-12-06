import type { RefObject } from 'react';
import type { AnalysisState } from '../lib/api';
import { AnalysisReport } from './AnalysisReport';

type Props = {
  state: AnalysisState;
  loading: boolean;
  headingRef: RefObject<HTMLHeadingElement>;
  onRetry: () => void;
  onEditDescription: () => void;
};

/**
 * The results column: idle guidance, the progress skeleton, the recoverable
 * error state and the full analysis report. Presentational only - all state and
 * network work lives in App and useAnalysis.
 */
export function ResultsPanel({ state, loading, headingRef, onRetry, onEditDescription }: Props) {
  return (
    <section className="results" id="results" aria-labelledby="results-heading" aria-busy={loading}>
      <h2 id="results-heading" ref={headingRef} tabIndex={-1}>
        Analysis
      </h2>

      {state.status === 'idle' ? (
        <div className="panel results__empty">
          <h3>Your structured result appears here</h3>
          <p>
            You will get: what the situation appears to be, an urgency level with the wording that
            set it, prioritised actions, the questions only you can answer, risks, and an explicit
            evidence label on every claim.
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
            <button type="button" className="button button--primary" onClick={onRetry}>
              Try again
            </button>
            <button type="button" className="button button--ghost" onClick={onEditDescription}>
              Edit the description
            </button>
          </div>
          <p className="hint">
            Error code: {state.error.code}. No description content is included in error messages.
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
  );
}
