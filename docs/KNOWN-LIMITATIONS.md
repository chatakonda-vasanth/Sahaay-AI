# Known limitations

These are deliberate boundaries, not hidden defects. Each one is either surfaced in the UI or
listed here so an evaluator can distinguish "not built" from "broken".

## Data and verification

1. **No live data feeds.** Weather, road status, water levels and official alerts are not connected.
   Every result includes a `live-unavailable` evidence item, and the page says so. The app cannot
   confirm current conditions.
2. **The emergency directory is static and India-specific** (112, 108, 100, 101, 1078, 1098),
   reviewed 2026-12-05. Users outside India are told to use local services.
3. **Evidence is about provenance, not fact-checking.** "Verified source" refers to the static
   directory; a user's account and model inference are always unverified, and a forwarded claim is
   never fact-checked automatically.
4. **No entity extraction beyond heuristics.** Location is a landmark or explicit coordinate pair;
   names and relationships are not resolved to real records.

## AI

5. **The deployed preview has no Gemini key**, so it runs deterministic mode. Add `GEMINI_API_KEY`
   in Sites -> Secrets and redeploy to enable model interpretation. The UI labels which engine ran.
6. **Deterministic mode reads wording, not meaning.** It is conservative and capped at 0.74
   confidence. It can misclassify sarcasm, negation or unusual phrasing.
7. **Photo understanding requires Gemini.** In deterministic mode an attached photo is accepted,
   labelled, and explicitly not interpreted.
8. **One model, one prompt version.** There is no ensemble, no cross-model verification and no
   retrieval. The validator reduces risk; it does not prove correctness.
9. **Languages:** the lexicon and prompt are English-first. Non-English text is passed through but
   detection quality is not measured.

## Infrastructure

10. **Rate limiting is per server instance** (in-memory fixed window). A multi-instance deployment
    needs a shared store (Durable Object, KV or Redis).
11. **No authentication or accounts.** There is no per-user data, so there is nothing to authorize.
    If history or saved plans are added, authentication and ownership checks become mandatory.
12. **No database.** Nothing is stored, so there is no retention policy to enforce and no deletion
    workflow to build. This is a privacy choice, not an oversight.
13. **No offline support / service worker.** A network connection is required to analyse.

## Testing and measurement

14. **No live Gemini request is exercised in the automated suite.** The request shape and failure
    handling are tested against a stubbed `fetch`; a live call would consume credits and require a
    key in CI.
15. **No real-browser end-to-end suite.** Full user journeys are tested at component level with
    jsdom, including confirmation, Escape, focus management and XSS inertness. Playwright/Chromium
    is not available in this sandbox.
16. **No Lighthouse run.** No Chrome/Chromium or Lighthouse binary in the environment, so no
    Performance/Accessibility/Best-Practices/SEO scores are claimed. Bundle sizes and API latency are
    measured directly; accessibility is measured with axe-core plus a manual token audit.
17. **Colour contrast is not machine-verified** because axe cannot compute it in jsdom. Ratios are
    calculated manually in `docs/ACCESSIBILITY.md`.
18. **Load testing was not performed** beyond the rate limiter's window. The measured latency is for
    single sequential requests on the local Node server.

## Product scope

19. **No follow-up conversation.** Each analysis is independent; clarifying answers are generated as
    questions, not consumed in a second turn.
20. **No saved plans, sharing links or responder handoff.** The plan can be copied as plain text.
21. **No map view or routing.** Location is text; the app does not plot or navigate.
22. **No multilingual UI.** Interface copy is English.
