<!-- PLAN-REVIEW-REPORT -->
# Plan Review: Probing Run Scoring

- **Plan**: `context/changes/probing-run-scoring/plan.md`
- **Mode**: Deep, by an independent reviewer
- **Date**: 2026-12-27
- **Verdict**: REVISE → SOUND after the fixes below
- **Findings**: 2 critical, 4 high, 3 medium, 1 low

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| F1 | Critical | With `revision = old + 1`, the second of two queued submissions overwrites another device's score | Fixed: `replaces` names the submission it is based on |
| F2 | Critical | A score stored while its answer is lost is resent, refused and shown as not accepted | Fixed: an identical submission is accepted again, and the stored id outranks the promise |
| F3 | High | A run never opened online can't be scored offline, because its rules aren't on the device | Fixed: home keeps tasks and own runs |
| F4 | High | A refusal is unseen once its run is no longer in today's list | Fixed: home lists every unsent score |
| F5 | High | Importing again strands stored and waiting scores | Fixed: the import asks first |
| F6 | High | A service worker hides requests from the existing outage tests | Fixed: blocked by default in Playwright |
| F7 | Medium | A retry after a lost answer could show another decision than the stored one | Fixed: the answer is kept with the edit and not asked again |
| F8 | Medium | Resubmitting could undo "keep", and a changed item type misreads a count | Fixed: both defined and tested |
| F9 | Medium | Signing out strands waiting scores | Fixed: warning |
| F10 | Low | Run ids contain `~`, and ids may contain `__`, which the service worker skips by default | Fixed: whole ids are compared, URLs are listed explicitly |
