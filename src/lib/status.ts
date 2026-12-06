import type { AnalysisState } from './api';
import { URGENCY_COPY } from './format';

/**
 * The single polite live-region message for the current analysis state. Kept as
 * a pure function so the wording is unit tested instead of living inside JSX.
 */
export function statusMessageFor(state: AnalysisState): string {
  switch (state.status) {
    case 'idle':
      return '';
    case 'loading':
      return 'Analysing your description.';
    case 'error':
      return `Analysis failed. ${state.error.message}`;
    case 'success': {
      const { analysis } = state.response;
      return `Analysis ready. Urgency ${URGENCY_COPY[analysis.urgency.level].label}. ${analysis.actions.length} actions suggested.`;
    }
  }
}
