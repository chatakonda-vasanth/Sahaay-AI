# Architecture

## Goals that shaped the design

1. **One analysis pipeline, two engines.** The deterministic engine always runs. Gemini is an
   optional enhancement that is validated against it. This makes the app useful without a key,
   testable without a paid request, and safe when a model is wrong.
2. **The model is untrusted.** It returns a narrow JSON object, never free text, never contacts,
   never actions outside a catalogue.
3. **Every claim carries provenance.** Evidence is labelled by kind and verification status.
4. **No state.** No accounts, no database, no stored analyses. The only server memory is a
   per-instance rate-limit counter keyed by a truncated hash of the client address.

## Component map

| Layer | Path | Responsibility |
| --- | --- | --- |
| Contracts | `src/core/schema.ts` | Zod schemas for request, model output, final analysis, health, errors. Single source of truth for types. |
| Input hygiene | `src/core/text.ts` | NFKC normalisation, control-character strip, whitespace collapse, 4,000-char cap, injection screening, PII redaction, coordinate/landmark extraction, id creation. |
| Signals | `src/core/signals.ts` | Hand-written, auditable lexicon. Groups: flood, fire, traffic, public safety, elderly, medical, injury, urgency, ambiguity, vulnerability, claim. One hit per entry. |
| Deterministic engine | `src/core/rules-engine.ts` | Category selection (claim-before-hazard), urgency floor, vulnerable groups, people estimate, missing-information questions, risks, default action ids, baseline confidence. |
| Capabilities | `src/core/actions.ts` | The only actions that can exist. Priority, category applicability, external effect, confirmation requirement, contact ids. |
| Directory | `src/core/contacts.ts` | Static emergency contacts. Model output can reference ids, never numbers. |
| Evidence | `src/core/evidence.ts` | Evidence items for user claims, engine inference, static directory, unavailable live data, model interpretation, photos. Medical disclaimer constant. |
| Confidence | `src/core/confidence.ts` | Blends baseline and model scores, caps at `baseline + 0.15` and 0.92, maps to bands. |
| Validation boundary | `src/core/validation.ts` | Validates model output against the deterministic baseline: schema, action allowlist, urgency floor (including the fire floor), location precision and confidence cap. |
| Merge + assembly | `src/core/analysis.ts` | Merges baseline and validated model fields, materialises allowlisted actions, builds evidence and confidence, assembles and re-parses the final `Analysis`. |
| Prompt | `src/core/prompt.ts` | Short system prompt, fenced user data, Gemini response schema. |
| Browser client | `src/lib/api.ts`, `src/hooks/useAnalysis.ts`, `src/lib/status.ts` | Typed fetch with abort, error-body and response re-validation in the browser, one in-flight analysis at a time, stale-response guard, pure live-region status copy. |
| UI | `src/components/*`, `src/App.tsx` | Accessible form, voice dictation, photo input, analysis report, confirmation dialog, evidence and validation panels. |
| HTTP boundary | `worker/http.ts` | Security headers, CSP, origin policy, image magic-byte validation, hashed client key, fixed-window rate limiter. |
| API | `worker/app.ts` | Hono routes, request caps, validation, rate limiting, error mapping, Gemini call with bounded timeout and safe fallback notices. |
| AI client | `worker/gemini.ts` | `generateContent` fetch, schema-constrained output, 20 s timeout, typed errors, one retry-free fail-safe path. |
| Deployment entry | `worker/index.ts` | API first, then static assets, then SPA fallback; never fallback for asset paths. |
| Preview server | `dev/server.ts` | Same API + built assets on one port. Security middleware applied before routes. |

## Request lifecycle (`POST /api/analyze`)

1. Origin check (same-origin always allowed; other origins must be allowlisted; `null` rejected).
2. `content-type: application/json` required; declared and actual body size <= 4.5 MB.
3. Rate limit: 20 per 60 s per SHA-256(client address) prefix.
4. Zod validation of the request. Failures return `422` with field paths, never the input text.
5. Text assembly (`text` + transcript), normalisation, truncation flag.
6. Image: base64 shape, decoded size <= 3 MB, magic bytes must match the declared MIME type.
7. Deterministic baseline from the normalised text.
8. Gemini call if a key exists: 20 s timeout, JSON response schema, typed errors.
9. `validateAiAnalysis`: schema, action allowlist, urgency floor, location precision, confidence cap.
10. Merge: category, urgency, people, location, risks, questions, action ids (model ids plus a
    deterministic safety net), evidence, uncertainties, confidence.
11. `analysisSchema.parse` on the assembled object - nothing leaves the core unparsed.
12. Response `{ analysis, engine, notices }` with `Cache-Control: no-store`.

Every step after 4 is pure and covered by tests.

## API contract

```ts
POST /api/analyze
{ text: string; transcript?: string; inputMode?: 'text'|'voice'|'image'|'voice+image';
  image?: { mimeType: 'image/jpeg'|'image/png'|'image/webp'; dataBase64: string };
  locale?: string }

200 { analysis: Analysis; engine: 'gemini'|'rules'; notices: string[] }
4xx { error: { code: string; message: string; fieldErrors?: string[] } }
```

`Analysis` includes: input metadata, intent, situation, urgency + rationale + timeframe, people,
location + confidence, up to 4 missing-information questions, up to 5 risks, up to 6 actions (each
with contacts, priority, rationale, confirmation flag), up to 8 evidence items, uncertainties,
confidence (score, band, drivers, limitations), safety flags and provenance
(`engine`, `model`, `promptVersion`, `generatedAt`, `durationMs`) and validation
(`schemaValid`, `repairedFields`, `checks`).

## Failure behaviour

| Failure | Behaviour |
| --- | --- |
| Gemini timeout / 429 / 5xx / bad JSON / schema mismatch | 200 with deterministic analysis, one safe notice. The upstream message is never surfaced. |
| Gemini returns an action outside the catalogue | Action dropped, `repairedFields` records it, allowlist check passes. |
| Gemini returns an over-confident score | Clamped to `min(0.92, baseline + 0.15)`, recorded. |
| Gemini returns a precise location with no coordinates in input | Downgraded to `inferred`, recorded. |
| No API key | Deterministic analysis, notice explains it, UI chip says "Deterministic analyzer only". |
| Invalid image | `415` (`IMAGE_TYPE`) or `413` (`IMAGE_SIZE`) before any model call. |
| Unknown API route | JSON `404`. Wrong method on `/api/analyze` -> `405`. |

## Module boundaries

- `src/core/*` has no DOM, React, Node or network imports. It is usable in the browser, the Worker
  and tests, and is where all business logic lives.
- `worker/*` owns HTTP, secrets and the outbound model call. It imports the core, never the reverse.
- `src/components/*` never constructs an action, contact or evidence item; it only renders the
  validated response.
- `src/lib/api.ts` re-validates the server response with the same schema the server used, so a
  compromised or buggy server cannot push an unexpected shape into the UI.

## Extension points

- **More regions:** `src/core/contacts.ts` is a single table; the region label flows into evidence
  and the safety object automatically.
- **Real official feeds:** add an evidence kind with `status: 'live'` and a `checkedAt` the UI
  already renders; the honesty rules require the source label and retrieval time.
- **Model providers:** implement `GeminiInvoker` (`worker/gemini.ts`) and pass it to
  `createApiApp({ gemini })`. Validation and safety are provider-agnostic.
- **Distributed rate limiting:** replace `RateLimiter` with a Durable Object or KV-backed limiter;
  the API surface is `check(key) -> { allowed, remaining, retryAfterSeconds }`.
