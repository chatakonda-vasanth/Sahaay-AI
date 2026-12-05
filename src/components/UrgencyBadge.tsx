import type { UrgencyLevel } from '../core/schema';
import { URGENCY_COPY } from '../lib/format';

type Props = { level: UrgencyLevel; showMeaning?: boolean };

/** Urgency is never conveyed by colour alone: the label and meaning are text. */
export function UrgencyBadge({ level, showMeaning = false }: Props) {
  const copy = URGENCY_COPY[level];
  return (
    <div className="urgency">
      <span className={`badge badge--${level}`}>
        <span aria-hidden="true" className="badge__dot" />
        Urgency: {copy.label}
      </span>
      {showMeaning ? <p className="urgency__meaning">{copy.meaning}</p> : null}
    </div>
  );
}
