# Security

Security is enforced in code on the request path, not only described here. Full threat analysis:
[docs/THREAT-MODEL.md](docs/THREAT-MODEL.md). Audit results and defects found:
[docs/SECURITY-AUDIT.md](docs/SECURITY-AUDIT.md).

## Trust boundaries

1. **Browser -> API.** Everything from the browser is hostile: text, transcript, image, origin,
   content type, headers.
2. **API -> Gemini.** The model is treated as an unreliable third party. Its output is parsed,
   schema-checked and cross-checked before it can influence anything.
3. **API -> user.** The UI is the last line: no HTML injection, no auto-dial, no auto-share.
4. **Static assets.** Served without secrets; the worker bundle contains server logic only.

## Controls

| Area | Control | Where |
| --- | --- | --- |
| Body size | Declared and actual size capped at 4.5 MB; text capped at 4,000 chars after normalisation; image capped at 3 MB decoded | `worker/app.ts`, `src/core/limits.ts`, `src/core/text.ts` |
| Media type | `application/json` required for the API; non-JSON media types rejected with 415 | `worker/app.ts` |
| Request schema | Zod validation with bounded strings, arrays and enums; errors return field paths only | `src/core/schema.ts`, `worker/app.ts` |
| Rate limit | Fixed window, 20 requests / 60 s per SHA-256 prefix of the client address; `Retry-After` and `X-RateLimit-*` headers | `worker/http.ts`, `worker/app.ts` |
| Origin policy | Same-origin allowed; foreign origins rejected unless allowlisted; `Origin: null` rejected | `worker/http.ts` |
| Security headers | `Content-Security-Policy` (no inline script, no remote origin), `X-Frame-Options: DENY`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, COOP/CORP; HSTS in production | `worker/http.ts`, `worker/index.ts`, `dev/server.ts` |
| Upload validation | Base64 shape, decoded size, magic bytes (JPEG/PNG/WebP), declared type must match detected type | `worker/http.ts` |
| Output encoding | React text interpolation only; no `dangerouslySetInnerHTML`; plan copy is plain text | `src/components/*` |
| Prompts | System instructions separated from fenced, labelled user data; a user cannot close the fence | `src/core/prompt.ts` |
| Model output | Narrow JSON schema, action allowlist, contacts from directory only, urgency floor, location precision, confidence cap, medical safety check | `src/core/analysis.ts` |
| Consequential actions | `tel:` links and copy buttons exist only after an explicit confirmation; no autonomous execution | `src/components/ActionItem.tsx`, `ConfirmDialog.tsx` |
| Secrets | Key read from the server environment only; never bundled, never returned, never logged. Client bundle scanned for `GEMINI_API_KEY` (0 references) | `worker/app.ts`, CI-style verification |
| Errors | Stable codes and safe messages; upstream error text never returned; no input echoed | `worker/app.ts` |
| Logging | Server logs only a startup line; no request bodies, no transcripts, no IPs | `dev/server.ts`, `worker/*` |
| Privacy | No database, no accounts, no localStorage of descriptions; PII redacted in previews; rate-limit keys are truncated hashes | `src/core/text.ts`, `worker/http.ts` |

## AI-specific security

- **Prompt injection:** seven pattern families are detected (`ignore previous instructions`,
  role overrides, prompt exfiltration, fake role tags, safety-bypass, secret exfiltration,
  jailbreak). Detection does **not** block a possible emergency: the text is still analysed as
  untrusted data, the analysis is flagged, and an uncertainty line and UI callout explain that the
  instructions were ignored. Tested at the unit, core and API level.
- **No tool use, no browsing, no code execution:** the model cannot call functions, fetch URLs or
  write files, so SSRF and remote code execution are structurally absent.
- **Action capability allowlist:** the model can only return ids that exist in
  `ACTION_CATALOG`. Unknown ids are dropped and recorded in `validation.repairedFields`.
- **Human-in-the-loop:** every external effect has `requiresConfirmation: true` and
  `actionsTakenAutomatically` is the literal `false` in the schema.
- **No fabricated contacts:** phone numbers come from a static table. A prompt-injected instruction
  to call an attacker's number cannot succeed because model text is never rendered as a phone link.
- **Conservative medical handling:** no diagnosis, no dosage; a disclaimer is attached whenever
  medical wording is detected and a clinician action is available.

## Secrets and configuration

- `.env.example` documents variable names with no values. `.env` is git-ignored.
- `GEMINI_API_KEY` is only read in `worker/app.ts` / `dev/server.ts`.
- Deployed: add the key in Sites -> Secrets for the environment, then redeploy. Never send it in
  chat, never commit it.
- There is no analytics, no telemetry and no third-party script.

## Data handling

- A description is processed in memory for one request. It is not persisted or logged.
- The response includes a redacted preview (emails and long digit sequences replaced) and the
  analysis derived from the full text.
- Images are forwarded to Gemini only when a key is configured and the user attached one; they are
  not stored.
- The UI states this on the form and in the limitations section.

## Dependency status

- `npm audit --omit=dev` -> **0 vulnerabilities** (Zod upgraded from 3.24 to 4.6.7 to clear
  GHSA-mrhx-c7xc-m3w5, a memory-exhaustion advisory).
- Runtime dependencies: `hono`, `react`, `react-dom`, `zod`. No AI SDK, no analytics, no UI kit.

## Accepted risks

| Risk | Why accepted | Compensating control |
| --- | --- | --- |
| Rate limiting is per server instance | A distributed store would add infrastructure outside this deliverable | Tight per-isolate window, 4.5 MB body cap, JSON-only, single expensive path |
| CSP allows `'unsafe-inline'` for styles | The design system uses CSS variables and a few inline widths | No inline scripts, no `unsafe-eval`, no remote origins, `object-src 'none'`, `base-uri 'none'` |
| Static emergency directory may age | Numbers are published national short codes and stable | "Reviewed 2026-12-05" label, note to verify locally, 112 works broadly in India |
| No authentication | The app has no accounts, no per-user data and no state to protect | No cookies, no sessions, origin checks, no stored data |
| Model may still produce a plausible but wrong reading | Inherent to language models | Deterministic floor, evidence labels, uncertainty statements, explicit "not verified" chips, human confirmation |

## Reporting

This is a hackathon demonstration, not a production service. For a real deployment, add a security
contact, a disclosure policy, distributed rate limiting, structured audit logging without content,
and an uptime/abuse monitoring plan.
