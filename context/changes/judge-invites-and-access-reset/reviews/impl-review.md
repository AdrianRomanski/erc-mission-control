# Implementation and security review: judge invites and access reset

- **Date:** 2026-12-30
- **Scope:** `git diff origin/main` against `plan.md`, phases 1 to 3; one independent reviewer, correctness and security
- **Verdict:** APPROVED after fixes. 0 critical, 4 warnings, 2 observations. No way to escalate privileges was found.

| # | Severity | Finding | Fix |
| --- | --- | --- | --- |
| F1 | WARNING | `onCall` logs an unexpected error whole; a network error of the Admin SDK holds its request, with the access token of the service account | All four functions go through `callable`; `refuse` logs only the code (unit test) |
| F2 | WARNING | A token refresh made new row objects, and the open form went back to the stored values. An account without a name would get its email as its name | Rows depend on the uid only; the form starts again only for another judge; `label` is separate from `name` |
| F3 | WARNING | After a reload, a session that was ended from outside was not explained | A stored role without a session gives it away; checked in the e2e |
| F4 | WARNING | Wrong advice: an email that Auth refuses, a half-made account, a judge that someone else added meanwhile | `auth/invalid-email` points at the field; the texts name "Without access"; the list is loaded again |
| F5 | OBSERVATION | Any other action threw away a password that was still shown | Other actions wait until "Done" |
| F6 | OBSERVATION | "Discard your changes?" could hold a signed-out head judge on "Edit competition" | `canLeave()` lets go when the session has ended |

Also found by the gate: the Google sign-in e2e hung once on WebKit, where the popup opens only after the emulator's helper
iframe has loaded a script from Google. The spec already retried that hang once the popup was open; it now also does before.

The gate as one command hung, because `dependsOn: functions:build` let the default e2e start first; the offline suite, which runs
alone, then waited for a dev server that never stops. The suite's own server command now builds the functions.

Open: the manual rows 3.2 and 3.3 need the production deploy.
