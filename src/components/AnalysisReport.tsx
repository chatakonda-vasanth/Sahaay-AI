import { useId, useState } from 'react';
import type { Analysis } from '../core/schema';
import { CATEGORY_COPY, buildPlanText, engineLabel } from '../lib/format';
import { ActionItem } from './ActionItem';
import { ConfidenceMeter } from './ConfidenceMeter';
import { EvidenceList } from './EvidenceList';
import { UrgencyBadge } from './UrgencyBadge';
import { VoiceAssistant } from './VoiceAssistant';

type Props = {
  analysis: Analysis;
  engine: 'gemini' | 'rules';
  notices: string[];
};

export function AnalysisReport({ analysis, engine, notices }: Props) {
  const ids = {
    actions: useId(),
    missing: useId(),
    risks: useId(),
    evidence: useId(),
    checks: useId(),
  };
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');

  const copyPlan = async () => {
    try {
      if (!navigator.clipboard) throw new Error('no clipboard');
      await navigator.clipboard.writeText(buildPlanText(analysis));
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  };

  return (
    <div className="report" id="report">
      <div className="panel report__summary">
        <div className="report__summary-head">
          <div>
            <p className="eyebrow">{CATEGORY_COPY[analysis.situation.category]}</p>
            <h3 className="report__summary-title">What we understood</h3>
          </div>
          <UrgencyBadge level={analysis.urgency.level} />
        </div>
        <p className="report__situation">{analysis.situation.summary}</p>
        <dl className="facts">
          <div>
            <dt>Intent</dt>
            <dd>{analysis.intent.primary}</dd>
          </div>
          <div>
            <dt>People</dt>
            <dd>
              {analysis.people.affected === null ? 'Count not stated' : `${analysis.people.affected} reported`}
              {analysis.people.vulnerableGroups.length > 0
                ? ` - includes ${analysis.people.vulnerableGroups.join(', ').toLowerCase()}`
                : ''}
            </dd>
          </div>
          <div>
            <dt>Location</dt>
            <dd>
              {analysis.location.description ?? 'Not known from this description'}{' '}
              <span className="hint hint--inline">({analysis.location.confidence})</span>
            </dd>
          </div>
          <div>
            <dt>Urgency</dt>
            <dd>{analysis.urgency.rationale}</dd>
          </div>
          <div>
            <dt>Analysis</dt>
            <dd>
              {engineLabel(engine)}
              {analysis.provenance.model ? ` (${analysis.provenance.model})` : ''} in{' '}
              {analysis.provenance.durationMs} ms
            </dd>
          </div>
        </dl>
        <ConfidenceMeter score={analysis.confidence.score} band={analysis.confidence.band} />
      </div>

      {notices.length > 0 ? (
        <ul className="notices" aria-label="Analysis notices">
          {notices.map((notice) => (
            <li key={notice}>{notice}</li>
          ))}
        </ul>
      ) : null}

      {analysis.safety.medicalDisclaimer ? (
        <div className="callout callout--caution">
          <p className="callout__title">Medical safety</p>
          <p>{analysis.safety.medicalDisclaimer}</p>
        </div>
      ) : null}

      {analysis.safety.injectionAttemptDetected ? (
        <div className="callout callout--caution">
          <p className="callout__title">Instructions inside the text were ignored</p>
          <p>
            The description contained phrases aimed at an AI system. They were treated as data, and
            none of them changed the plan. If that text came from someone else, treat it with
            suspicion.
          </p>
        </div>
      ) : null}

      <div id="voice">
        <VoiceAssistant analysis={analysis} />
      </div>

      <div className="report__grid">
        <div className="report__column">
          <section className="panel" id="actions" aria-labelledby={ids.actions}>
            <div className="section__head section__head--tight">
              <h3 id={ids.actions}>Do this next</h3>
              <p>Ordered by how much immediate risk each step removes. Nothing runs automatically.</p>
            </div>
            {analysis.actions.length > 0 ? (
              <ol className="actions">
                {analysis.actions.map((action, index) => (
                  <ActionItem key={action.id} action={action} index={index} />
                ))}
              </ol>
            ) : (
              <p className="hint">
                No action passed validation. That is unusual - please call 112 if this is an
                emergency.
              </p>
            )}
          </section>

          <section className="panel" aria-labelledby={ids.missing}>
            <div className="section__head section__head--tight">
              <h3 id={ids.missing}>Answer these to sharpen the plan</h3>
              <p>The gaps that would change what you should do.</p>
            </div>
            {analysis.missingInformation.length > 0 ? (
              <ul className="questions">
                {analysis.missingInformation.map((item) => (
                  <li key={item.field}>
                    <p className="questions__q">{item.question}</p>
                    <p className="questions__why">{item.why}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="hint">Nothing important is missing from this description.</p>
            )}
          </section>
        </div>

        <div className="report__column">
          <section className="panel" aria-labelledby={ids.risks}>
            <h3 id={ids.risks}>Watch out for</h3>
            <ul className="risks">
              {analysis.risks.map((risk) => (
                <li key={risk.name}>
                  <p className="risks__name">
                    <span className={`dot dot--${risk.severity}`} aria-hidden="true" />
                    {risk.name}
                    <span className="sr-only"> (severity: {risk.severity})</span>
                  </p>
                  <p className="risks__fix">{risk.mitigation}</p>
                </li>
              ))}
            </ul>
          </section>

          <section className="panel" aria-labelledby={ids.evidence}>
            <h3 id={ids.evidence}>What is verified, and what is not</h3>
            <EvidenceList evidence={analysis.evidence} />
          </section>
        </div>
      </div>

      <section className="panel" aria-labelledby={ids.checks}>
        <h3 id={ids.checks}>How this result was checked</h3>
        <dl className="facts facts--compact">
          <div>
            <dt>Schema valid</dt>
            <dd>{analysis.validation.schemaValid ? 'Yes - validated against the fixed contract' : 'No - fallback used'}</dd>
          </div>
          <div>
            <dt>Repairs applied</dt>
            <dd>
              {analysis.validation.repairedFields.length === 0
                ? 'None needed'
                : analysis.validation.repairedFields.join(', ')}
            </dd>
          </div>
          <div>
            <dt>Actions taken automatically</dt>
            <dd>Never. {analysis.safety.requiresHumanConfirmation ? 'A confirmation is required before any external step.' : 'No external step was generated.'}</dd>
          </div>
          <div>
            <dt>Emergency directory</dt>
            <dd>{analysis.safety.emergencyNumbersRegion}</dd>
          </div>
        </dl>
        <ul className="checks">
          {analysis.validation.checks.map((check) => (
            <li key={check.name} className={check.passed ? 'checks__item is-pass' : 'checks__item is-fail'}>
              <span className="chip chip--neutral">{check.name}</span>
              <span className="checks__state">{check.passed ? 'passed' : 'not met'}</span>
              <span className="checks__detail">{check.detail}</span>
            </li>
          ))}
        </ul>

        <details className="details">
          <summary>Limitations and uncertainty ({analysis.uncertainties.length})</summary>
          <ul className="plain-list">
            {analysis.confidence.limitations.map((item) => (
              <li key={item}>{item}</li>
            ))}
            {analysis.uncertainties.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </details>

        <details className="details">
          <summary>What drove the confidence score</summary>
          <ul className="plain-list">
            {analysis.confidence.drivers.length > 0 ? (
              analysis.confidence.drivers.map((item) => <li key={item}>{item}</li>)
            ) : (
              <li>The description was too thin to support a specific reading.</li>
            )}
          </ul>
        </details>

        <div className="report__footer">
          <button type="button" className="button button--secondary" onClick={() => void copyPlan()}>
            Copy the whole plan
          </button>
          <span className="hint hint--inline" aria-live="polite">
            {copyState === 'copied'
              ? 'Plan copied as plain text.'
              : copyState === 'failed'
                ? 'Copying is not available here. Select the text instead.'
                : 'Plain text, safe to paste to a helper.'}
          </span>
        </div>
      </section>
    </div>
  );
}
