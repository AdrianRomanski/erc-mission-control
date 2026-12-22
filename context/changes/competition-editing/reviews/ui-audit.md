# UI audit: competition editing (2026-12-22)

`/10x-ui` audit of the built screens at 1280x800, 820x1180 and 390x844, in Chromium and WebKit, by keyboard, with
refused, unanswered and concurrent requests. The look and the token contract hold; 0 literal colours.

| # | Severity | Charge | Outcome |
| --- | --- | --- | --- |
| 1 | critical | "Deleted meanwhile" never showed: the form vanished with its row | The row stays until the form is closed; unit test and e2e |
| 2 | critical | A save on a connection that passes no data never ended, and nothing could be left | Ends after 20 s; an attempt reported as not saved can't be stored later. Filters are disabled and leaving says why |
| 3 | high | "Saved" was off screen for most rows | The result line sticks to the top; the target of the focus is scrolled into view |
| 4 | high | Focus was lost after failures, "Load the latest version" and reloads | Focus goes to the reason, the changed field, the row or the heading |
| 5 | low | "Task ID" in messages, a misleading hint, a question on every key in "Find a team", browser focus ring on headings | All fixed |

## Changed screenshots

- `home-head-judge`: the new "Edit competition" button and its sentence.
- `ks-import-previews` (WebKit): only the last pixel row, where the next row's border now rounds into the
  crop. The previews themselves are identical.
- All `edit-*`, `ks-edit-*`, `ks-select`, `ks-field` and `ks-section-link` pictures are new.

## Left open

- No kitchen-sink row for the form after "Load the latest version" or for the result line; both are
  covered by unit tests and e2e.
- The page's filter ids repeat in the kitchen sink, where the page is shown several times. Not in the app.
- Not judged: a real tablet's on-screen keyboard and a real screen reader (owner's check, 3.4).
