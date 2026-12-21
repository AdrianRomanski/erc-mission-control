# Spike: Google sign-in onto seeded judge accounts

Evidence for the Phase 6 account model: a judge is seeded by the head judge (`tools/seed-judges`), and a Google sign-in with the same email must land on that account, uid and `role` claim included. Production sign-up stays disabled (`client.permissions.disabledUserSignup: true`).

## Emulator findings (settled)

Source: firebase-tools 15.39 Auth emulator, `node_modules/firebase-tools/lib/emulator/auth/`. Found in the plan review (`reviews/plan-review.md`, F1–F3) by running a throwaway emulator, then confirmed by the Phase 6 seed tests and offline e2e. Google sign-in goes through `signInWithIdp` → `handleIdpSigninEmailRequired` (`operations.js:2003`) under one account per email.

### (a) Password-less seeded account → same uid, Google linked

An admin-created account with no password and `emailVerified: true` starts with an empty `providerUserInfo`. A Google sign-in with the same email (the IdP's `email_verified` is true) signs into the existing uid and links `google.com` (`operations.js:2011-2031`). No new user is created, and the custom `role` claim stays on the account.

Covered by: e2e "a seeded Google judge signs in with Google and sees their name and role" (`gina.google@example.test`, seeded with `"password": null`, home shows "Judge").

### (b) Password account: unverified email loses its password

- `emailVerified: false`: the sign-in keeps the uid but clears `passwordHash` and phone number, bumps `validSince`, and deletes every existing provider (`operations.js:2019-2023`). The judge's password stops working, and older sessions are invalidated.
- `emailVerified: true`: nothing is deleted; the account ends with providers `['password', 'google.com']`.

Consequence: the seed now creates and updates every entry with `emailVerified: true` (seed tests: "every seeded user has `emailVerified: true`", "marks an existing unverified account verified on re-seed"). The production head judge must be re-seeded once to get the flag (owner, Phase 6 manual step).

### (d) The emulator ignores disabled sign-up

`disabledUserSignup` is stored but never read (`state.js:462-473`), so a Google email that was never seeded creates a new user in the emulator. The offline e2e therefore checks the fail-closed path instead: such a user has no `role` claim and lands on `/no-access` ("an unseeded Google account lands on /no-access"). The `notInvited` message (`auth/admin-restricted-operation`) is covered by unit tests and production case (c) only.

### (e) Linking copies the Google profile over the seeded profile

On linking, the emulator writes the IdP's `displayName`, `photoUrl`, `screenName`, language and date of birth onto the account (`operations.js:2025-2029`), even when the IdP sends no name. The seeded `displayName` is replaced by the Google profile name, or cleared if there isn't one; the app then shows the email. The e2e fills a display name in the fake popup, as a real Google profile would. Whether production does the same is part of the production check below. It's cosmetic, and re-running the seed restores the seeded name.

### Emulator popup mechanics (for tests)

- The fake popup is `/emulator/auth/handler` (`handlers.js:185-211`, UI in `widget_ui.js:506-620`). Admin-created users are never listed for a first Google sign-in (`handlers.js:198-200`): click `#add-account-button`, fill `#email-input` (optional `#display-name-input`), then click `#sign-in`. Accounts already linked to Google appear as `li.js-reuse-account`.
- The popup's handlers attach only after it loads Material JS from unpkg. A click before the `load` event is lost.
- The popup hands its result to a hidden helper iframe on the app page (`/emulator/auth/iframe`), which loads gapi from `apis.google.com`. A result sent before the iframe connects can be lost. On chromium the iframe document sometimes stays in `readyState: loading` and never connects, so the e2e checks the relay before submitting and starts over from `/login` if it isn't ready. The emulator popup flow needs internet access (unpkg, apis.google.com) even though the backend is local.
- Decision (owner, 2026-12-14): the Google scenarios stay in the normal e2e run and in CI despite this dependency and the retry. If CI ever fails on them for a network reason, revisit by tagging them out of the default run.
- The app's `Auth` is built with `initializeAuth`, so `signInWithPopup` is passed `browserPopupRedirectResolver` explicitly. Without it the call fails before any popup opens.

## Production check (passed 2026-12-14)

Release `143fae22f90160ff` (2026-12-14 19:19 UTC), `authDomain: erc-mission-control.web.app`, OAuth redirect URI `https://erc-mission-control.web.app/__/auth/handler` added by the owner before the deploy. Hard gate (a) passed.

### (a) Seeded judge signs in with Google

- Account: owner's Google email, seeded 19:18 UTC (first as headJudge, re-seeded as `judge`). The owner's local file gave it a password, so this also exercised finding (b) with a verified email.
- uid: unchanged by the Google sign-in (`V3n97Y6b…`); no second account.
- Providers after sign-in: `google.com` + `password`, so the verified password survived linking, as in emulator finding (b).
- Role claim after sign-in: `judge`, intact.
- Result: **pass** (owner on phone; Auth user list checked by the main session after the sign-in at 19:20 UTC).

### (c) Never-seeded Google account is refused

- Owner reported the Google flow working on production. The Auth user list afterwards holds exactly the 2 seeded accounts, so no uninvited account was created.
- Result: **pass** (no stray account). The exact message shown was not recorded separately; the mapping `auth/admin-restricted-operation` → not-invited message is unit-tested.

### Cleanup

- Owner's Google account kept as a `judge` (it is a real judge account, not a throwaway).
