import { useCallback, useEffect, useRef, useState } from 'react';
import { analyze, ApiError, type AnalyzeInput } from '../lib/api';
import type { AnalyzeResponse } from '../core/schema';

export type AnalysisState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; response: AnalyzeResponse }
  | { status: 'error'; error: ApiError };

/**
 * One analysis at a time. Starting a new run aborts the previous one, and a
 * sequence number prevents an aborted response from overwriting a newer result.
 */
export function useAnalysis() {
  const [state, setState] = useState<AnalysisState>({ status: 'idle' });
  const abortRef = useRef<AbortController | null>(null);
  const sequence = useRef(0);

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    sequence.current += 1;
    setState({ status: 'idle' });
  }, []);

  const run = useCallback(async (input: AnalyzeInput) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    sequence.current += 1;
    const current = sequence.current;

    setState({ status: 'loading' });
    try {
      const response = await analyze(input, controller.signal);
      if (sequence.current !== current) return;
      setState({ status: 'success', response });
    } catch (error) {
      if (controller.signal.aborted || sequence.current !== current) return;
      const apiError =
        error instanceof ApiError
          ? error
          : new ApiError('UNKNOWN', 'Something went wrong while analysing. Please try again.');
      setState({ status: 'error', error: apiError });
    }
  }, []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    sequence.current += 1;
    setState({ status: 'idle' });
  }, []);

  useEffect(() => () => abortRef.current?.abort(), []);

  return { state, run, cancel, reset };
}
