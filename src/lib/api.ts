import {
  analyzeResponseSchema,
  errorResponseSchema,
  healthResponseSchema,
  type AnalyzeResponse,
  type HealthResponse,
} from '../core/schema';

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly fieldErrors: string[];

  constructor(code: string, message: string, status = 0, fieldErrors: string[] = []) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

export type AnalyzeInput = {
  text: string;
  transcript?: string;
  inputMode: 'text' | 'voice' | 'image' | 'voice+image';
  image?: { mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; dataBase64: string };
  locale?: string;
};

/** Client-side view of the analysis lifecycle, shared by the hook and the UI. */
export type AnalysisState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; response: AnalyzeResponse }
  | { status: 'error'; error: ApiError };

/**
 * Turn an error response into an ApiError. The body is untrusted: it is
 * validated against the documented error contract, and anything else falls back
 * to a generic, non-echoing message.
 */
async function readError(response: Response): Promise<ApiError> {
  try {
    const parsed = errorResponseSchema.safeParse(await response.json());
    if (parsed.success) {
      const { code, message, fieldErrors } = parsed.data.error;
      return new ApiError(code, message, response.status, fieldErrors ?? []);
    }
  } catch {
    // A non-JSON error page is still an error; keep the generic message.
  }
  return new ApiError('REQUEST_FAILED', 'The request could not be completed.', response.status);
}

export async function analyze(input: AnalyzeInput, signal: AbortSignal): Promise<AnalyzeResponse> {
  let response: Response;
  try {
    response = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
      signal,
      credentials: 'same-origin',
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError('NETWORK', 'Could not reach the server. Check your connection and try again.');
  }

  if (!response.ok) throw await readError(response);

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError('BAD_RESPONSE', 'The server returned a response that could not be read.', response.status);
  }

  const parsed = analyzeResponseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new ApiError('BAD_RESPONSE', 'The server returned an unexpected result. Please try again.', response.status);
  }
  return parsed.data;
}

export async function fetchHealth(signal?: AbortSignal): Promise<HealthResponse | null> {
  try {
    const response = await fetch('/api/health', { signal, credentials: 'same-origin' });
    if (!response.ok) return null;
    const parsed = healthResponseSchema.safeParse(await response.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
