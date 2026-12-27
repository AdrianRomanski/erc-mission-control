# UI audit: scoring screen (2026-12-27)

`/10x-ui` audit of the built `/score/:editionId/:runId` at 1280x720 and 390x664 (also 360 and 375 wide), in Chromium
and WebKit, by keyboard, signed out and from a direct link. It extends the existing design system: 0 literal colours,
shared button, field, stepper and number input. No control is smaller than 44 px, and nothing scrolls sideways.

## Charges

| # | Severity | Charge | Where | Outcome |
| --- | --- | --- | --- | --- |
| 1 | high | A judge using the keyboard loses sight of the focused control: it goes behind the bar with the total | `score-page.scss` `.score__bar` | Fixed: `app-bottom-bar` and scroll padding in `styles.scss`; e2e |
| 2 | high | After Submit, "5 things are missing" was below the bar, off screen, so nothing seemed to happen when the first one was scrolled away | `score-page.html` | Fixed: said in the bar, next to the total; e2e |
| 3 | medium | "Change points", "Use the calculated points", Submit and the conflict buttons vanish when used, and the focus was lost with them | `score-item.html`, `score-page.ts` | Fixed: the focus goes to what replaced them; unit tests and e2e |
| 4 | medium | "Change points" had a row of its own, out of line, on every item: a longer page to scroll during a run | `score-item.scss` | Fixed: beside the count from 390 px wide, below it on narrower phones |
| 5 | low | "Full rule" had the browser's focus ring instead of the token | `score-item.html` | Fixed: `summary` in `styles.scss` |
| 6 | low | A direct link opened while signed out ends on home after signing in, not on the run | `login.ts` | Deferred: it concerns every page, and judges stay signed in |
| 7 | low | Red error boxes are styled separately in scoring, schedule and editing | `.score__alert`, `.today__error`, `.edit__error` | Deferred: a shared alert changes two other views |

## States

| State | Shown |
| --- | --- |
| default, filled | `ks-score-blank`, `ks-score-filled` |
| hover, focus-visible | `ks-button-primary-*` for the shared button; the rest from tokens in `styles.scss` |
| disabled | `ks-score-blocked`, `ks-stepper` |
| error | `ks-score-problems`, `-refused`, `-storage`, `-conflict`, `-failed`, and new `-not-queued` |
| empty | `ks-score-missing`, `ks-score-not-assigned` |
| loading | `ks-score-loading` |

Dark mode: N/A, the app has none.

## Changed screenshots

- `ks-score-*` with items: "Change points" moved, and the count of missing things is in the bar.
- `ks-number-input` and `ks-score-failed` (Chromium): only the last pixel row, where the next row's border rounds into
  the crop.

Not judged: a real phone's on-screen keyboard together with the bar, and a real screen reader.
