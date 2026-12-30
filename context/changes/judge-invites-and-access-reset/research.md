---
date: 2026-12-30T15:12:26+01:00
researcher: adrian-romanski
git_commit: 729f7286c8107badb1e558b71f8489fbb3a1f66c
branch: feat/judge-invites-and-access-reset
repository: erc-mission-control
topic: "How to invite judges and reset their access (S-10, FR-003)"
tags: [research, auth, functions, roles]
status: complete
last_updated: 2026-12-30
last_updated_by: adrian-romanski
---

# Research: judge invites and on-site access reset

## Research Question

What does the app need so that the head judge can invite a judge by email with a role and tasks, and
create or reset access on site without email (issue #15)?

## Summary

- Accounts and the `role` claim can only be written with the Admin SDK, so this needs Cloud Functions.
  The runtime exists (F-02) with one HTTP function, `health`; nothing calls a function from the app yet.
- **The email provider blocker can be avoided.** Firebase Auth sends its own password-reset email
  (`sendPasswordResetEmail`), without SMTP. An account created by the head judge plus that email is an
  invite: the judge opens the link and sets a password.
- Tasks fit in a custom claim next to the role. The seed script already keeps claims it doesn't own.

## Detailed Findings

### Accounts and roles today

- The role is the `role` custom claim (`libs/data-access/src/lib/roles.ts:1-4`); `firestore.rules`
  authorizes on it.
- `tools/seed-judges/seed-judges.ts:151-181` creates or updates an account, marks the email verified and
  merges claims. Verified matters: a Google sign-in onto an unverified password account deletes its password
  (`context/deployment/deploy-plan.md`, Google sign-in), and run assignment in the rules requires
  `email_verified` (`firestore.rules`, `isAssigned`).
- Public sign-up is disabled in production, so accounts come from the Admin SDK.
- `AuthSession` reads the claim without a forced refresh (`auth-session.ts`, `lookupRole`), so a changed
  role applies when the ID token refreshes (up to an hour) or at the next sign-in.

### Who judges what

- A run names its judges by email (`judgeEmails`), and that decides who scores it. No rule reads tasks
  assigned to a person. S-11 needs them: a task main judge is responsible for one task.
- Task IDs have at most 40 characters (`competition.ts`, `id()`). All custom claims together may take
  1000 bytes, which leaves room for 20 task IDs.

### Functions

- `apps/functions/src/global-options.ts`: `europe-central2`, `maxInstances: 1`. The bundle keeps npm
  packages external and gets a generated `package.json`.
- `firebase.functions-test.json` starts only the Functions emulator (5101); `firebase.e2e.json` has no
  Functions emulator, and `environment.emulator.ts` no address for one.
- `firebase-admin` and `firebase-functions` are root dependencies already.

### App

- Closest view: `qualification-page` (gateway seam, states, `appField` forms, kitchen-sink state).
- `FIRESTORE` lives in a secondary entry point to stay out of the initial bundle; Functions can do the same.
- Home already reserves the place: "Judge invites, final approval and the results export will appear here."
- The service worker leaves `/__/**` alone, so Firebase's own password page works.

## Historical Context

- `context/changes/cloud-functions-runtime/plan.md`: F-02 was built for this slice and S-11.
- `context/foundation/infrastructure.md`, Risk Register: "Firebase has no built-in mailer" and "keep the
  on-site path as the fallback". Correct for custom mail; Auth's own account emails are the exception.

## Open Questions

- How long a password link stays valid is not stated in the docs that were found; it is said to be about an
  hour. The app must not depend on it, so a judge needs a way to ask for a new link.
- Whether the Functions service account may manage users in production. To check at the deploy.
- Firebase's limits page: 150 password-reset emails a day on Spark, 10,000 on Blaze (the project is on
  Blaze). Read from a translated page. About 25 judges are far below either.

## References

- https://firebase.google.com/docs/auth/limits
- https://support.google.com/firebase/answer/7000714 (email templates)
- https://firebase.google.com/docs/projects/service-accounts
