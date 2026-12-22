# Code review: competition import

`/code-review high` of `d5b079c` against `origin/main`, 2026-12-22. 16 findings: 3 important, 13
minor. All fixed in phase 4. The UI audit is in `../research.md`.

## Important

| Finding                                                                                                          | Fix                                                                               |
| ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| A retry under a changed name reported the new name although the first attempt had stored the old one             | `importEdition` returns the stored name, and the view shows it                    |
| A judge could read "You have no runs today" when the connection dropped right after a new edition became current | Snapshots carry their edition; a new edition needs its own answer from the server |
| The schedule seed replaced the runs of an imported edition, past the rules                                       | The seed only writes to its own `seed` edition and refuses otherwise              |

## Minor

| Finding                                                                              | Fix                                                                                          |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| Rules that require each other, or require a rule with negative points, were accepted | Both are reported                                                                            |
| `1,000` typed as text was read as 1                                                  | Reported as unclear; `0,125` still works                                                     |
| Two different runs could get the same id (`a` + `b-c`, `a-b` + `c`)                  | Ids are joined with `~`, which ids can't contain                                             |
| `CompetitionGateway` had no spec                                                     | Added                                                                                        |
| "Checking the file…" was missing from the kitchen sink                               | `ks-import-reading`                                                                          |
| Changed baselines were not explained                                                 | See below                                                                                    |
| Choosing the same file again after an unconfirmed import could store it twice        | Same content after a failed attempt keeps its edition id, until the page is left or reloaded |
| "Import edition" did nothing after the session ended                                 | Shows "You are signed out"                                                                   |
| A typo in one rule also reported every rule that requires it                         | Only the typo is reported                                                                    |
| Workbooks with other part names were refused                                         | Parts are found through their relationships                                                  |
| `_x000D_` could appear in descriptions                                               | Excel's escapes are decoded                                                                  |
| The preview could show `2.0999999999999996` points                                   | The total is rounded                                                                         |
| Changing the e2e workbook didn't invalidate the cached unit tests                    | It is an input of the `test` target                                                          |

## Changed screenshot baselines

- `kitchen-sink` is now one picture per section (`ks-*`), each with the same 100-pixel limit. On CI,
  bold text has slightly different edges; on the longer page that added up to 143 pixels.
- Kitchen-sink content: new rows for the link button, the file input and the import states; placeholders use
  `--color-text-muted`.
- `ks-button-primary-focus`: the picture covers the button row, which gained the "Link" example. The
  button and its focus ring are unchanged.
- New: `home-head-judge`, `competition-import`, `competition-import-done`.
