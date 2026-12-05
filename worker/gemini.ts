import { aiAnalysisSchema, type AiAnalysis } from '../src/core/schema';
import { GEMINI_RESPONSE_SCHEMA, SYSTEM_PROMPT, buildUserContent } from '../src/core/prompt';
import type { AllowedImageMimeType } from '../src/core/limits';

export type GeminiErrorCode =
  | 'timeout'
  | 'rate-limited'
  | 'upstream'
  | 'invalid-json'
  | 'invalid-shape'
  | 'blocked';

export class GeminiError extends Error {
  readonly code: GeminiErrorCode;
  readonly status: number | null;

  constructor(code: GeminiErrorCode, message: string, status: number | null = null) {
    super(message);
    this.name = 'GeminiError';
    this.code = code;
    this.status = status;
  }
}

export type GeminiInvocation = {
  text: string;
  image?: { mimeType: AllowedImageMimeType; dataBase64: string } | undefined;
  locale?: string | undefined;
  apiKey: string;
  model: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

export type GeminiResult = {
  ai: AiAnalysis;
  model: string;
  latencyMs: number;
  rawChars: number;
};

export type GeminiInvoker = (args: GeminiInvocation) => Promise<GeminiResult>;

type GeminiPayload = {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    finishReason?: string;
  }>;
  promptFeedback?: { blockReason?: string };
  error?: { status?: string; message?: string };
};

const DEFAULT_TIMEOUT_MS = 20_000;
const MAX_OUTPUT_TOKENS = 1800;

export const invokeGemini: GeminiInvoker = async (args) => {
  const started = Date.now();
  const fetchImpl = args.fetchImpl ?? fetch;
  const model = args.model;
  const timeoutMs = args.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const body = {
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: buildUserContent({
              text: args.text,
              locale: args.locale,
              hasImage: Boolean(args.image),
            }),
          },
          ...(args.image
            ? [{ inlineData: { mimeType: args.image.mimeType, data: args.image.dataBase64 } }]
            : []),
        ],
      },
    ],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      responseMimeType: 'application/json',
      responseSchema: GEMINI_RESPONSE_SCHEMA,
    },
    safetySettings: [
      { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_ONLY_HIGH' },
      { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_ONLY_HIGH' },
      { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_ONLY_HIGH' },
      { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_ONLY_HIGH' },
    ],
  };

  const response = await requestWithRetry({
    fetchImpl,
    url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    apiKey: args.apiKey,
    body,
    deadline: started + timeoutMs,
  });

  const payload = (await safeJson(response)) as GeminiPayload | null;
  if (!payload) {
    throw new GeminiError('invalid-json', 'The AI service returned a non-JSON response.', response.status);
  }
  if (payload.promptFeedback?.blockReason) {
    throw new GeminiError('blocked', 'The AI service declined to analyse this input.', response.status);
  }

  const candidate = payload.candidates?.[0];
  const finishReason = candidate?.finishReason;
  const text = candidate?.content?.parts
    ?.map((part) => part.text ?? '')
    .join('')
    .trim();

  if (!text) {
    // A safety stop is not an outage: report it distinctly so the caller can
    // explain that the model declined rather than that it was unreachable.
    if (
      finishReason === 'SAFETY' ||
      finishReason === 'PROHIBITED_CONTENT' ||
      finishReason === 'BLOCKLIST' ||
      finishReason === 'RECITATION'
    ) {
      throw new GeminiError('blocked', 'The AI service declined to analyse this input.', response.status);
    }
    if (finishReason === 'MAX_TOKENS') {
      throw new GeminiError(
        'invalid-shape',
        'The AI service stopped before completing its answer.',
        response.status,
      );
    }
    throw new GeminiError('invalid-shape', 'The AI service returned an empty candidate.', response.status);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(stripFences(text));
  } catch {
    throw new GeminiError('invalid-json', 'Model output was not valid JSON.', response.status);
  }

  const validated = aiAnalysisSchema.safeParse(parsed);
  if (!validated.success) {
    throw new GeminiError('invalid-shape', 'Model output did not match the analysis schema.', response.status);
  }

  return {
    ai: validated.data,
    model,
    latencyMs: Date.now() - started,
    rawChars: text.length,
  };
};

type RequestArgs = {
  fetchImpl: typeof fetch;
  url: string;
  apiKey: string;
  body: unknown;
  timeoutMs: number;
};

type RetryArgs = Omit<RequestArgs, 'timeoutMs'> & { deadline: number };

const MAX_ATTEMPTS = 2;
const RETRY_DELAY_MS = 300;

/**
 * One bounded retry for *transient* upstream failures. Gemini Flash answers 429
 * and 503 under load; falling straight through to the deterministic engine is
 * safe but needlessly discards the richer interpretation. Timeouts are never
 * retried because the person is already waiting, and the retry is skipped when
 * it would not fit inside the remaining budget.
 */
async function requestWithRetry(args: RetryArgs): Promise<Response> {
  for (let attempt = 1; ; attempt += 1) {
    const remaining = args.deadline - Date.now();
    if (remaining <= 0) {
      throw new GeminiError('timeout', 'The AI request timed out.');
    }
    try {
      return await requestOnce({ ...args, timeoutMs: remaining });
    } catch (error) {
      const transient =
        error instanceof GeminiError && (error.code === 'rate-limited' || error.code === 'upstream');
      const canRetry =
        transient &&
        attempt < MAX_ATTEMPTS &&
        args.deadline - Date.now() > RETRY_DELAY_MS + 200;
      if (!canRetry) throw error;
      await sleep(RETRY_DELAY_MS);
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function requestOnce(args: RequestArgs): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), args.timeoutMs);
  try {
    const response = await args.fetchImpl(args.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': args.apiKey,
      },
      body: JSON.stringify(args.body),
      signal: controller.signal,
    });

    if (response.status === 429) {
      throw new GeminiError('rate-limited', 'The AI service rate limit was reached.', 429);
    }
    if (response.status >= 500) {
      throw new GeminiError('upstream', 'The AI service returned a server error.', response.status);
    }
    if (!response.ok) {
      throw new GeminiError('upstream', 'The AI service rejected the request.', response.status);
    }
    return response;
  } catch (error) {
    if (error instanceof GeminiError) throw error;
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new GeminiError('timeout', 'The AI request timed out.');
    }
    throw new GeminiError('upstream', 'The AI service could not be reached.');
  } finally {
    clearTimeout(timer);
  }
}

async function safeJson(response: Response): Promise<unknown | null> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function stripFences(text: string): string {
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/u.exec(text.trim());
  return fenced && fenced[1] ? fenced[1] : text;
}
