# Accessibility report

Target: **WCAG 2.2 AA**. Status vocabulary: `VERIFIED` (measured here), `IMPLEMENTED` (code path,
not machine-verified), `BLOCKED` (tool unavailable), `NOT DONE`.

## Automated scans (measured)

Tool: axe-core 4.10.2 in jsdom via `tests/component/accessibility.test.tsx`.

| Scan | Context | Violations |
| --- | --- | --- |
| Landing page + input form | `document.body` | **0** |
| After a full analysis | `document.body` | **0** |
| Confirmation dialog open | `document.body` | **0** |

`color-contrast` is disabled in those runs because jsdom has no layout engine and axe cannot compute
rendered colours there. Contrast is covered by the manual token audit below. No other rule was
disabled or suppressed.

Keyboard/focus assertions in the same file:
- Skip link is the first focusable element.
- Dialog moves focus to the first control, cycles Tab and Shift+Tab inside the dialog, closes on
  Escape, returns focus to the trigger, and reveals nothing when cancelled.

## Manual contrast audit (measured)

Ratios computed with the WCAG relative-luminance formula from the design tokens in
`src/styles/app.css`:

| Foreground | Background | Ratio | Minimum met |
| --- | --- | --- | --- |
| `#eff5fa` body text | `#0f1c2a` surface | **15.67:1** | AAA |
| `#a9bfd2` muted text | `#0f1c2a` surface | **9.07:1** | AAA |
| `#a9bfd2` muted text | `#070f18` page | **10.15:1** | AAA |
| `#d7e6f2` list text | `#0f1c2a` surface | **13.52:1** | AAA |
| `#2dd4bf` accent link | `#070f18` page | **10.34:1** | AAA |
| `#04211d` button text | `#2dd4bf` primary button | **9.09:1** | AAA |
| `#ffd9d9` critical badge | `#451a1a` | **11.43:1** | AAA |
| `#ffe6bf` high badge | `#452b09` | **10.81:1** | AAA |
| `#b8f5ea` moderate badge | `#0e3b37` | **10.17:1** | AAA |
| `#d3e5f4` low badge | `#17293a` | **11.51:1** | AAA |
| `#8fb3c9` scenario meta | `#0f1c2a` | **7.75:1** | AAA |

Non-text contrast (borders, focus ring) was not machine-measured. Focus uses a 3 px `#7dd3fc` ring
against dark surfaces; inputs use `#35506a` borders on `#0a1622`.

## WCAG 2.2 AA checklist

| Criterion | Status | Evidence / note |
| --- | --- | --- |
| 1.1.1 Non-text content | IMPLEMENTED | Uploaded photo preview has descriptive alt text; decorative marks are `aria-hidden` |
| 1.3.1 Info and relationships | IMPLEMENTED | `header/main/footer/nav/section/figure/dl/ol` with labelled sections; axe 0 |
| 1.3.2 Meaningful sequence | IMPLEMENTED | DOM order matches visual order; no CSS reordering of content |
| 1.3.4 Orientation | IMPLEMENTED | No orientation lock; fluid layout |
| 1.3.5 Identify input purpose | IMPLEMENTED | Textarea labelled; file input labelled; no personal-data autofill fields |
| 1.4.1 Use of colour | IMPLEMENTED | Urgency, verification and risk severity always carry a text label; colour is redundant |
| 1.4.3 Contrast (minimum) | MEASURED | All audited pairs >= 7.75:1 (table above) |
| 1.4.4 Resize text | IMPLEMENTED | `rem` typography, no fixed text containers except the textarea (resizable) |
| 1.4.10 Reflow | IMPLEMENTED | Single-column layout below 1020 px; no horizontal scroll expected (not visually verified) |
| 1.4.11 Non-text contrast | NOT MEASURED | Manual review of borders/focus ring only |
| 1.4.12 Text spacing | IMPLEMENTED | No fixed line-height containers; text can expand |
| 2.1.1 Keyboard | VERIFIED | Full journey works with keyboard: form, gate button, dialog, Escape, results |
| 2.1.2 No keyboard trap | VERIFIED | Dialog traps intentionally while open and Escape closes it; focus returns |
| 2.2.2 Pause, stop, hide | IMPLEMENTED | Only a non-informational loading shimmer; disabled by `prefers-reduced-motion` |
| 2.3.1 Three flashes | IMPLEMENTED | No flashing content |
| 2.4.1 Bypass blocks | VERIFIED | Skip link is first tab stop |
| 2.4.2 Page titled | IMPLEMENTED | `<title>SahaayAI - from messy situation to safe next step</title>` |
| 2.4.3 Focus order | VERIFIED | Logical DOM order; dialog focus managed |
| 2.4.4 Link purpose | IMPLEMENTED | Links have self-describing text ("Call Emergency response (112)") |
| 2.4.6 Headings and labels | VERIFIED | h1 -> h2 -> h3 -> h4; axe heading-order passes |
| 2.4.7 Focus visible | IMPLEMENTED | Global `:focus-visible` 3 px outline with offset |
| 2.4.11 Focus not obscured | IMPLEMENTED | Sticky header is 68 px; focused results heading is scrolled into view. Not visually verified at 200% zoom |
| 2.5.5 / 2.5.8 Target size | IMPLEMENTED | Interactive controls >= 40 px, primary actions 44 px |
| 3.1.1 Language of page | IMPLEMENTED | `<html lang="en">` |
| 3.2.1 On focus | IMPLEMENTED | No context change on focus |
| 3.3.1 Error identification | VERIFIED | Form error announced via `role="alert"`, field marked `aria-invalid` |
| 3.3.2 Labels or instructions | VERIFIED | Visible label, hint text and character counter associated with the textarea |
| 3.3.3 Error suggestion | IMPLEMENTED | Error text tells the user what to add; API errors suggest retrying |
| 3.3.4 Error prevention | VERIFIED | Consequential actions require an explicit confirmation dialog |
| 4.1.2 Name, role, value | VERIFIED | axe 0; dialog named by its heading; buttons have accessible names |
| 4.1.3 Status messages | VERIFIED | Polite live region announces loading/completion; action reveal announces via `role="status"` |

## Accessibility-relevant design decisions

- **No disabled submit button for empty input.** A disabled button gives a keyboard or screen-reader
  user no explanation. Submission stays enabled and produces an announced error, with focus returned
  to the textarea.
- **Errors are not duplicated.** API errors render once, in the results region; the form only shows
  local validation errors. This was a defect found during the audit and fixed.
- **Confirmation dialog is rendered in a portal at the end of `<body>`**, so heading order stays
  valid and the dialog is not nested inside a list item.
- **Voice is a progressive enhancement.** If the browser has no speech engine the control is
  disabled *and* a visible sentence explains why.
- **Reduced motion** disables the shimmer and smooth scrolling.

## Not done

| Item | Reason |
| --- | --- |
| NVDA / VoiceOver manual pass | No interactive desktop session in this environment |
| 200% zoom and 320 px viewport visual check | No browser rendering available; responsive CSS reviewed only |
| Automated contrast | axe-core cannot compute colours in jsdom |
| `prefers-contrast: more` variant | Not implemented |
| Language switcher / `lang` per input | Not implemented |

## Round 2 fixes (2026-12-05)

Two defects were found by inspecting the real interaction flow rather than by axe:

| # | Defect | Why it matters | Fix | Test |
| --- | --- | --- | --- | --- |
| F15 | Confirming a gated action unmounted both the dialog and the button that opened it, so the focus trap's restore target no longer existed and focus fell to `<body>` | WCAG 2.4.3 Focus Order: a keyboard user loses their place in the plan at the exact moment they act | The revealed calling options are focusable (`tabIndex={-1}`) and receive focus after confirmation | `app.test.tsx` asserts the revealed region has focus and the `tel:` link exists |
| F16 | The gate button carried `aria-expanded="false"` although it opens a modal dialog, and the validation message was not part of the textarea's description | WCAG 4.1.2 Name, Role, Value and 3.3.1 Error Identification: the announced state was wrong and the error was not discoverable from the field | `aria-haspopup="dialog"` on the gate; the alert element has an id that is appended to `aria-describedby`; `aria-invalid` reflects any message | `app.test.tsx` asserts `aria-haspopup` and the `aria-describedby`/`aria-invalid` pair |

axe-core was re-run after the changes: still 0 violations on the landing page, the rendered analysis
and the open dialog. These remain automated checks — no manual screen-reader session was performed,
and that is still reported as a gap in [SCORECARD.md](SCORECARD.md).
