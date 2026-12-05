import type { Analysis } from '../core/schema';

const KIND_LABEL: Record<Analysis['evidence'][number]['kind'], string> = {
  'user-stated': 'Your account',
  'engine-inference': 'Engine inference',
  'official-directory': 'Static directory',
  'live-unavailable': 'Live data unavailable',
  unverified: 'Unverified',
};

export function EvidenceList({ evidence }: { evidence: Analysis['evidence'] }) {
  return (
    <ul className="evidence">
      {evidence.map((item) => (
        <li key={item.id} className="evidence__item">
          <div className="evidence__top">
            <span className="chip">{KIND_LABEL[item.kind]}</span>
            <span className={`chip ${item.verified ? 'chip--ok' : 'chip--warn'}`}>
              {item.verified ? 'Verified source' : 'Not verified'}
            </span>
          </div>
          <p className="evidence__claim">{item.claim}</p>
          <p className="evidence__note">{item.note}</p>
          {item.source ? (
            <p className="evidence__source">
              Source: {item.source.label}
              {item.source.reference ? ` - ${item.source.reference}` : ''}
              {item.source.checkedAt ? ` (reviewed ${item.source.checkedAt})` : ''}
            </p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
