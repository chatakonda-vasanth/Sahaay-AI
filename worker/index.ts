import { createApiApp } from './app';
import type { ExecutionContext } from 'hono';
import { isProduction, secureResponse, type RuntimeEnv } from './http';

const api = createApiApp();

const executionCtx = {
  waitUntil: () => undefined,
  passThroughOnException: () => undefined,
} as unknown as ExecutionContext;

const HTML = 'text/html';
const ASSET_FILE = /\.[a-z0-9]{1,8}$/iu;
const HTML_FILE = /\.html?$/iu;

function notFound(env: RuntimeEnv): Response {
  return secureResponse(new Response('Not found', { status: 404 }), {
    html: false,
    production: isProduction(env),
  });
}

export default {
  async fetch(request: Request, env: RuntimeEnv): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      return api.fetch(request, env, executionCtx);
    }

    if (!env.ASSETS) {
      return notFound(env);
    }

    const asset = await env.ASSETS.fetch(request);
    if (asset.status !== 404) {
      const type = asset.headers.get('content-type') ?? '';
      const html = type.includes(HTML);
      // The asset layer answers unknown paths with the SPA shell. A request that
      // names a file must never receive HTML with a 200: that breaks cache and
      // error semantics and can cache the shell under an asset URL.
      if (html && ASSET_FILE.test(url.pathname) && !HTML_FILE.test(url.pathname)) {
        return notFound(env);
      }
      return secureResponse(asset, { html, production: isProduction(env) });
    }

    // Single-page app fallback for client-side routes, never for asset paths.
    if (!/\.[a-z0-9]{1,8}$/iu.test(url.pathname)) {
      const index = await env.ASSETS.fetch(
        new Request(new URL('/index.html', url), { method: 'GET', headers: request.headers }),
      );
      if (index.status === 200) {
        return secureResponse(index, { html: true, production: isProduction(env) });
      }
    }

    return notFound(env);
  },
};
