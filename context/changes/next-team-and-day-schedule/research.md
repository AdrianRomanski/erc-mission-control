---
topic: UI audit of the home view's day schedule (/10x-ui home)
researcher: Claude
date: 2026-12-22
---

# UI audit: home day schedule

The audit ran in this change rather than a new one, because the view was built in this PR (S-07)
and is not merged yet.

- **View:** home (`apps/erc-mission-control/src/app/home/`), new block
  `apps/erc-mission-control/src/app/schedule/today-schedule.*`.
- **Contract variant:** existing design system. The values are in `src/styles.scss` `:root`
  (`context/foundation/ui-tokens.md`); the components are in `src/app/ui/`; the guard is
  `AGENTS.md` § UI plus `ui-literals:check` in lint.
- **Source → view:** the view reads 20 distinct tokens (colour, spacing, type, radius) and uses
  `Button` from `ui/` for its only control (Try again). No token is unused by the view that
  should be used.
- **View → source:** the hardcoded-value scan found 0 colour literals. One arbitrary size
  (`min-width: 3rem`). The 1px hairlines match the global input border in `styles.scss`, so they
  are not charged.
- **Entry points:** signed out → `/login` (guard); no role → `/no-access`; no data → empty
  states; direct link → same guards. No raw JSON or blank frame.

## Charges

1. **Finished and in-progress runs are shown by colour only.**
   `today-schedule.scss:107-109` (`.today__slot--ended` mutes the text) and
   `today-schedule.html` (no status text in the row). A colour-blind judge, or one reading the
   list on a phone in sunlight, can't tell a finished run from a coming one, and the run in
   progress has no marker in the list at all. **Fix:** a status word in the row ("Finished",
   "In progress"), with the muted colour kept as a secondary cue.
2. **The schedule's non-happy states are not in the visual gate.**
   The view has loading, waiting for a connection, error with retry, an empty day, no runs for
   this judge, an offline cached schedule and a run in progress (`today-schedule.html:1-60`).
   Only the default with a countdown is screenshotted (`visual.spec.ts`, "home"). The error and
   offline states are the ones a judge meets at the Mars Yard, and the first to drift.
   **Fix:** render each state in the kitchen sink through a fake data source and a fixed clock,
   covered by the existing kitchen-sink screenshot.
3. **Arbitrary width in the facts list.** `today-schedule.scss:73` (`dt { min-width: 3rem }`) is
   a one-off value outside the spacing scale; a longer label ("Opponent", or a translation if
   that ever changes) would break the alignment of Task / Time / With. **Fix:** a two-column grid
   (`auto 1fr`) sized by its content.
4. **Deferred — no shared card component.** The next-team card (`today-schedule.scss:29-34`) and
   the role placeholder (`home.scss:31-35`) are each a bordered panel styled in their own view.
   Deferred: the placeholder is temporary (it goes as each role's slice lands), so there is only
   one real card today. Revisit in S-02 (Probing scoring), which will add the second real panel;
   extract `section[appCard]` into `ui/` with a kitchen-sink row then.

## Guard

`AGENTS.md` § UI already names the token source and the components directory, forbids
literals, and `ui-literals:check` fails lint on them. Added: a view's non-happy states are
shown in the kitchen sink through a fake data source.
