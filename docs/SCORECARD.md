# Six-pillar self-assessment

This is the agent's own audit, not an external judge's score. Every claim is tied to a command, a
test or a live probe recorded in this repository. Anything unmeasured is reported as unmeasured.

Round 2 (2026-12-05) re-audited the running system, found five defects and one reliability gap, fixed
all six, added eight regression tests, redeployed twice and re-verified against the live URL.

## Scores

| Pillar | Round 1 | Round 2 | Change | Why |
| --- | --- | --- | --- | --- |
| A. Problem-statement alignment | 88 | **89** | +1 | Active fire can no longer be rated below `high`; all six demo paths verified through the deployed API |
| B. Security | 91 | **93** | +2 | JSON script-breakout class eliminated; missing assets now 404; 35-check adversarial probe against the live host |
| C. Testing | 87 | **89** | +2 | 185 tests in 16 files, 87.18% branch coverage, live-deployment probes; still no browser E2E |
| D. Efficiency | 84 | **85** | +1 | Re-measured (median 2.9 ms, p90 6.0 ms local); one dead engine call removed; no Lighthouse still |
| E. Accessibility | 90 | **92** | +2 | Focus is no longer lost after confirming; error message programmatically associated; correct dialog semantics |
| F. Code quality | 90 | **91** | +1 | Dead code removed, JSON hardening centralised in one boundary, docs kept in step with code |

Weakest pillar remains **D (Efficiency)** — not because the app is slow, but because the strongest
remaining gap is missing browser-based measurement rather than a code deficiency.

## What changed in round 2

| # | Severity | Finding | Fix | Verification |
| --- | --- | --- | --- | --- |
| F12 | High | A request naming a missing file (`/missing.js`) returned the SPA shell with `200 text/html` | Worker (and dev server) now return `404 text/plain` for any missing asset path, while real `.html` files and client routes still resolve | Two new worker-entry tests; live `missing.js -> 404`, `/analysis/1 -> 200 text/html` |
| F13 | Medium | JSON responses carried literal `</script>`, `<!--`, `&` sequences — a script-context breakout class | `hardenJson` escapes `< > &` and U+2028/2029 at the API boundary; `JSON.parse` output is unchanged | 4 new hardening tests; live body shows `\u003c` and no literal `</script>` |
| F14 | Medium (safety) | "The kitchen is on fire." rated **moderate** | Fire floor: a fire reading is never below `high`; flood deliberately stays `moderate` | Rules-engine unit tests; live API returns `fire / high` |
| F15 | Low (a11y) | Confirming a gated action unmounted the button that opened the dialog, so focus fell to `<body>` | Revealed options are focusable and receive focus after confirmation | Component test asserts `toHaveFocus()` |
| F16 | Low (a11y) | Gate button declared `aria-expanded="false"` although it opens a modal; validation text was not associated with the field | `aria-haspopup="dialog"`; alert id added to the textarea's `aria-describedby`; `aria-invalid` reflects the message | Component test asserts both attributes |
| F17 | Reliability | A transient Gemini 429/503 dropped straight to the deterministic engine | One bounded retry inside the same deadline; timeouts are never retried; `SAFETY`/`MAX_TOKENS` finish reasons are classified | 5 new Gemini tests (retry success, retry exhausted, no retry on timeout, no retry without budget, safety stop) |

## A. Problem-statement alignment — 89

**Evidence**
- The challenge path is real code: normalise → signals → deterministic baseline → optional Gemini →
  validation → allowlisted actions → confirmation.
- Six scenarios exercise six different branches, and all six were executed against the **deployed**
  API on 2026-12-05:

  | Scenario | Category | Urgency | Actions | Confirmation |
  | --- | --- | --- | --- | --- |
  | flood-relative | flood | critical | 6 | required |
  | apartment-fire | fire | critical | 5 | required |
  | night-accident | traffic | high | 6 | required |
  | dam-rumour | public-safety | moderate | 5 | required |
  | medicine-confusion | medical-info | moderate | 5 | required |
  | ambiguous-help | other | high | 5 | required |

- Evidence, uncertainty, missing information and confidence are schema fields, not prose.
- Medical content routes to a clinician, never a dose; `medicalDisclaimer` is rendered when relevant.
- Every external-effect action is confirmation-gated; `actionsTakenAutomatically` is a literal `false`.
- Fire is now floored at `high`, so a one-line emergency cannot be under-triaged.

**Weaknesses**
- No live weather/traffic/alert feed: the "verified" half of the promise is source labelling only.
- The deployment runs deterministic mode; the Gemini path is exercised against a stub only.
- Single turn: clarifying answers are not consumed.

**Next step to 95:** one authoritative live source with a real `checkedAt`; a second turn that
consumes answers; a labelled live-model evaluation set with published agreement rates.

## B. Security — 93

**Evidence**
- Input: JSON-only, 4.5 MB body cap, 4 k text cap, 3 MB image cap, magic-byte **and** declared-type
  match, Zod bounds, control-character strip, NFKC.
- Output: React escaping, strict CSP (no inline script, no remote origin, `object-src 'none'`,
  `frame-ancestors 'none'`), no `dangerouslySetInnerHTML`, JSON breakout escaping.
- AI: fenced user data, injection families, schema + action allowlist + urgency floor + location
  precision + confidence cap; contacts only from the static directory.
- Border: origin allowlist (`Origin: null` rejected), 20/min hashed-key limiter, `no-store`,
  `noindex`, typed error codes, no internals echoed.
- Secrets: server-only env, 0 references in the client bundle, key never in a response, `npm audit`
  0 production vulnerabilities.
- **Adversarial probe against the live host (35 checks, 33 in round 1):** content-type enforcement,
  malformed JSON, foreign origin, `Origin: null`, 4.6 MB body, MIME spoof (JPEG bytes declared PNG),
  non-image bytes declared PNG, method enforcement, unknown endpoint, wrong shape, too-short text,
  injection prompt, XSS payload, rate-limit burst, SPA fallback, CSP presence, missing-asset status,
  key-leak scan.
- The 13 checks that failed or were absent in round 1 now pass.

**Weaknesses**
- CSP still allows `'unsafe-inline'` for styles (CSS variables set inline).
- Rate limiting is per instance; a distributed attacker can exceed 20/min.
- No authentication — acceptable only while there is no stored user data.

**Next step to 95:** nonce/class-based styles, a Durable Object limiter, content-free audit logging.

## C. Testing — 89

**Evidence**
- **185 tests in 16 files.** `npm run verify` exit 0 (typecheck → lint → coverage → build).
- Coverage: **97.54% statements, 87.18% branches, 97.77% functions, 97.54% lines**; thresholds
  enforced at 90/85/90/90.
- New this round: 2 worker-entry tests, 4 hardening tests, 5 Gemini tests, 2 rules-engine tests,
  2 component tests.
- Live deployment exercised outside the test runner: 35-check adversarial probe, six demo scenarios
  through `POST /api/analyze`, HTML/CSP/asset-status checks.
- Defects found by testing and fixed across both rounds: 12 (F1–F8, F12–F16).

**Weaknesses**
- No Playwright/Chromium: no real-browser rendering, no click-through, no visual regression.
- No live Gemini call in CI (no key available here).
- `src/lib/api.ts` branch coverage is 52.94%; network/abort branches remain partly untested.
- No manual screen-reader session.

**Next step to 95:** Playwright + Chromium in CI, a nightly live-model smoke test, cover the client
network-failure branches.

## D. Efficiency — 85

**Evidence (measured this round)**
- Front-end JS **83,248 B gzip** across two immutable chunks (38,191 + 45,057); CSS **4,813 B gzip**;
  no fonts, images, icon library, analytics or third-party scripts.
- Worker bundle **122,206 B gzip** (537 KB minified).
- Deterministic API, 15 warm sequential requests locally: **median 2.9 ms, p90 6.0 ms**.
- Deployed preview samples: 70, 154, 226, 279, 309 ms (TLS + edge + cold start included).
- One in-flight analysis; previous request aborted; stale responses discarded by sequence number.
- Gemini bounded at 20 s, 1,800 output tokens, temperature 0.2, JSON mode; the retry is capped at
  one attempt inside the same deadline, so worst-case latency does not grow.
- A discarded `analyseWithRules` call in the no-key path was removed (it duplicated work the caller
  already performs).

**Weaknesses**
- **No Lighthouse or Core Web Vitals run** — no Chrome/Chromium or Lighthouse binary here.
- Client-side Zod costs ~15 KB gzip; kept deliberately for response re-validation.
- No caching of repeat analyses (privacy), no load test (per-instance limiter).

**Next step to 95:** run Lighthouse against the published URL in a browser-capable environment and
publish the four scores plus LCP/CLS.

## E. Accessibility — 92

**Evidence**
- axe-core 4.10.2: 0 violations on landing page, results and open dialog.
- Keyboard journey verified: skip link, dialog focus trap, Escape, focus restore on cancel, and now
  focus **after confirm** lands on the revealed calling options instead of `<body>`.
- Live regions: one `role="status"` for loading/completion, one `role="alert"` for errors; the alert
  text is now part of the field's `aria-describedby` and `aria-invalid` reflects it.
- Dialog trigger advertises `aria-haspopup="dialog"` instead of a misleading `aria-expanded`.
- Urgency, evidence status and risk severity are text-labelled, never colour-only.
- Contrast audit: lowest measured pair 7.75:1; reduced-motion support; 44 px primary targets.

**Weaknesses**
- Contrast and zoom/reflow are not machine-verified in this environment.
- No NVDA/VoiceOver walkthrough; non-text contrast reviewed, not measured.
- No high-contrast theme beyond forced-colors fallbacks.

**Next step to 95:** Chromium axe + Lighthouse accessibility runs, a manual screen-reader script,
measured focus-ring contrast.

## F. Code quality — 91

**Evidence**
- `tsc --noEmit` clean under `strict`, `noUnusedLocals`, `noImplicitReturns`, `verbatimModuleSyntax`.
- `eslint . --max-warnings=0` clean.
- Core (`src/core`) has no React/DOM/Node imports and is shared by browser, worker and tests.
- One schema module defines every contract; the browser re-validates every API response.
- Four runtime dependencies; lockfile committed; 0 audit vulnerabilities.
- Round 2 removed a dead engine call and centralised response hardening in `worker/http.ts` so the
  escape rule cannot be forgotten on a new route.
- Docs updated alongside code: SECURITY-AUDIT (F12–F17), TESTING, PERFORMANCE, ACCESSIBILITY.

**Weaknesses**
- `AnalysisReport.tsx` (~260 lines) and `rules-engine.ts` (~490 lines) are large.
- No committed CI workflow; `npm run verify` is manual.
- No changelog.

**Next step to 95:** GitHub Actions running `npm run verify`, split the report component, move the
action catalogue and lexicon to reviewed data files.

## Cross-pillar tradeoffs

| Tradeoff | Decision | Why |
| --- | --- | --- |
| Security vs bundle | Re-validate responses in the browser with Zod | A tampered response must not reach the renderer; ~15 KB gzip |
| Honesty vs alignment | Ship without live feeds rather than fake them | Fabricated "live" data would violate the verification requirement |
| Safety vs latency | Fire floored at `high`; flood stays `moderate` | Burns escalate in seconds; a flooded road is often an inconvenience |
| Reliability vs latency | One retry inside the existing deadline | Recovers common 429/503 without a retry storm or a longer worst case |
| Accessibility vs form UX | Submit stays enabled and explains the error | A disabled control explains nothing to a keyboard or screen-reader user |
| Storage vs privacy | No database, no accounts, no history | Nothing to breach; consequences of adding it must include authz |

## Honest bottom line

The safety architecture and the honesty of the output are the strongest parts: every claim carries a
provenance label, model output is bounded by deterministic invariants, and nothing consequential runs
without a human. The weakest part is still performance evidence — the app is fast by construction and
by the numbers measured here, but there is no Lighthouse/Core Web Vitals run and the Gemini path is
verified only against a stub. Both gaps are reported as gaps, not as passes.
