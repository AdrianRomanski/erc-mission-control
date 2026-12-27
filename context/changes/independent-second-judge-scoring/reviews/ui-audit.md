# UI audit: scoring screen with a second judge (2026-12-27)

`/10x-ui` pass over what this change adds to `/score/:editionId/:runId`: one line under the run's task and
time. It extends the existing design system; the full audit of the screen is in
`context/changes/probing-run-scoring/reviews/ui-audit.md`.

| Check | Result |
| --- | --- |
| Literal colours in the view | 0, as before; the line uses `--color-text-muted` through `.score__run` |
| Width 1280, 390 and 360 px, with a 43-letter name | Wraps, nothing scrolls sideways |
| Keyboard | No new control, so the tab order is unchanged |

## States of the line

| State | Shown |
| --- | --- |
| default | `ks-score-two-judges`, a new kitchen-sink row with its screenshots |
| empty (one judge on the run) | Left out; every other `ks-score-*` row, screenshots unchanged |
| loading, failed, not a judge any more | Left out; unit test for a judge taken off the run |
| hover, focus-visible, disabled | N/A: text, not a control |

## Charges

None new. Still deferred from S-02: a direct link opened while signed out ends on home, and the red error
boxes are styled separately in three views. Both reach beyond this screen.
