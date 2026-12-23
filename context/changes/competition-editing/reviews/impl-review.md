# Implementation review: competition editing (2026-12-22)

Reviewed: commit `40ba3b6`. Verdict: no hole in the rules and no cross-row overwrite; defects in retries
after a lost answer and in the "Someone else…" choice. All findings are fixed, each with a test.

| # | Severity | Finding | Outcome |
| --- | --- | --- | --- |
| 1 | important | "Someone else…" left blank removed the second judge | The form refuses a blank email or name |
| 2 | important | "Nothing was saved" shown when an earlier attempt may be stored | An unconfirmed form never says so, and doesn't blame someone else |
| 3 | important | The gateway forgot a possibly stored commit when the SDK repeated it | The doubt stays until the stored data answers it |
| 4 | important | An added run retried with another team said "Saved" but kept the old team | Refused, with what to do |
| 5 | minor | After an unconfirmed save, "Add an item" opened a form that couldn't be saved | The next form waits for the reload |
| 6 | minor | Leaving a blocked form through a section link didn't reload | Reloads |
| 7 | minor | "Load the latest version" could join one judge's email with another's name | Email and name are kept together |
| 8 | minor | No spec for `EditForm` | `edit-form.spec.ts` |
