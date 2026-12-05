# Security audit and defect log

Audit performed as an independent pass over the implementation after the feature work, then again
against the deployed preview. Findings are listed with severity, status and evidence.

## Findings

| # | Severity | Finding | Impact | Fix | Status |
| --- | --- | --- | --- | --- | --- |
| F1 | High | Deployed HTML was missing `Content-Security-Policy` because the worker compared `content-type` against `"text/html; charset=utf-8"` while the platform serves `"text/html"` | No CSP on the deployed app, weakening XSS defence-in-depth | Match on `text/html` only; rebuild and redeploy; verify header on the live URL | **Fixed and verified** |
| F2 | High (dependency) | `zod@3.24.1` affected by GHSA-mrhx-c7xc-m3w5 (memory exhaustion while validating oversized constrained collections) | Potential memory pressure on crafted input | Upgraded to `zod@4.6.7`; all 168 tests and the build pass; `npm audit --omit=dev` -> 0 vulnerabilities | **Fixed** |
| F3 | Medium | Focus trap filtered candidates by `offsetParent !== null`, so in any layout where that is null (including `position: fixed` dialogs and jsdom) Tab cycled on one control | Keyboard users could not reach the confirm button inside the dialog | Removed the visibility filter; the dialog only contains real controls | **Fixed, regression test added** |
| F4 | Medium | API errors rendered in both the form and the results panel, producing two `role="alert"` regions | Duplicate screen-reader announcements; ambiguous error location | Form now shows only local validation errors; API error renders once in the results region | **Fixed, regression test added** |
| F5 | Medium | Dev server registered the security-header middleware after its routes, so static responses had no headers | Local preview did not represent production security posture | Middleware registered before routes | **Fixed and verified locally** |
| F6 | Low | Coordinate regex could match a valid pair inside a longer invalid number (`919.0760, 72.8777`) | A malformed coordinate could be treated as `stated` | Added digit/dot lookarounds; test added | **Fixed** |
| F7 | Low | A forwarded hazard claim could be classified as an active flood | A rumour could produce evacuation actions and alarm | Added claim-before-hazard precedence and a lower claim urgency; new tests | **Fixed** |
| F8 | Low | Some flood wording ("water is rising") was only in the urgency lexicon, not the hazard lexicon, so a traffic word could win the category | Misclassification of a flood as traffic | Added explicit rising-water terms; removed weak traffic terms (`highway`, `truck`) | **Fixed** |
| F9 | Informational | CSP allows `'unsafe-inline'` for styles | Inline style attribute execution allowed | Required by CSS-variable/inline width usage; no inline scripts, no `unsafe-eval`, no remote origins | **Accepted, documented** |
| F10 | Informational | Rate limiting is per server instance | A distributed attacker can exceed the intended global rate | Body caps and JSON-only parsing bound cost; documented; distributed limiter recommended | **Accepted, documented** |
| F11 | Informational | No authentication | No user data exists to protect | No cookies, no sessions, no storage; origin checks enforced | **Not applicable** |
| F12 | High | Any request naming a missing asset (`/missing.js`) was answered with the SPA shell as `200 text/html`, because the asset layer serves `index.html` for unknown paths | Wrong status for missing files, masked broken deploys, and the shell could be cached under an asset URL | Worker and dev server return `404 text/plain` for extension-bearing paths that resolve to HTML; real `.html` files and client routes still resolve | **Fixed, 2 tests, verified live** |
| F13 | Medium | API JSON bodies contained literal `</script>`, `<!--` and `&` sequences in user-derived text | A consumer that inlines the body into a script block, or a cache/proxy that reinterprets it, could break out of the JSON string | `hardenJson` escapes `<`, `>`, `&`, U+2028 and U+2029 at the API boundary; `JSON.parse` output is unchanged | **Fixed, 4 tests, verified live** |
| F14 | Medium (safety) | "The kitchen is on fire." produced urgency `moderate` | Under-triage of an immediate threat to life in a one-line emergency | A fire reading is floored at `high`; flood deliberately stays `moderate` | **Fixed, 3 tests, verified live** |
| F15 | Low (a11y) | Focus fell to `<body>` after confirming a gated action, because the dialog's restore target was unmounted by the reveal | Keyboard users lose their position in the plan | The revealed region is focusable and receives focus after confirmation | **Fixed, 1 test** |
| F16 | Low (a11y) | The gate button declared `aria-expanded="false"` while opening a modal, and the validation message was not associated with the field | Misleading state; the error was announced once but not discoverable from the input | `aria-haspopup="dialog"`; alert id added to `aria-describedby`; `aria-invalid` reflects the message | **Fixed, 1 test** |
| F17 | Reliability | A transient Gemini 429/503 immediately fell back to the deterministic engine | The richer interpretation was discarded on a momentary upstream blip | One bounded retry inside the same deadline; timeouts are never retried; `SAFETY`/`MAX_TOKENS` finish reasons are classified | **Fixed, 5 tests** |

## Verification commands and results

| Check | Command | Result |
| --- | --- | --- |
| Type check | `npx tsc --noEmit` | exit 0 |
| Lint | `npx eslint . --max-warnings=0` | exit 0, zero warnings |
| Tests | `npm run verify` | 185/185 in 16 files, exit 0 |
| Coverage | `npx vitest run --coverage` | 97.54% statements, 87.18% branches, 97.77% functions |
| Adversarial probe (live host) | 35 checks: content-type, origin, `Origin: null`, 4.6 MB body, MIME spoof, non-image bytes, methods, unknown endpoint, wrong shape, too-short text, injection, XSS, rate-limit burst, SPA fallback, CSP, asset status, key-leak scan | all pass after F12/F13 |
| JSON breakout | live `POST /api/analyze` with `</script><script>alert(1)</script>` | body contains `\u003c`, no literal `</script>`; parsed payload intact |
| Missing asset status | `curl -o /dev/null -w '%{http_code}' .../missing.js` | `404 text/plain`, while `/analysis/1` stays `200 text/html` |
| Fire floor | live `POST` "The kitchen is on fire." | `fire / high`, 6 actions, confirmation required |
| Production audit | `npm audit --omit=dev` | 0 vulnerabilities |
| Secret scan (source) | `grep -rInE "AIza[...]|sk-[...]|x-goog-api-key..."` excluding `node_modules`, `dist`, `coverage` | no matches |
| Secret scan (client bundle) | `grep -c "GEMINI_API_KEY" dist/assets/*.js` | 0 in every bundle |
| Server key in responses | `tests/integration/api.test.ts` with a configured key | key never appears in the health or analyze response |
| Security headers (local) | `curl -D - http://127.0.0.1:3000/` | CSP, X-Frame-Options: DENY, nosniff, Referrer-Policy, Permissions-Policy present |
| Security headers (deployed) | `curl -D - https://sahaayai-4sbg99-preview.freebuff.site/` | X-Frame-Options, nosniff, Referrer-Policy present; CSP verified after F1 fix and redeploy |
| API cache headers | `curl -D - -X POST .../api/analyze` | `Cache-Control: no-store, max-age=0`, `X-Robots-Tag: noindex` |
| Foreign origin | `curl -H 'Origin: https://evil.test' -X POST .../api/analyze` | 403 |
| Oversized body | integration test | 413 |
| MIME spoof | unit + integration tests | 415 `IMAGE_TYPE` |
| Rate limit | integration test | 429 with `Retry-After` |
| Prompt injection | unit + integration tests | flagged, plan unchanged |
| XSS payload | component test | rendered as text, no element, no execution |

## Review by area

- **Input handling:** all string fields bounded; JSON-only; control characters stripped; NFKC;
  truncation reported rather than silently dropped.
- **Output:** no `dangerouslySetInnerHTML`; clipboard copy is plain text; `tel:` links built from a
  static directory only.
- **Authorization:** no accounts, so no object-level authorization surface. If persistence is added,
  every read/write must be scoped to the authenticated user.
- **External integrations:** one outbound call (Gemini), fixed host, key in header, 20 s timeout, no
  URL parameter from the user, no redirect following logic.
- **Logging:** no request content; only a startup line with the port and whether AI is enabled.

## Residual risk statement

The highest residual risks are inherent to the product category, not to the implementation:
a language model can produce a plausible but imperfect reading, and no live feeds are connected. The
design mitigates both by labelling provenance, capping confidence, keeping a deterministic urgency
floor, and requiring human confirmation for every consequential step. These are documented in
[KNOWN-LIMITATIONS.md](KNOWN-LIMITATIONS.md) and surfaced in the UI rather than hidden.
