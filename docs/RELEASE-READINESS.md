# SahaayAI Release Readiness — Round 3

Date: 2026-12-05
Scope: independent inspection of the working tree, live preview, and source. No rebuild.

## Verdict

The preview is deployed, published, and byte-matched to the tested build. All
automated checks pass. Real Chromium verification was completed with zero axe
violations. Live Gemini inference remains **BLOCKED** because no API key exists
in this environment; that is the only pillar that cannot be marked verified.

## Source control

| Item | Value |
| --- | --- |
| Branch | `freebuff/984a6f0b15bd1f1c8a04b96e` |
| Baseline release commit | `d77f8e3` (full audited tree, 77 files) |
| Readiness remediation commit | `11e116a` (`.env` loading, merged fire floor, regression test) |
| Secrets committed | None. `.env` is ignored; only `.env.example` is tracked. |
| Working tree | Clean apart from ignored build output and `artifacts/` screenshots. |

Two defects were found and fixed in this round:

1. `dev/server.ts` read `process.env` but nothing loaded `.env`, although
   `.env.example` documents copying it for local development. A locally
   configured `GEMINI_API_KEY` was silently ignored. The dev server now calls
   `process.loadEnvFile()` and tolerates a missing file.
2. The deterministic fire floor (`fire` urgency never below `high`) was applied
   only to the wording baseline. A model that recognised fire from an image
   while the text had no fire cue could return `low`. The floor is now re-applied
   to the merged category inside `validateAiAnalysis`, with a regression test.

## Deployment correspondence

| Check | Result |
| --- | --- |
| Preview URL | https://sahaayai-4sbg99-preview.freebuff.site (published) |
| Deployment receipt | `deploy-preview-20261205-06`, succeeded 2026-12-05T12:23:51Z |
| Request hash | `13d4ee470617c0ebcd6b115a289b5762c89bf14052b75139d4c582d7d35a130f` |
| `index.html` | SHA-256 identical to local `dist/index.html` |
| `/assets/index-2LiE4lx1.js` | SHA-256 identical to local build |
| `/assets/react-ppAWL3zK.js` | SHA-256 identical to local build |
| `/assets/style-BWeQkZRF.css` | SHA-256 identical to local build |
| Worker | deployed from the same `dist-worker/index.js` build; `/api/health` returns `promptVersion: sahaayai-analysis-v1` |
| Production | Not published. Preview only. |

## Automated tests

`npm run verify` (typecheck → lint `--max-warnings=0` → coverage → build) exited 0.

| Metric | Value |
| --- | --- |
| Test files | 16 passed |
| Tests | 186 passed, 0 failed |
| Statements | 97.55% |
| Branches | 87.22% |
| Functions | 97.77% |
| Lines | 97.55% |
| JS gzip | 38.33 kB + 45.20 kB |
| CSS gzip | 4.82 kB |
| Worker | 537 kB minified, 122,737 B gzip |

## Browser verification (real Chromium, cloud browser)

The platform cloud browser was used against the deployed preview. This is a
real browser, not jsdom.

| Check | Result |
| --- | --- |
| axe-core WCAG 2.0/2.1/2.2 A+AA + best practice | 0 violations, 42 rule passes |
| Colour-contrast incompletes | 27 nodes; manually computed against resolved backgrounds, all ≥ 10:1 except the dark-on-teal logo glyph (≈ 9.7:1, `aria-hidden`, decorative) |
| CSP enforcement | Inline script injection rejected by `script-src 'self'` (observed, not assumed) |
| Console / page errors | None |
| Desktop journey | Scenario → analyse → 200, fire/critical, 5 actions |
| Mobile (390 px) | No horizontal overflow; result renders |
| Photo path | Real PNG through the file input → 200, `input.kind = text+image`, `hasImage = true` |
| Confirmation dialog | Opens, focus lands inside on Cancel, Escape closes |
| Screenshots | `artifacts/preview-home.png`, `preview-result-viewport.png`, `preview-mobile-result.png` (ignored by Git) |

## Live Gemini status

**BLOCKED.** `GEMINI_API_KEY` is not present in this environment and the
`preview` environment has zero customer variables configured. `/api/health`
reports `aiConfigured: false`, so the deployed app is running deterministic
mode. No live inference was performed and no result is claimed.

What is verified without a key:

- Request construction: `v1beta/:generateContent`, `x-goog-api-key`,
  `responseMimeType`, `responseSchema`, `inlineData`.
- Response validation: bounded Zod schema; unknown action ids dropped;
  `SAFETY` / `PROHIBITED_CONTENT` / `BLOCKLIST` / `RECITATION` → `blocked`;
  `MAX_TOKENS` → `invalid-shape`; empty candidate → `invalid-shape`.
- One bounded retry for 429/5xx inside the deadline; timeouts never retried.
- 20 s deadline enforced with `AbortController`.
- Deterministic fallback for every failure, with a user-facing notice.
- Server-side only key: never read by the browser bundle, never returned by an
  endpoint, no key material in the repository.

## Live security probe (deployed preview)

| Case | Result |
| --- | --- |
| `text/plain` body | 415 |
| Malformed JSON | 400 |
| Wrong JSON shape | 422 |
| Foreign `Origin` | 403 |
| `Origin: null` | 403 |
| `GET /api/analyze` | 405 |
| Missing `/assets/doesnotexist.js` | 404 `text/plain` (never the SPA shell) |
| Unknown client route | 200 SPA shell |
| `<script>` in input | 200, response escaped as `\u003cscript`, zero raw occurrences |
| Prompt-injection text | 200, `injectionAttemptDetected: true`, plan intact, urgency high, 6 actions |
| Key material in responses | 0 matches |

## Six-pillar scorecard

| Pillar | Previous | Now | Evidence for the change |
| --- | --- | --- | --- |
| A. Gemini integration | 89 | 90 | `.env` loader fixed; fire floor applies to merged output; 186 tests; live inference still blocked, so capped. |
| B. Browser validation | 93 | 96 | Real Chromium: axe 0 violations, console clean, desktop + mobile journeys, photo upload, dialog focus/Escape, CSP enforcement observed. |
| C. Security | 89 | 89 | Live probe re-run on the new build: all 11 adversarial cases behaved correctly. No new security defect found or introduced. |
| D. Efficiency | 85 | 85 | Unchanged design; worker +531 B gzip (0.4%). No new claim without measurement. |
| E. Accessibility | 92 | 94 | axe 0 violations in a real browser; 27 incomplete contrast nodes manually computed; focus behaviour verified. No screen-reader pass. |
| F. Code quality | 91 | 93 | Clean two-commit history, `.env` fix, safety-merge fix with regression test, docs; `api.ts` branch coverage gap remains. |

## Remaining limitations

- No live Gemini inference (no key). This is the only unverified pillar.
- No Lighthouse / Core Web Vitals run; scores are not claimed.
- No manual screen-reader pass (VoiceOver/NVDA).
- Rate limiting is in-memory per isolate; it is not a billing control.
- `src/lib/api.ts` branch coverage is 52.94% (network/abort branches).
- Production is not published; only the preview is live.
- Photo understanding depends on Gemini; deterministic mode states that it does
  not interpret image content.

## Exact next actions

1. Add `GEMINI_API_KEY` in Sites → Secrets for the `preview` environment, then
   redeploy with a new `requestId`. Re-run: text scenario, photo scenario,
   malformed model output, forced 429/503, timeout, and a safety-blocked prompt.
2. Set `ENVIRONMENT=production` for the production environment and publish it
   only after the live-model pass.
3. Run Lighthouse in this cloud browser once a key and production environment
   exist, and record real LCP/CLS/INP numbers.
4. Schedule a manual screen-reader pass on the analysis report and dialog.
5. If traffic grows, replace the per-isolate limiter with a shared store.
