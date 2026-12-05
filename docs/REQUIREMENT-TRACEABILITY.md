# Requirement traceability matrix

Status: `IMPLEMENTED` (code on the real path), `TESTED` (automated test), `VERIFIED` (exercised
against a running instance), `MEASURED` (number produced by a command), `PARTIAL`, `NOT IMPLEMENTED`,
`BLOCKED`.

## A. Problem-statement alignment

| ID | Requirement | Implementation | Tests | Status | Evidence / limitation |
| --- | --- | --- | --- | --- | --- |
| A1 | Multimodal ingestion (text, voice, image) | `InputPanel.tsx`, `useSpeechRecognition.ts`, `analyzeRequestSchema.image` | `app.test.tsx`, `gemini.test.ts` | VERIFIED for text; IMPLEMENTED+TESTED for image; voice needs a browser engine | Deployed curl + UI journey; voice tested only for graceful unsupported state |
| A2 | Real Gemini-powered analysis | `worker/gemini.ts`, `worker/app.ts` | `gemini.test.ts` (stub), `api.test.ts` | IMPLEMENTED; live call NOT VERIFIED | No API key in this environment; request shape asserted |
| A3 | Intent understanding | `INTENT` map, `analysis.intent` | `rules-engine.test.ts`, `analysis.test.ts` | TESTED | — |
| A4 | Entity/context extraction (people, location, vulnerability, medical) | `rules-engine.ts`, `text.ts` | `rules-engine.test.ts`, `text.test.ts` | TESTED | Location is heuristic, marked `inferred` |
| A5 | Structured output | `analysisSchema`, response contract | `prompt-schema.test.ts` | VERIFIED | 8,194-byte JSON response from deployed API |
| A6 | Validation of AI output | `validateAiAnalysis`, final `analysisSchema.parse` | `analysis.test.ts` | TESTED | Five invariants + schema |
| A7 | Missing information identification | `buildMissingInformation`, `missingInformation` UI | `rules-engine.test.ts`, `app.test.tsx` | VERIFIED | Questions appear in UI |
| A8 | Uncertainty communication | `uncertainties`, `confidence.limitations`, chips | `analysis.test.ts`, `app.test.tsx` | VERIFIED | "Not verified" and "Live data unavailable" chips |
| A9 | Evidence-aware verification | `evidence.ts`, `EvidenceList.tsx` | `evidence-confidence.test.ts` | VERIFIED | Static directory marked verified; user/model unverified |
| A10 | Prioritised recommendations | `actions.ts` priorities, urgency/vulnerability boost | `actions.test.ts` | TESTED | — |
| A11 | Safe, meaningful actions | 20-action allowlist, confirmation flags | `actions.test.ts` | TESTED | — |
| A12 | Human confirmation before consequential actions | `ActionItem.tsx`, `ConfirmDialog.tsx` | `app.test.tsx` (gate, Escape) | VERIFIED | No `tel:` link before confirm |
| A13 | Evaluator-friendly interface | Hero, 6 scenarios, evidence, limitations | `accessibility.test.tsx` | VERIFIED | Published preview; axe 0 |
| A14 | Not hardcoded to one scenario | Rules engine + model, 6 distinct paths | `rules-engine.test.ts` (6 scenarios + novel text) | TESTED | Novel text used in several tests |
| A15 | Medical conservatism | No diagnosis/dosage prompt rules, dosage regex check, disclaimer, clinician action | `analysis.test.ts`, `format.test.ts` | TESTED | Not a medical device |
| A16 | No automatic verification of AI claims | Evidence kinds + honesty rules | `evidence-confidence.test.ts` | TESTED | Live data explicitly unavailable |

## B. Security

| ID | Requirement | Implementation | Tests | Status |
| --- | --- | --- | --- | --- |
| B1 | Threat model | `docs/THREAT-MODEL.md` | Documented | IMPLEMENTED |
| B2 | Input validation | Zod + caps + normalisation | `api.test.ts`, `text.test.ts` | TESTED |
| B3 | Output handling / no XSS | React text rendering, CSP, no `dangerouslySetInnerHTML` | `app.test.tsx` XSS test | VERIFIED |
| B4 | Secrets server-side only | env read in worker; bundle scan | `api.test.ts` (key not in response); scan | VERIFIED |
| B5 | Rate limiting | `RateLimiter` | `api.test.ts`, `http.test.ts` | TESTED |
| B6 | Request-size limits | 4.5 MB body, 4 KB text, 3 MB image | `api.test.ts`, `http.test.ts` | TESTED |
| B7 | Secure headers / CSP | `worker/http.ts` | `http.test.ts`, local + deployed curl | VERIFIED |
| B8 | Origin policy | `originAllowed` | `http.test.ts`, `api.test.ts` | TESTED |
| B9 | Prompt-injection defence | detection + fencing + validation | `text.test.ts`, `analysis.test.ts`, `api.test.ts` | TESTED |
| B10 | Allowlisted action capabilities | `ACTION_CATALOG` + filter | `actions.test.ts`, `analysis.test.ts` | TESTED |
| B11 | No autonomous external transactions | `actionsTakenAutomatically: false`, confirmation gate | `analysis.test.ts`, `app.test.tsx` | TESTED |
| B12 | Upload validation (MIME, magic bytes, size) | `validateImage` | `http.test.ts`, `api.test.ts` | TESTED |
| B13 | Data minimisation / privacy | No storage, redaction, hashed client key | `text.test.ts`, `http.test.ts` | TESTED |
| B14 | Dependency risk | `npm audit --omit=dev` -> 0 | Command run | MEASURED |
| B15 | Safe errors, no sensitive logging | error mapper, no content logs | `api.test.ts` | TESTED |

## C. Testing

| ID | Requirement | Status | Evidence |
| --- | --- | --- | --- |
| C1 | Unit tests | TESTED | 10 unit files |
| C2 | Integration tests | TESTED | `api.test.ts`, `gemini.test.ts`, `worker-entry.test.ts` |
| C3 | E2E user journeys | PARTIAL | Component-level full journeys (text, error, confirmation, scenario); real-browser E2E BLOCKED (no Chromium) |
| C4 | Security tests | TESTED | XSS, injection, origin, size, MIME, rate limit, secrets, AI output |
| C5 | Accessibility tests | TESTED | 3 axe scans, keyboard/focus tests |
| C6 | Coverage measured + thresholds | MEASURED | 97.54% stmts / 87.18% branch / 97.77% funcs / 97.54% lines (185 tests) |
| C7 | Failures found and fixed | VERIFIED | Focus trap, duplicate alerts, CSP charset, claim precedence, flood lexicon |

## D. Efficiency

| ID | Requirement | Status | Evidence |
| --- | --- | --- | --- |
| D1 | Inspect before modifying / reuse | IMPLEMENTED | Single core reused by browser, worker, tests |
| D2 | Bundle size optimisation | MEASURED | 83.2 KB gzip JS total; vendor chunk split |
| D3 | No duplicate API calls | TESTED | `useAnalysis` in-flight guard + sequence; `app.test.tsx` |
| D4 | Cancellation | IMPLEMENTED | AbortController on cancel/unmount; tested duplicate path |
| D5 | Token efficiency | IMPLEMENTED | Static compact prompt, 1,800 output-token cap, 4,000-char input cap |
| D6 | Bounded timeouts | TESTED | 20 s timeout, typed error, deterministic fallback |
| D7 | Caching correctness | VERIFIED | `no-store` on API; hashed immutable assets |
| D8 | Performance measured | PARTIAL | Bundle + API latency MEASURED; Lighthouse/LCP/CLS BLOCKED |

## E. Accessibility

| ID | Requirement | Status |
| --- | --- | --- |
| E1 | Semantic HTML / landmarks | TESTED (axe 0) |
| E2 | Accessible names and labels | TESTED |
| E3 | Heading hierarchy | TESTED |
| E4 | Keyboard accessibility | VERIFIED |
| E5 | Visible focus indicators | IMPLEMENTED |
| E6 | Logical focus order + dialog trap | TESTED |
| E7 | Screen-reader announcements | TESTED (`role="status"`, `role="alert"`) |
| E8 | Accessible forms | TESTED |
| E9 | Accessible dialogs | TESTED |
| E10 | Contrast | MEASURED (manual audit, min 7.75:1); automated BLOCKED |
| E11 | Reduced motion | IMPLEMENTED |
| E12 | No colour-only information | IMPLEMENTED |
| E13 | Touch targets | IMPLEMENTED (>= 40 px) |
| E14 | Meaningful image descriptions | IMPLEMENTED |
| E15 | Accessible voice/upload controls | IMPLEMENTED + TESTED unsupported state |
| E16 | Manual screen-reader pass | NOT DONE |

## F. Code quality

| ID | Requirement | Status | Evidence |
| --- | --- | --- | --- |
| F1 | TypeScript strict | VERIFIED | `tsc --noEmit` exit 0, strict + noUnused + noImplicitReturns |
| F2 | Modular separation | IMPLEMENTED | core/lib/components/worker boundaries |
| F3 | Typed API contracts | IMPLEMENTED | Zod shared by client, server, tests |
| F4 | Centralised validation | IMPLEMENTED | One schema module |
| F5 | Consistent error handling | IMPLEMENTED | Typed errors + safe JSON responses |
| F6 | No `any`, no dead code | VERIFIED | ESLint `no-explicit-any`; lint zero warnings |
| F7 | Lint clean | VERIFIED | `eslint . --max-warnings=0` exit 0 |
| F8 | Production build | VERIFIED | `npm run build` exit 0 |
| F9 | Documentation accurate | IMPLEMENTED | This matrix + linked reports |
| F10 | CI pipeline committed | NOT IMPLEMENTED | No CI config; `npm run verify` is the gate |

## Deployment

| ID | Requirement | Status | Evidence |
| --- | --- | --- | --- |
| G1 | Deployed application | VERIFIED | https://sahaayai-4sbg99-preview.freebuff.site (published preview) |
| G2 | Deployed API works | VERIFIED | `GET /api/health` 200, `POST /api/analyze` 200 with 8,194-byte analysis |
| G3 | Deployed security headers | VERIFIED | CSP, X-Frame-Options, nosniff, Referrer-Policy on HTML; `no-store` on API |
| G4 | Deployed origin rejection | VERIFIED | Foreign `Origin` -> 403 |
| G5 | Production environment | NOT PUBLISHED | Only preview was published |
