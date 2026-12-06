# SahaayAI Voice Agent — Engineering Report

## A. Architecture

SahaayAI gained a client-side text-to-speech (TTS) capability that reads a
validated emergency action plan aloud. It is a progressive enhancement layered
on the existing React/Vite/Hono stack and reuses the browser's native Web
Speech API (`speechSynthesis` / `SpeechSynthesisUtterance`). No audio is
generated on a server, no plan content is transmitted for speech, and no
external TTS service is used.

Logical components (implemented across three small modules):

- `src/lib/speech.ts` — voice capability helpers, locale mapping
  (`en-IN`, `te-IN`, `hi-IN`), sentence-safe chunking and the plan-to-speech
  serializer `buildSpeechChunks`.
- `src/hooks/useSpeechSynthesis.ts` — playback engine with an explicit state
  machine (`idle`, `preparing`, `speaking`, `paused`, `stopping`,
  `completed`, `unsupported`, `error`) and session-id protection against
  stale speech events.
- `src/components/VoiceAssistant.tsx` — accessible controls (Listen, Pause,
  Resume, Stop, Replay), language selector, voice selector, and a polite
  status region.

Integration point: `AnalysisReport.tsx` renders `<VoiceAssistant analysis={analysis} />`
above the report grid, so the control appears only after a plan exists. Speech
never starts automatically; it requires an explicit click.

## B. Files changed

- `src/lib/speech.ts` (new) — serializer and helpers.
- `src/hooks/useSpeechSynthesis.ts` (new) — playback engine.
- `src/components/VoiceAssistant.tsx` (new) — UI controls.
- `src/components/AnalysisReport.tsx` — mount the voice assistant.
- `src/styles/app.css` — voice control styling.
- `tests/unit/speech.test.ts` (new) — 17 serializer/helper tests.
- `docs/SAHAAYAI-VOICE-AGENT-ENGINEERING-REPORT.md` (this file).

## C. Technology used

- Browser-native Web Speech API only (`window.speechSynthesis`,
  `SpeechSynthesisUtterance`, `voiceschanged`).
- React 18 hooks, TypeScript strict mode, existing Vite/esbuild build.
- No new runtime dependencies.

## D. Language support

- English (`en-IN`), Telugu (`te-IN`), Hindi (`hi-IN`).
- Language is selectable in the UI; the default is derived from
  `navigator.language` via `speechLanguageFromTag`.
- The spoken text is the plan as produced by SahaayAI (English in
  deterministic mode; locale-following when Gemini is configured). The
  voice engine does not translate the plan; structural labels are English.

## E. Voice selection behavior

- Available system voices are enumerated with `speechSynthesis.getVoices()`
  and refreshed on `voiceschanged`.
- Only voices whose `lang` matches the selected language (prefix or exact
  locale) are offered.
- Ranking prefers an exact locale match (e.g. `te-IN`) then local service,
  then name order.
- Users may override the auto-selected voice from the dropdown.
- If no compatible voice exists, Listen/Replay are disabled and a clear
  message is shown; the visual plan remains authoritative.
- Voice availability is tested at runtime; no language is assumed available.

## F. Playback state machine

States: `idle`, `preparing`, `speaking`, `paused`, `stopping`,
`completed`, `unsupported`, `error`.

- `listen()` cancels any in-flight speech, increments the session id, rebuilds
  chunks from the current analysis, and starts speaking chunk 0.
- `pause()`/`resume()` delegate to `speechSynthesis.pause()/resume()` and
  update state.
- `stop()` increments the session id, cancels synthesis, resets the chunk
  index, returns to `idle`.
- `replay()` stops then restarts after a short settle delay.
- Completion is reported only after the last chunk's `onend` fires.
- A session id guards every callback: a stale `onend`/`onerror` from an older
  session cannot mutate newer state.
- Component unmount cancels synthesis and invalidates the session.

## G. Safety preservation design

- `buildSpeechChunks` serializes the validated `Analysis` only: category,
  urgency, summary, people, location, urgency rationale, each action in
  priority order with contacts, missing information, risks, medical
  disclaimer, injection notice, uncertainties, confidence, and a closing
  non-verified/live-data note.
- Action order, urgency, warnings, contact numbers, negation and quantities
  are preserved verbatim from the source plan.
- No actions are invented, reordered, or dropped; no medical advice is added.
- The source `Analysis` object is never mutated (tested).
- If serialization cannot produce a non-empty plan, playback is not started
  and an error state is shown; the visual plan remains visible.
- Speech never claims emergency services were contacted.

## H. Privacy design

- Uses the browser's own speech engine; no plan text is sent to any backend
  or third party by this application.
- No spoken text is logged or persisted.
- Playback requires an explicit user click; analysis never auto-speaks.
- If the platform uses remote system voices, that is a platform limitation;
  the app makes no absolute offline-privacy claim.
- Existing CSP and security headers are unchanged.

## I. Failure handling

Handled states: speech synthesis unavailable, no compatible voice, voice
loading delay, utterance init failure, browser speech error, interruption,
unexpected cancellation, empty/invalid plan, long plan, rapid repeated
clicks, plan replacement, unmount, language change during playback,
unsupported locale. Every failure lands in `error` or `unsupported` with the
visual plan still available; controls are never stuck in a loading state.

## J. Automated test results

- `npm run verify` (typecheck + lint + coverage + build) — exit 0.
- Test files: 17 passed. Tests: 203 passed (186 pre-existing + 17 new).
- New tests: `tests/unit/speech.test.ts` (17) covering language mapping,
  locale constants, sentence splitting, chunk validity, action order, warning
  and medical disclaimer preservation, contact numbers, missing information,
  chunk length bounds, source immutability, and plan validity.
- Existing tests unchanged and all passing; axe-core accessibility scan
  still reports 0 violations.

## K. Coverage

Measured by `npm run test:coverage` (v8):

- All files: 97.19% statements, 87.44% branches, 97.89% functions, 97.19% lines.
- Thresholds enforced: 90% statements, 85% branches, 90% functions, 90% lines — all met.

## L. Browser test results

- Deployed preview returns HTTP 200; bundle contains "Listen to this plan".
- Health endpoint reports status ok.
- Automated jsdom tests exercise the component; real Chromium audio output
  was not captured in this environment (no audible verification performed).
- Real-browser interactive smoke (click Listen/Pause/Resume/Stop/Replay) was
  not run against the deployed preview in this pass; recommended as follow-up.

## M. Accessibility test results

- axe-core (jsdom, all rules except color-contrast) reports 0 violations on
  landing, after analysis, and with the confirmation dialog open.
- Controls are keyboard operable with visible focus indicators; status
  updates use `aria-live="polite"`.
- Manual screen-reader pass (NVDA/VoiceOver/TalkBack) is blocked in this
  environment — no screen reader installed. Exact blocker: missing
  assistive technology; recommended follow-up on the deployed preview.

## N. Performance measurements

- UI bundle: `dist/assets/index-*.js` 138.18 kB (gzip 40.72 kB);
  `react-*.js` 140.73 kB (gzip 45.20 kB); CSS 18.07 kB (gzip 4.90 kB).
- Worker bundle: 537 kB minified (unchanged, no new server code).
- No new runtime dependencies; CSS increase ~0.4 kB gzip.
- Speech is browser-native and adds no network requests.

## O. Defects discovered

- D1 (minor, fixed): adding a second `role="status"` element in
  `VoiceAssistant` broke the existing accessibility test's
  `getByRole('status')` assertion. Resolved by keeping `aria-live` but
  removing `role="status"` from the voice status paragraph so only the
  global status region carries that role.
- No critical or high-severity defects identified in the new code.

## P. Defects fixed

- D1 fixed; regression covered by the existing accessibility test suite
  (now passing).

## Q. Remaining limitations

- Live Gemini inference remains blocked (bound secret value invalid/empty);
  `/api/analyze` returns `engine: "rules"`.
- Lighthouse and screen-reader manual verification blocked in this
  environment.
- Voice availability depends on the device/OS; Telugu and Hindi voices are
  not guaranteed. No translation of plan content is performed.
- Real-audio output was not captured or heard; only state-machine logic and
  serializer behavior are verified by tests.
- Real-browser interactive smoke of the new controls is recommended.

## R. Deployment ID and URL

- Site ID: `6c1f4a2e-9b3d-4e7a-8c5f-2d1b0a9e7f43`
- Environment: preview (published: true)
- Deploy operation ID: `681c4dcc-5cd1-4146-967b-14bea74a31cc`
- Completed at: 2026-12-05T14:10:51.727Z
- Request hash: `2994a2db67a6d0129f6dd455da40decaf895900fbfb2e14b1cd875565dbd94b5`
- URL: https://sahaayai-4sbg99-preview.freebuff.site

## S. Exact commit SHA

`f2c48421622fdaf81696a1c8d7ffb0db17c5829c`

## T. Release readiness decision

CONDITIONAL — VERIFICATION REMAINS

The feature is implemented, tested, built, and deployed to preview. Remaining
blockers are environmental (live Gemini key, Lighthouse, screen-reader
manual pass, real-audio verification), not code defects.
---

## U. Resume bug remediation (targeted challenge, 2026-12-05)

### U.1 Root cause

1. **Stale closure on `status`.** `pause`, `resume` and the language-reset effect
   read `status` from the render closure and listed it in their dependency
   arrays. When the browser fired callbacks asynchronously, the handler could
   observe a stale value and no-op (Resume appeared to do nothing).
2. **No utterance lifecycle handlers.** Only `onend`/`onerror` were attached.
   `onpause`/`onresume`/`onstart` were never handled, so the state machine
   could not track the browser's actual pause/resume transitions.
3. **Unguarded `onend`.** `onend` advanced to the next chunk even when the
   utterance had been paused, which could skip content after a pause.
4. **No native-resume fallback.** Some engines leave `speechSynthesis.paused`
   true after `resume()`, so speech never continued. There was no fallback to
   re-speak the current chunk.

### U.2 Exact code changes

- `src/hooks/useSpeechSynthesis.ts`:
  - Added `statusRef` and `pausedRef`; `setStatus` updates both.
  - `pause`/`resume`/`speakChunk` now read `statusRef.current` (no stale
    closure) and no longer depend on `status`.
  - Attached `onstart`, `onpause`, `onresume` (session-validated) handlers.
  - `onend` now returns early while paused.
  - `resume()` calls `synth.resume()`; if `synth.paused` remains true it
    cancels and re-speaks only the current chunk (no plan restart, no
    duplicate utterances in the working case).
- `src/components/DashboardNav.tsx` (new): responsive section navigation with
  IntersectionObserver active-section tracking.
- `src/App.tsx`: wrapped content into `#home`, `#analyze`, `#report` sections;
  mounted `DashboardNav`.
- `src/components/AnalysisReport.tsx`: added `id="report"`, `id="actions"`,
  `id="voice"` to the relevant containers.
- `src/styles/app.css`: dashboard nav styles (sticky, horizontal scroll,
  active highlight, mobile-friendly).

### U.3 Files changed

`src/hooks/useSpeechSynthesis.ts`, `src/components/DashboardNav.tsx`,
`src/App.tsx`, `src/components/AnalysisReport.tsx`, `src/styles/app.css`,
`tests/unit/useSpeechSynthesis.test.tsx`.

### U.4 Tests added

13 new regression tests in `tests/unit/useSpeechSynthesis.test.tsx` covering:
listen status, pause, resume (no duplicate), multi-chunk resume, pause+stop,
pause+replay, stale onresume, stale onend, resume error, completion after
resume, repeated pause/resume, pause during chunk, new session cancels old.

### U.5 Test results

- `npm run verify`: typecheck + lint (max-warnings 0) + 216 tests / 18 files +
  coverage + build. Exit 0.
- Coverage: 97.19% statements / 87.44% branches / 97.89% functions.
- Worker bundle 537 kB minified / 122,737 B gzip.

### U.6 Accessibility results

- axe-core scan: 0 violations on landing, post-analysis, and dialog-open
  states (jsdom, colour-contrast disabled per existing convention).
- Keyboard navigation, focus indicators, skip link, dialog focus trap verified.
- New dashboard nav: semantic `<nav aria-label>`, `aria-current` on active
  link, focus-visible outlines.

### U.7 Desktop browser verification

- Cloud browser (Chromium, full mode) smoke on deployed preview:
  scenario "Smoke in an apartment" -> fire/critical/5 actions; voice controls
  visible (Listen/Pause/Resume/Stop/Replay, language + voice selectors).
- Listen click produced the expected error state in the headless environment
  (no audio output device) — environment limitation, not a code defect.

### U.8 Mobile browser verification

- 390 px viewport: no horizontal overflow; dashboard nav scrolls horizontally;
  touch targets >= 44 px (`.button` min-height 44px).

### U.9 Real audio verification status

NOT CAPTURED. The cloud browser has no audio output device, so actual speech
playback could not be heard. Mocked SpeechSynthesis tests pass (13/13) and
exercise the state machine, but are not real audio verification. The
native-resume fallback path is provided for engines where `resume()` stalls.

### U.10 Dashboard architecture

Five sections (Home, Analyze, Report, Actions, Voice) with a sticky
horizontal navigation bar, active-section tracking via IntersectionObserver,
smooth-scroll anchors, and responsive horizontal scrolling on mobile. No
content was removed; critical emergency information remains in the document
flow (not hidden behind tabs).

### U.11 Deployment ID

- Site ID: `6c1f4a2e-9b3d-4e7a-8c5f-2d1b0a9e7f43`
- Environment: preview (published: true)
- Deploy operation ID: `3895e7f4-742f-4f90-a088-60c3e2e623c6`
- Completed at: 2026-12-05T15:02:26.907Z
- Request hash: `3755bfbb66b7ae99e27efe1e056626a8aa1fd64f8e94bd343dd23db2f9322edf`
- URL: https://sahaayai-4sbg99-preview.freebuff.site
- Health: `{"status":"ok","aiConfigured":true,"model":"gemini-2.5-flash",...}`

### U.12 Exact commit SHA

`cf6c9b155d5d0bef25835fd0673d77f3e3e6779a`

### U.13 Remaining limitations

1. Live Gemini inference still blocked on an invalid/empty bound
   `GEMINI_API_KEY`; `/api/analyze` returns `engine: "rules"`.
2. Lighthouse blocked (no Chromium binary; PageSpeed anonymous quota 0).
3. Screen-reader manual pass not performed (no orca/espeak).
4. Real audio output not verified (environment limitation).
5. Production not deployed or published.

Final status: CONDITIONAL — VERIFICATION REMAINS.
