# Testing

## Commands

```bash
npm test                 # 244 tests, 21 files
npm run test:coverage    # same run + enforced thresholds
npm run verify           # typecheck + lint + coverage + production build
```

Measured on 2026-12-06 with Node 24 / Vitest 2.1.8:

```
Test Files  21 passed (21)
     Tests  244 passed (244)

All files   % Stmts 98.10 | % Branch 90.31 | % Funcs 98.01 | % Lines 98.10
src/core          98.86 | 92.03 | 100    | 98.86
src/lib           93.14 | 90.90 | 100    | 93.14
worker            95.79 | 84.38 | 93.93  | 95.79
```

Thresholds enforced in `vitest.config.ts`: statements 90, branches 85, functions 90, lines 90.
Coverage includes the business core, the browser client and the whole worker. UI components are
covered by behaviour tests rather than line coverage, which is why they are outside the include list.

## What is tested

| Layer | File | Examples |
| --- | --- | --- |
| Input hygiene | `tests/unit/text.test.ts` | Unicode NFKC, control characters, 4,000-char truncation, injection families, PII redaction, coordinate validation, landmark inference, id shape |
| Signal lexicon | `tests/unit/signals.test.ts` | suffix matching, word boundaries, one hit per entry, vulnerability + medical combination, zero-signal text |
| Deterministic engine | `tests/unit/rules-engine.test.ts` | all six demo paths, claim-before-hazard precedence, injury urgency, vulnerable-person escalation, medical category, missing questions, redacted preview, urgency helpers |
| Capabilities | `tests/unit/actions.test.ts` | every external action requires confirmation, every contact id exists, unknown ids dropped, category filtering, priority cap, note appending |
| Directory | `tests/unit/contacts.test.ts` | stable short codes, de-duplication, unknown ids, dial-safe format |
| Evidence + confidence | `tests/unit/evidence-confidence.test.ts` | user text never verified, live data marked unavailable, model evidence only when used, confidence blend + cap + bands |
| Validation + assembly | `tests/unit/analysis.test.ts` | schema-valid output, urgency floor, unknown action drop plus action floor, location downgrade, confidence cap, category preservation, invalid model fallback, transcript-only hazards, truncation, medical disclaimer |
| Browser API client | `tests/unit/api.test.ts` | payload shape, validated error body, error outside the contract, non-JSON error page, contract mismatch, unreadable body, transport failure, abort passthrough, health parsing |
| Status copy | `tests/unit/status.test.ts` | idle/live/error/success live-region messages without echoing input |
| Shared limits | `tests/unit/limits.test.ts` | image MIME type guard, request vs image limit ordering |
| Prompt + contracts | `tests/unit/prompt-schema.test.ts` | every action id in the prompt, user-data fencing, response schema, request/response/health/error schemas, defaults, invalid enums |
| HTTP boundary | `tests/unit/http.test.ts` | origin policy, MIME spoofing, magic bytes, 3 MB limit, CSP/HSTS headers, rate window, hashed client key |
| API | `tests/integration/api.test.ts` | health, success without key, photo path, 400/413/415/422/429/403/405/404, allowlisted origin, injection handling, Gemini success/failure/malformed, notice safety, key never returned |
| Gemini client | `tests/integration/gemini.test.ts` | request shape (schema, temperature, key header), fence stripping, inline image part, 429/5xx, non-JSON body, invalid candidate, empty candidate, blocked prompt, timeout, unreachable service, one bounded retry on 429/503, no retry on timeout or without budget, SAFETY/MAX_TOKENS finish reasons |
| Deployment entry | `tests/integration/worker-entry.test.ts` | API through the entry point, assets, CSP on HTML, SPA fallback, no fallback for asset paths, missing assets, a missing file is a 404 even when the asset layer serves the shell |
| Response hardening | `tests/integration/hardening.test.ts` | `<`, `>`, `&` escaped without changing the parsed payload, non-JSON untouched, stale `content-length` dropped, error bodies hardened |
| Full journeys | `tests/component/app.test.tsx` | text-to-action, empty submission, confirmation gate, Escape, in-flight duplicate prevention, rate-limit error, scenario fill, XSS payload inert, voice unsupported |
| Accessibility | `tests/component/accessibility.test.tsx` | three axe-core scans with zero violations, skip link, dialog focus trap and restore, live-region announcements |

## Mocking boundaries

- **Gemini is mocked only at the network boundary.** `invokeGemini` is tested with a stubbed
  `fetch`, and the API is tested with a substituted `GeminiInvoker`. No test depends on a paid
  request, and no test asserts on a canned analysis instead of real logic.
- **The browser is jsdom.** `fetch` is stubbed; the app, hooks, reducer logic, schema validation and
  rendering are real.
- **No test weakens an assertion to pass.** Twelve production defects were found and fixed across
  two audit rounds, each with a regression test where the behaviour was testable: focus trap
  visibility filter, duplicate `role="alert"` regions, claim-before-hazard precedence, deployed CSP
  content-type, focus loss after confirming, unassociated validation text, misleading
  `aria-expanded`, SPA shell for missing assets, and unescaped JSON breakout characters.

## Coverage of security requirements

| Requirement | Test |
| --- | --- |
| XSS payloads | `app.test.tsx` "renders hostile HTML as inert text" |
| Prompt injection | `text.test.ts`, `analysis.test.ts`, `api.test.ts` |
| Invalid authorization / origin | `http.test.ts`, `api.test.ts` |
| Oversized uploads / body | `http.test.ts` (3 MB), `api.test.ts` (4.5 MB) |
| MIME spoofing | `http.test.ts`, `api.test.ts` |
| Rate limiting | `http.test.ts`, `api.test.ts` |
| Malformed requests | `api.test.ts` (JSON, content type, schema) |
| Secret exposure | `api.test.ts` (health with key configured), bundle scan in `docs/SECURITY-AUDIT.md` |
| AI output manipulation | `analysis.test.ts` (allowlist, caps, floors, invalid output) |

## Not tested (and why)

| Gap | Reason | What to do next |
| --- | --- | --- |
| Live Gemini call against the real API | No API key in the build environment; tests must not spend credits | Set a key locally and run one manual analysis; the request shape is asserted in `gemini.test.ts` |
| Real-browser end-to-end (Playwright/Chromium) | No browser binary provisioned in this sandbox | Add Playwright + Chromium in CI; the component journeys already cover the same user path |
| Screen-reader walkthrough (NVDA/VoiceOver) | Requires an interactive desktop session | Manual pass recommended before a production launch |
| Colour contrast automation | axe-core cannot compute contrast without layout in jsdom | Manual token audit in `docs/ACCESSIBILITY.md` |
| Lighthouse scores | Chrome/Lighthouse unavailable in the sandbox | Run Lighthouse against the published URL in a browser-capable environment |
| Load testing beyond 20 req/min | Rate limiter intentionally limits the sample | Use a distributed limiter and a load test before scaling |

## Adding a test

1. Put pure-logic tests in `tests/unit`, Hono/HTTP tests in `tests/integration`, UI journeys in
   `tests/component`.
2. Prefer asserting on user-visible behaviour or a documented invariant, not on implementation
   detail.
3. If a test needs a new fixture, build it through the real schema or the real engine so it cannot
   drift out of contract.
