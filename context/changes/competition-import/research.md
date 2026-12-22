# UI audit: competition import

`/10x-ui` audit of `/competition/import`, `home` (head judge section) and the shared pieces they
added, on 2026-12-22. Checked at desktop and iPhone 13 width, in `ks-import-*` and the
`competition-import` screenshots. Contract: existing tokens (`styles.scss`) and `src/app/ui/`.
Hardcoded-value scan: 0 colours; only 1px borders, as in the other views.

## Charges

| #   | Category                 | Where                                                          | Effect on the user                                                                                                            | Decision                                               |
| --- | ------------------------ | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| 1   | Missing token            | `styles.scss`, inputs                                          | The edition name's placeholder uses each browser's own grey; on iPhones it is too faint to read                               | Fix: `--color-text-muted` for placeholders             |
| 2   | Accidental architecture  | `competition-import.html`, "Checking…" and "No problems found" | The messages are added to the page together with their live region, so a screen reader may stay silent after a file is chosen | Fix: one permanent status line                         |
| 3   | Missing shared pattern   | `import-preview.html`, edition name field                      | Label spacing and weight differ from the login form, and `aria-invalid="false"` is set where login sets nothing               | Fix: same field structure as login                     |
| 4   | Missing gate             | `home.html`, head judge section                                | The import link and the "imported" screen have no screenshot, so a regression would pass                                      | Fix: two more screenshots                              |
| 5   | Missing shared component | `login`, `import-preview`: field with label, input and hint    | None today; two copies of a small pattern                                                                                     | Deferred to S-02, whose scoring form is the third user |

## States

| Part             | Default              | Hover, focus-visible            | Disabled                      | Error                         | Empty                           | Loading                        |
| ---------------- | -------------------- | ------------------------------- | ----------------------------- | ----------------------------- | ------------------------------- | ------------------------------ |
| Link as a button | `ks-button-link`     | Shared with `ks-button-primary` | N/A: links are never disabled | N/A                           | N/A                             | N/A                            |
| File input       | `ks-file-input`      | Tokens in `styles.scss`         | `ks-file-input`               | The problem list below it     | "No file chosen"                | Disabled, "Checking the file…" |
| Problem list     | `ks-import-problems` | N/A: not interactive            | N/A                           | `ks-import-unreadable`        | N/A: only shown with problems   | N/A                            |
| Preview          | `ks-import-preview`  | Shared controls                 | `ks-import-importing`         | `ks-import-failed`, name hint | `ks-import-importing` (no runs) | `ks-import-importing`          |

Entry points: signed out leads to login; a judge or task main judge who opens the link lands on home
(e2e); the head judge without any edition can import the first one.
