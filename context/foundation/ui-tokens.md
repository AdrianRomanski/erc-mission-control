# UI tokens

Source of truth in code: `apps/erc-mission-control/src/styles.scss` (`:root`). This file records
where each value came from. Introduced by change `ui-tokens-auth-views`;
when you add or change a token, add its row here. Contrast is WCAG 2.x relative-luminance ratio, measured 2026-12-22.
Targets: text ≥ 4.5:1, non-text UI (borders, focus ring) ≥ 3:1.

## Colour

| Token | Value | Source | Contrast (against) |
| --- | --- | --- | --- |
| `--color-bg` | `#ffffff` | new (browser default) | — |
| `--color-surface` | `#ffffff` | `login.scss:72` (`.login__google` background) | — |
| `--color-text` | `#1b1b1f` | new (near-black body text) | 17.17:1 (`--color-bg`) |
| `--color-text-muted` | `#555555` | `login.scss:19,66`, `home.scss:28`, `no-access.scss:19` | 7.46:1 (`--color-bg`) |
| `--color-border` | `#767676` | replaces `#999` (`login.scss:37`, `home.scss:33`): `#999` was 2.85:1, below the 3:1 non-text minimum | 4.54:1 (`--color-bg`) |
| `--color-primary` | `#1a237e` | `login.scss:56,71,73` (user decision: keep) | 13.24:1 (`--color-bg`) |
| `--color-primary-hover` | `#283593` | new (one step lighter indigo) | 10.39:1 with `--color-on-primary` |
| `--color-primary-tint` | `#e8eaf6` | new (hover background for secondary/quiet buttons) | 11.06:1 with `--color-primary` text |
| `--color-on-primary` | `#ffffff` | `login.scss:57` | 13.24:1 (`--color-primary`) |
| `--color-danger` | `#b00020` | `login.scss:43` | 7.33:1 (`--color-bg`) |
| `--color-disabled-bg` | `#e4e4e7` | new (replaces `opacity: 0.6`, `login.scss:59-61`) | — |
| `--color-disabled-fg` | `#52525b` | new | 6.09:1 (`--color-disabled-bg`) |
| `--color-focus-ring` | `#1a237e` | new, equal to primary; drawn with an offset gap over `--color-bg` | 13.24:1 (`--color-bg`) |

## Focus, spacing, radius, type, controls

| Token | Value | Source |
| --- | --- | --- |
| `--focus-ring-width` / `--focus-ring-offset` | `3px` / `2px` | new |
| `--space-1` … `--space-6` | `0.25` / `0.5` / `0.75` / `1` / `1.5` / `2rem` | the steps the three views already used (`login.scss`, `home.scss`, `no-access.scss`) |
| `--radius-sm` / `--radius-md` | `0.375rem` / `0.5rem` | `login.scss:38,55` / `home.scss:34` |
| `--font-sans` | `'Noto Sans', system-ui, sans-serif` | was `system-ui, sans-serif` (`login.scss:9`, `home.scss:9`, `no-access.scss:9`). Noto Sans is bundled in `src/fonts/` (SIL OFL 1.1, `@fontsource-variable/noto-sans` 5.3.1), decided 2026-12-22: `system-ui` resolved to a different font on each OS, so judges' devices differed and the CI screenshot gate failed on the GitHub runner. |
| `--text-sm` / `--text-md` / `--text-lg` / `--text-xl` | `0.875` / `1` / `1.25` / `1.5rem` | `home.scss:22`, `no-access.scss:14` (lg), `login.scss:14` (xl) |
| `--control-min-height` | `2.75rem` (44 px) | new: minimum touch target for phone use at the Mars Yard |
