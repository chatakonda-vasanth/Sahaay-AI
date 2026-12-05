/** Small shared type aliases that keep the domain readable. */

export type VulnerableGroupName =
  | 'Older adult'
  | 'Child'
  | 'Pregnant person'
  | 'Person with limited mobility'
  | 'Person alone'
  | 'Person with cognitive impairment';

export type {
  Action,
  ActionCategory,
  Analysis,
  AnalyzeRequest,
  AnalyzeResponse,
  ConfidenceBand,
  Contact,
  EvidenceItem,
  EvidenceKind,
  HealthResponse,
  LocationConfidence,
  MissingInformation,
  Risk,
  Safety,
  SituationCategory,
  UrgencyLevel,
  Validation,
} from './schema';
