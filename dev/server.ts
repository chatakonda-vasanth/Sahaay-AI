/**
 * Local development / preview server.
 *
 * Serves the built single-page app from ./dist and mounts the same Hono API the
 * Worker uses. Nothing here is needed in production: the Worker export in
 * worker/index.ts is the deployment entry point.
 */
import { Hono } from 'hono';
import type { ExecutionContext } from 'hono';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { createApiApp } from '../worker/app';
import { isProduction, secureResponse, type RuntimeEnv } from '../worker/http';

// `.env` is the documented local setup (see .env.example). Node's loader is
// used rather than a dependency; a missing file is expected and means the real
// process environment is the only source. Production never runs this file.
try {
  process.loadEnvFile();
} catch {
  // No .env present: fall back to exported environment variables.
}

const env: RuntimeEnv = {
  GEMINI_API_KEY: process.env.GEMINI_API_KEY?.trim() || undefined,
  GEMINI_MODEL: process.env.GEMINI_MODEL?.trim() || undefined,
  ENVIRONMENT: process.env.ENVIRONMENT?.trim() || 'development',
  ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS?.trim() || '',
};

const api = createApiApp({ env });
const app = new Hono();

// Security headers are applied first so they wrap every response below,
// including static assets and the SPA fallback.
app.use('*', async (c, next) => {
  await next();
  const type = c.res.headers.get('content-type') ?? '';
  c.res = secureResponse(c.res, {
    html: type.includes('text/html'),
    production: isProduction(env),
  });
});

app.all('/api/*', (c) => {
  const executionCtx = {
    waitUntil: () => undefined,
    passThroughOnException: () => undefined,
  } as unknown as ExecutionContext;
  return api.fetch(c.req.raw, env, executionCtx);
});

const indexHandler = serveStatic({ path: './dist/index.html' });

app.use('/*', serveStatic({ root: './dist' }));
app.get('*', async (c) => {
  const { pathname } = new URL(c.req.url);
  // A missing file is a 404, never the SPA shell. Mirrors the Worker entry so a
  // broken asset is visible locally instead of silently returning HTML.
  if (/\.[a-z0-9]{1,8}$/iu.test(pathname) && !/\.html?$/iu.test(pathname)) {
    return c.text('Not found', 404);
  }
  const served = await indexHandler(c, async () => undefined);
  return served ?? c.res;
});

const port = Number(process.env.PORT ?? 3000);

serve({ fetch: app.fetch, port, hostname: '0.0.0.0' }, (info) => {
  process.stdout.write(
    `SahaayAI listening on http://0.0.0.0:${info.port} (AI ${env.GEMINI_API_KEY ? 'enabled' : 'disabled'})\n`,
  );
});
