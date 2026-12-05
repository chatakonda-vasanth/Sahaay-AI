# Performance report

All numbers below were produced by a command in this repository. Nothing here is a Lighthouse
score, and no Lighthouse run was performed (no Chrome/Chromium or Lighthouse binary is available in
this sandbox). See "Not measured" at the end.

## Bundle size (measured)

Command: `npm run build`, then `gzip -9c <file> | wc -c`.

| Asset | Raw | gzip -9 | Notes |
| --- | --- | --- | --- |
| `dist/index.html` | 802 B | 460 B | Shell only |
| `dist/assets/index-*.js` | 129,940 B | 38,191 B | App + Zod schemas (client-side response re-validation) |
| `dist/assets/react-*.js` | 140,730 B | 45,057 B | React 18 vendor chunk, cacheable separately |
| `dist/assets/style-*.css` | 17,630 B | 4,813 B | One stylesheet, no external fonts |
| **Front-end JS total** | 270,670 B | **83,248 B** | Two requests, both immutable-hashed |
| Worker bundle (`dist-worker/index.js`) | 537,093 B minified | **122,206 B** | Hono + Zod + all server logic; under the 10 MiB compressed limit |

No web fonts, no images, no icon library, no analytics, no third-party scripts. Layout uses system
fonts, so there is no font swap or layout shift from typography.

## API latency (measured)

Local Node preview server, rules engine (no network model call), warm after one request:

```
n=15  median=2.9 ms  p90=6.0 ms  max=40.9 ms   (round 2)
n=12  min=4.1 ms  median=5.7 ms  p90=9.7 ms  max=63.8 ms   (round 1)
```

Command: sequential `fetch` requests to `POST /api/analyze` timing the full response read, sorted.

Response sizes:
- `POST /api/analyze` (flood scenario): **8,021 bytes** locally, **8,194 bytes** on the deployed
  preview.
- `GET /api/health`: **172 bytes**.

Deployed preview, 5 sequential requests over the public internet (includes TLS, edge routing and
possible cold start):

```
83 ms, 89 ms, 187 ms, 282 ms, 314 ms        (round 1)
70 ms, 154 ms, 226 ms, 279 ms, 309 ms       (round 2, after the retry and asset fixes)
```

This is a small sample and not a percentile; it shows the request works end to end and that the
deterministic path does not depend on model latency.

Gemini path: bounded by a **20 s** client timeout, `maxOutputTokens: 1800`, `temperature: 0.2`,
JSON response mode. On timeout or failure the deterministic result is returned, so a user still gets
a plan.

## Optimisations implemented

| Area | Decision | Why |
| --- | --- | --- |
| Dependencies | Raw `fetch` to Gemini instead of an SDK | Smaller worker bundle, no Node-only dependency, fewer supply-chain surfaces |
| Client validation | Zod schemas reused in the browser | Reject a malformed/compromised response before it reaches React; costs ~15 KB gzip and is a deliberate security/performance tradeoff |
| Chunking | React split into its own vendor chunk | Long-term caching; app code changes do not invalidate the React chunk |
| Requests | One in-flight analysis, previous request aborted | No duplicate inference, no stale response overwriting a newer one |
| Rendering | Local state only, no context/provider tree, no global store | Fewer re-renders; the report is rendered once per analysis |
| Images | Client rejects wrong MIME and > 3 MB before reading; server re-validates | Avoids uploading and decoding files that would be rejected |
| Async work | `AbortController` on unmount/cancel; timeouts on the model call | No leaked work or updates after unmount |
| Model retries | At most one extra attempt, only for 429/5xx, only if it fits in the original deadline | Recovers a momentary upstream blip without extending the worst-case wait |
| Redundant work | Removed a discarded `analyseWithRules` call in the no-key path | The caller already builds the same baseline, so the call only burned CPU |
| Scrolling/motion | `prefers-reduced-motion` short-circuits animations | Accessibility and avoids wasted compositing |
| API caching | `Cache-Control: no-store` on all API responses; immutable hashed assets | Correct privacy behaviour, cacheable static assets |
| Prompt | Static system prompt with a compact action catalogue; bounded input and output | Predictable token spend; the prompt is provider-cacheable in principle |

## Not measured

| Metric | Status | Reason / next step |
| --- | --- | --- |
| Lighthouse Performance / Accessibility / Best Practices / SEO | **NOT RUN** | No Chrome/Chromium or Lighthouse in the sandbox. Run Lighthouse against the published URL in a browser-capable environment. |
| LCP, INP, CLS (field or lab) | **NOT MEASURED** | Same tooling gap. The app loads one HTML file, one CSS file and two JS files with no images or fonts, so the main risk is JS parse time. |
| Memory profile | **NOT MEASURED** | No browser profiler available |
| Load / throughput | **NOT MEASURED** | The per-instance rate limiter (20/min) makes a meaningful load test impossible without changing the limiter; a distributed limiter is a prerequisite |
| Gemini latency and cost | **NOT MEASURED** | No API key in the build environment; the request is bounded to 1800 output tokens and a 20 s timeout |

## Lighthouse-relevant checks done by inspection

- `lang="en"`, non-empty `<title>`, meta description, responsive viewport, `theme-color`.
- No render-blocking third-party requests, no web fonts, no images.
- All interactive elements have accessible names; headings are ordered.
- Contrast tokens audited manually (all >= 7.75:1).
- Assets are content-hashed and can be served with long-lived caching by the host.

These are not a substitute for a Lighthouse score and are not reported as one.
