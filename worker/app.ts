import { Hono } from 'hono';
import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import {
  analyzeRequestSchema,
  healthResponseSchema,
  type AiAnalysis,
  type AnalyzeRequest,
} from '../src/core/schema';
import { buildAnalysis, sanitizeNotices } from '../src/core/analysis';
import { normalizeText } from '../src/core/text';
import { DIRECTORY_REGION } from '../src/core/contacts';
import {
  PROMPT_VERSION,
  MAX_REQUEST_BYTES,
  MAX_TEXT_CHARS,
  RATE_LIMIT_MAX_REQUESTS,
  RATE_LIMIT_WINDOW_MS,
} from '../src/core/limits';
import {
  DEFAULT_MODEL,
  RateLimiter,
  clientKey,
  hardenJson,
  isProduction,
  originAllowed,
  secureResponse,
  validateImage,
  type RuntimeEnv,
} from './http';
import { GeminiError, invokeGemini, type GeminiInvoker } from './gemini';

export type ApiOptions = {
  env?: RuntimeEnv;
  now?: () => number;
  gemini?: GeminiInvoker;
  rateLimiter?: RateLimiter;
};

type AnalyzeOutcome = {
  ai: AiAnalysis | null;
  engine: 'gemini' | 'rules';
  model: string | null;
  notices: string[];
  durationMs: number;
};

const NO_STORE = 'no-store, max-age=0';

export function createApiApp(options: ApiOptions = {}) {
  const app = new Hono<{ Bindings: RuntimeEnv }>();
  const now = options.now ?? Date.now;
  const gemini = options.gemini ?? invokeGemini;
  const limiter =
    options.rateLimiter ??
    new RateLimiter({ max: RATE_LIMIT_MAX_REQUESTS, windowMs: RATE_LIMIT_WINDOW_MS, now });

  const resolveEnv = (bindings: RuntimeEnv | undefined): RuntimeEnv => ({
    ...options.env,
    ...(bindings ?? {}),
  });

  app.use('/api/*', async (c, next) => {
    const env = resolveEnv(c.env);
    await next();
    c.header('cache-control', NO_STORE);
    c.header('x-robots-tag', 'noindex');
    const secured = secureResponse(c.res, { html: false, production: isProduction(env) });
    c.res = await hardenJson(secured);
  });

  app.get('/api/health', (c) => {
    const env = resolveEnv(c.env);
    const body = healthResponseSchema.parse({
      status: 'ok',
      aiConfigured: Boolean(env.GEMINI_API_KEY),
      model: env.GEMINI_API_KEY ? env.GEMINI_MODEL ?? DEFAULT_MODEL : null,
      directoryRegion: DIRECTORY_REGION,
      promptVersion: PROMPT_VERSION,
      timestamp: new Date(now()).toISOString(),
    });
    return c.json(body);
  });

  app.options('/api/analyze', (c) => {
    const env = resolveEnv(c.env);
    const { allowed, origin } = originAllowed(c.req.raw, env.ALLOWED_ORIGINS ?? '');
    if (!allowed) return error(c, 403, 'ORIGIN_NOT_ALLOWED', 'This origin is not allowed to call the API.', env);
    if (origin && origin !== safeOrigin(c.req.url)) {
      c.header('access-control-allow-origin', origin);
      c.header('vary', 'origin');
    }
    c.header('access-control-allow-methods', 'POST, OPTIONS');
    c.header('access-control-allow-headers', 'content-type');
    c.header('access-control-max-age', '600');
    return c.body(null, 204);
  });

  app.post('/api/analyze', async (c) => {
    const env = resolveEnv(c.env);
    const request = c.req.raw;

    const { allowed, origin } = originAllowed(request, env.ALLOWED_ORIGINS ?? '');
    if (!allowed) {
      return error(c, 403, 'ORIGIN_NOT_ALLOWED', 'This origin is not allowed to call the API.', env);
    }
    if (origin && origin !== safeOrigin(c.req.url)) {
      c.header('access-control-allow-origin', origin);
      c.header('vary', 'origin');
    }

    const contentType = request.headers.get('content-type') ?? '';
    if (!contentType.toLowerCase().includes('application/json')) {
      return error(c, 415, 'UNSUPPORTED_MEDIA_TYPE', 'Send a JSON body with content-type application/json.', env);
    }

    const declaredLength = Number(request.headers.get('content-length') ?? '0');
    if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BYTES) {
      return payloadTooLarge(c, env);
    }

    const rateKey = await clientKey(request);
    const rate = limiter.check(rateKey);
    c.header('x-ratelimit-limit', String(RATE_LIMIT_MAX_REQUESTS));
    c.header('x-ratelimit-remaining', String(rate.remaining));
    if (!rate.allowed) {
      c.header('retry-after', String(rate.retryAfterSeconds));
      return error(c, 429, 'RATE_LIMITED', 'Too many analyses from this address. Try again in a minute.', env);
    }

    let rawBody: string;
    try {
      rawBody = await request.text();
    } catch {
      return error(c, 400, 'INVALID_BODY', 'The request body could not be read.', env);
    }
    if (rawBody.length > MAX_REQUEST_BYTES) {
      return payloadTooLarge(c, env);
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawBody);
    } catch {
      return error(c, 400, 'INVALID_JSON', 'The request body is not valid JSON.', env);
    }

    const parsed = analyzeRequestSchema.safeParse(parsedJson);
    if (!parsed.success) {
      const fieldErrors = parsed.error.issues
        .slice(0, 6)
        .map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`);
      return error(c, 422, 'INVALID_REQUEST', 'The request did not pass validation.', env, fieldErrors);
    }

    const payload = parsed.data;
    const requestText = composeText(payload);
    const normalized = normalizeText(requestText);
    if (normalized.characters < 4) {
      return error(c, 422, 'INVALID_REQUEST', 'Please describe the situation in at least a few words.', env, [
        'text: too short to analyse',
      ]);
    }

    let image: { mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; dataBase64: string } | undefined;
    if (payload.image) {
      const validation = validateImage(payload.image);
      if (!validation.ok) {
        const status = validation.code === 'IMAGE_SIZE' ? 413 : 415;
        return error(c, status, validation.code, validation.message, env);
      }
      image = { mimeType: validation.mimeType, dataBase64: payload.image.dataBase64 };
    }

    const notices: string[] = [];
    if (normalized.truncated) {
      notices.push(
        `Your description was longer than ${MAX_TEXT_CHARS} characters; the first ${MAX_TEXT_CHARS} were analysed.`,
      );
    }

    const outcome = await runAnalysis({
      payload,
      text: normalized.text,
      image,
      env,
      gemini,
      now,
    });
    notices.push(...outcome.notices);

    const analysis = buildAnalysis({
      request: payload,
      ai: outcome.ai,
      engine: outcome.engine,
      model: outcome.model,
      durationMs: outcome.durationMs,
      now: new Date(now()),
    });

    return c.json({
      analysis,
      engine: outcome.engine,
      notices: sanitizeNotices(notices),
    });
  });

  app.on(['GET', 'PUT', 'PATCH', 'DELETE'], '/api/analyze', (c) =>
    error(c, 405, 'METHOD_NOT_ALLOWED', 'Use POST for /api/analyze.', resolveEnv(c.env)),
  );

  app.all('/api/*', (c) =>
    error(c, 404, 'NOT_FOUND', 'No such API endpoint.', resolveEnv(c.env)),
  );

  return app;
}

type RunAnalysisArgs = {
  payload: AnalyzeRequest;
  text: string;
  image: { mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; dataBase64: string } | undefined;
  env: RuntimeEnv;
  gemini: GeminiInvoker;
  now: () => number;
};

async function runAnalysis(args: RunAnalysisArgs): Promise<AnalyzeOutcome> {
  const started = args.now();
  const apiKey = args.env.GEMINI_API_KEY;
  const model = args.env.GEMINI_MODEL ?? DEFAULT_MODEL;

  if (!apiKey) {
    // Real, tested analysis without a model. The caller builds the baseline from
    // the same normalized text, so there is nothing to compute here.
    return {
      ai: null,
      engine: 'rules',
      model: null,
      notices: [
        'No Gemini API key is configured on the server, so the deterministic safety analyzer produced this result. Every action shown is still validated and confirmation-gated.',
      ],
      durationMs: Math.max(0, args.now() - started),
    };
  }

  try {
    const result = await args.gemini({
      text: args.text,
      image: args.image,
      locale: args.payload.locale,
      apiKey,
      model,
    });
    return {
      ai: result.ai,
      engine: 'gemini',
      model: result.model,
      notices: [],
      durationMs: Math.max(0, args.now() - started),
    };
  } catch (error) {
    const notice =
      error instanceof GeminiError && error.code === 'timeout'
        ? 'The AI interpretation timed out, so the deterministic safety analyzer was used.'
        : error instanceof GeminiError && error.code === 'rate-limited'
          ? 'The AI service is busy right now, so the deterministic safety analyzer was used.'
          : 'AI interpretation was unavailable, so the deterministic safety analyzer was used.';
    return {
      ai: null,
      engine: 'rules',
      model: null,
      notices: [notice],
      durationMs: Math.max(0, args.now() - started),
    };
  }
}

function composeText(payload: AnalyzeRequest): string {
  const transcript = payload.transcript?.trim();
  if (!transcript) return payload.text;
  if (payload.text.includes(transcript)) return payload.text;
  return `${payload.text}\n\nVoice transcript: ${transcript}`;
}

function payloadTooLarge(c: Context<{ Bindings: RuntimeEnv }>, env: RuntimeEnv) {
  return error(
    c,
    413,
    'PAYLOAD_TOO_LARGE',
    `The request body is larger than the ${MAX_REQUEST_BYTES / 1_000_000} MB limit.`,
    env,
  );
}

function safeOrigin(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
}

function error(
  c: Context<{ Bindings: RuntimeEnv }>,
  status: ContentfulStatusCode,
  code: string,
  message: string,
  env: RuntimeEnv,
  fieldErrors?: string[],
) {
  const body = {
    error: {
      code,
      message,
      ...(fieldErrors ? { fieldErrors } : {}),
    },
  };
  const response = c.json(body, status);
  return secureResponse(response, { html: false, production: isProduction(env) });
}
