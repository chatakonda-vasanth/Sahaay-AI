# SahaayAI

**From a messy real-world situation to a structured, evidence-labelled, human-confirmed next step.**

SahaayAI is a multimodal intent-to-action assistant built for the PromptWars x UDTech India
challenge. It takes rushed, incomplete, real-world input - typed text, browser dictation, a photo -
and produces a validated plan: what the situation appears to be, how urgent it is, what is missing,
what to do first, and which parts are **not** verified.

- Live preview (published): **https://sahaayai-4sbg99-preview.freebuff.site**
- Production environment (not published): https://sahaayai-4sbg99.freebuff.site

> Gemini interpretation is enabled by setting `GEMINI_API_KEY` in Sites -> Secrets and redeploying.
> Without a key the app runs the deterministic safety analyzer and says so in the UI. Every
> validation and safety rule is identical in both modes.

---

## Why this is not a chatbot

The model is one component. Deterministic code decides what the model is allowed to say and what
happens next.

| Invariant | Enforced by | Tested by |
| --- | --- | --- |
| Model output must match a fixed JSON contract | `src/core/schema.ts` (`aiAnalysisSchema`) | `tests/unit/prompt-schema.test.ts`, `tests/unit/analysis.test.ts` |
| Model may only choose action ids from an allowlist | `src/core/actions.ts`, `validateAiAnalysis` | `tests/unit/actions.test.ts`, `tests/unit/analysis.test.ts` |
| Model may never supply a phone number | contacts resolved from `src/core/contacts.ts` | `tests/unit/analysis.test.ts`, `tests/unit/contacts.test.ts` |
| Model may never lower urgency below the wording-based floor | `validateAiAnalysis` + `higherUrgency` | `tests/unit/analysis.test.ts` |
| Model may not claim a precise location the input did not contain | `location-precision` check | `tests/unit/analysis.test.ts` |
| Model may not be more confident than the evidence allows | confidence cap (`baseline + 0.15`, max 0.92) | `tests/unit/evidence-confidence.test.ts` |
| No action with an external effect happens without confirmation | action catalogue + `ConfirmDialog` | `tests/unit/actions.test.ts`, `tests/component/app.test.tsx` |
| Nothing executes automatically | `safety.actionsTakenAutomatically: false`, schema literal | `tests/unit/analysis.test.ts` |
| Live data is never invented | evidence item `live-unavailable` on every result | `tests/unit/evidence-confidence.test.ts` |

---

## 30-second evaluation path

1. Open the live URL. The hero states the product, the boundary and the three input modes.
2. Pick **"Flooded road, older relative"**. The real pipeline runs - no canned response.
3. Check the result: urgency **Critical**, confidence **Medium**, an action list, the missing
   information, risks, and evidence chips that say **Not verified** / **Live data unavailable**.
4. Press **Show calling options** on "Call the single emergency number". Nothing appears until you
   confirm. Confirm -> a `tel:112` link appears. Cancel/Escape -> nothing is revealed.
5. Press **Copy the whole plan** to get the plain-text handover, then read the "Known limitations"
   section at the bottom of the page.

Then try **"Forwarded dam message"** (verification instead of evacuation) and **"Vague request for
help"** (clarification workflow on thin input).

---

## How it works

```
text / dictation / photo
        |
        v
normalise + length cap + control-character strip + prompt-injection screen   src/core/text.ts
        |
        v
deterministic signal scan (hazard, urgency, vulnerability, ambiguity)        src/core/signals.ts
        |
        v
deterministic baseline: category, urgency floor, risks, questions, actions   src/core/rules-engine.ts
        |
        +--> Gemini (optional, schema-constrained, 20 s timeout)             worker/gemini.ts
        |         |
        |         v
        |    validate: schema, action allowlist, urgency floor, location     src/core/validation.ts
        |    precision, confidence cap, medical safety
        |         |
        |         v
        |    merge with the deterministic baseline + assemble                 src/core/analysis.ts
        v
allowlisted action materialisation + directory contacts + evidence labels    src/core/actions.ts, evidence.ts
        |
        v
schema-validated Analysis  ->  UI  ->  explicit confirmation  ->  user acts
```

Without a model key the pipeline runs exactly the same, minus the Gemini step, and the result is
labelled `engine: "rules"` with a note explaining it. The deterministic engine is fully unit tested
and is the safety floor for model output.

### The six scenarios shipped as inputs

`src/core/demo-scenarios.ts` contains inputs only: flood + older relative, apartment fire,
night road accident, forwarded dam claim, elderly medicine confusion, vague request. Each exercises
a different branch of the engine. There are no stored outputs anywhere.

---

## Stack

- **Front end:** React 18 + TypeScript, Vite 5. No UI framework, no runtime CSS-in-JS, system fonts.
- **API:** Hono 4, the same app mounted in a Node server for local preview and exported as a
  Workers-compatible ES module for deployment.
- **Validation:** Zod 4 schemas shared by browser, server and tests.
- **AI:** Gemini `generateContent` with `responseMimeType: application/json` and a bounded
  `responseSchema`. Raw `fetch`, no SDK, so the Worker bundle stays small and portable.
- **Tests:** Vitest + Testing Library + axe-core.

## Quick start

```bash
npm install
cp .env.example .env        # optional: add GEMINI_API_KEY
npm run dev                 # builds the UI and serves dist + API on http://localhost:3000
```

Other commands:

```bash
npm run typecheck     # tsc --noEmit, strict
npm run lint          # eslint, zero warnings allowed
npm test              # 244 tests, 21 files
npm run test:coverage # coverage with enforced thresholds
npm run build         # typecheck + UI build + worker bundle
npm run verify        # typecheck + lint + coverage + build
```

Environment variables (server-side only):

| Name | Required | Meaning |
| --- | --- | --- |
| `GEMINI_API_KEY` | no | Enables Gemini interpretation. Without it the deterministic analyzer is used and labelled. |
| `GEMINI_MODEL` | no | Defaults to `gemini-2.5-flash`. |
| `ALLOWED_ORIGINS` | no | Comma-separated extra browser origins for cross-origin use. Same-origin always allowed. |
| `ENVIRONMENT` | no | `production` enables HSTS and disables any verbose detail. |

Never commit a key. The browser bundle has no reference to `GEMINI_API_KEY` (checked in CI-style
verification and in `docs/SECURITY-AUDIT.md`).

## API

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | `{ status, aiConfigured, model, directoryRegion, promptVersion, timestamp }` |
| `POST` | `/api/analyze` | `{ text, transcript?, inputMode?, image?, locale? }` -> `{ analysis, engine, notices }` |
| `OPTIONS` | `/api/analyze` | Preflight for allowlisted cross-origin use |

Limits: 4,000 characters of analysed text (longer input is truncated and reported), 3 MB decoded
image, 4.5 MB request body, 20 analyses per minute per hashed client address per server instance.
Errors are JSON: `{ error: { code, message, fieldErrors? } }` and never echo the description.

## Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) - modules, data flow, contracts, failure modes
- [SECURITY.md](SECURITY.md) - controls, AI security, secrets, privacy, accepted risks
- [TESTING.md](TESTING.md) - test inventory, measured coverage, what is not tested
- [docs/THREAT-MODEL.md](docs/THREAT-MODEL.md) - assets, trust boundaries, threats, residual risk
- [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md) - WCAG 2.2 AA checklist and axe results
- [docs/PERFORMANCE.md](docs/PERFORMANCE.md) - measured bundle sizes and API latency
- [docs/REQUIREMENT-TRACEABILITY.md](docs/REQUIREMENT-TRACEABILITY.md) - requirement -> code -> test -> status
- [docs/SCORECARD.md](docs/SCORECARD.md) - six-pillar self-assessment with evidence and weaknesses
- [docs/KNOWN-LIMITATIONS.md](docs/KNOWN-LIMITATIONS.md) - what this deliberately does not do

## Status vocabulary used in these docs

`IMPLEMENTED` - code exists on the real request path.
`TESTED` - an automated test exercises the behaviour.
`VERIFIED` - exercised against the running application (local or deployed).
`MEASURED` - a number was produced by a command, with the command named.
`NOT IMPLEMENTED` / `BLOCKED` - explicitly not done, with the reason.

## Known limitations (summary)

- No live weather, traffic, water-level or official alert feed. Every result says so.
- Emergency numbers are a static India directory (112, 108, 100, 101, 1078, 1098). Verify locally.
- Not a medical device: no diagnosis, no dosage advice, clinician routing only.
- Rate limiting is per server instance (in-memory), not global.
- Deterministic mode reads wording, not meaning; its confidence ceiling is 0.74.
- Photo interpretation requires Gemini; deterministic mode does not read images and says so.

Built for PromptWars x UDTech India. No accounts, no database, no analysis history.
