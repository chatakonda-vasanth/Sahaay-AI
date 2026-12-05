import type { ConfidenceBand } from '../core/schema';
import { confidenceLabel, percent } from '../lib/format';

type Props = { score: number; band: ConfidenceBand };

export function ConfidenceMeter({ score, band }: Props) {
  const width = `${Math.max(0, Math.min(1, score)) * 100}%`;
  return (
    <div className="confidence">
      <p className="confidence__label">
        <span>{confidenceLabel(band)}</span>{' '}
        <span className="confidence__value">{percent(score)}</span>
      </p>
      <div className="confidence__track" aria-hidden="true">
        <span className={`confidence__fill confidence__fill--${band}`} style={{ width }} />
      </div>
      <p className="hint">
        Confidence reflects how much detail you gave and whether the evidence supports the reading -
        not whether the analysis is true.
      </p>
    </div>
  );
}
