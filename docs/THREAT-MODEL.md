# Threat model

## Assets

| Asset | Why it matters |
| --- | --- |
| The user's description (may contain health, location, names) | Privacy; physical safety if mishandled |
| The Gemini API key | Financial loss and abuse if leaked |
| The integrity of the action plan | Wrong advice can cause harm |
| Emergency contact accuracy | A wrong number wastes critical minutes |
| Service availability | A rate-limit or crash removes help when needed |

## Trust boundaries

```
[user browser] --(untrusted HTTP)--> [worker/API] --(untrusted model output)--> [Gemini]
                                        |
                                        +--> [static assets]
```

- The browser is fully untrusted: every field, header and file is validated server-side.
- Gemini is untrusted: its output is parsed, bounded, cross-checked and never used to construct
  HTML, contacts or capabilities.
- The server holds the only secret; the client never receives it.

## Threats and controls

| # | Threat | Vector | Control | Residual risk |
| --- | --- | --- | --- | --- |
| T1 | Prompt injection changes the plan or leaks the prompt | User text or a forwarded message addressed to the AI | Instruction/data separation, fencing, 7 detection families, schema + allowlist + urgency floor, injection flag surfaced to the user | The model may still be nudged in tone; it cannot add capabilities, numbers or lower urgency |
| T2 | Hallucinated emergency number is dialled | Model returns a number | Model has no field for contacts; numbers resolved from a static table only | Static table could age; labelled with a review date |
| T3 | Fabricated live facts | Model invents weather/traffic | Prompt forbids it; every result carries a `live-unavailable` evidence item; UI says no live feed | User may still over-trust a summary; confidence and "not verified" chips mitigate |
| T4 | Stored XSS from a description | Script tags in text | React escaping, no `dangerouslySetInnerHTML`, strict CSP, XSS test | None identified |
| T5 | Oversized or malformed upload / body | Huge JSON, huge base64, wrong MIME | 4.5 MB body cap, 3 MB decoded cap, base64 + magic-byte + declared-type match, JSON-only | CPU cost of decoding a 3 MB image is bounded |
| T6 | Enumeration / cost abuse | Repeated analyses | 20/min per hashed address per instance, body caps, bounded model output tokens | Per-instance only; a distributed limiter is required for scale |
| T7 | Cross-site request forgery | A third-party page posting to the API | No cookies/session to abuse; foreign origins rejected unless allowlisted; `Origin: null` rejected | A non-browser client can still call the API (acceptable: no user state) |
| T8 | Secret exposure | Key in bundle, response, logs or repo | Server-only env read, no key in response, bundle scan (0 references), `.env` ignored, no content logging | Deployment platform secret store is trusted |
| T9 | Model output mutated in transit | Compromised server or MITM | Browser re-validates the entire response with the same Zod schema before rendering | TLS termination by the platform |
| T10 | Unsafe medical advice | Medical wording | No diagnosis/dosage prompt rules, regex check that blocks dosage instructions in actions, clinician routing, disclaimer | Users may still interpret general guidance as advice; wording is deliberately conservative |
| T11 | Clickjacking / framing | Embedding the app | `X-Frame-Options: DENY`, `frame-ancestors 'none'` | None |
| T12 | Data retention surprise | Silent storage | No database, no logs of content, no client storage of descriptions; stated in UI and docs | Browser history may retain typed text (outside the app's control) |
| T13 | Dependency compromise | npm supply chain | Four runtime dependencies, lockfile committed, `npm audit` clean, no postinstall-dependent runtime code | Standard npm trust assumptions |
| T14 | Denial of service via model latency | Slow upstream | 20 s timeout, deterministic fallback, no unbounded retry loop | Requests still occupy a connection until timeout |
| T15 | Misleading confidence | Model over-confidence | Blended score, `baseline + 0.15` cap, 0.92 ceiling, drivers and limitations shown | An over-confident user remains possible; the UI separates confidence from truth |

## Abuse cases explicitly out of scope

- The app never dispatches responders, never sends SMS/email, never posts to social media and never
  places a call. There is no capability to abuse for autonomous external transactions.
- There is no URL fetching, so SSRF is not reachable. If a feed integration is added later, it must
  use an allowlist and a server-side fetcher with egress restrictions.
- There is no file system or shell access in the runtime.

## Deployment-specific notes

- The published preview runs without `GEMINI_API_KEY`; only the deterministic path is reachable.
- `ENVIRONMENT=production` adds HSTS. The preview does not set it; the platform terminates TLS.
- Rate limiting state is per isolate. A production launch should move it to a durable, shared store.
