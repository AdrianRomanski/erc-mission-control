# Judge Invites and On-Site Access Reset Implementation Plan

## Overview

The head judge gets a "Judges and access" page. They invite a judge by email with a role and tasks, or create
the access on the spot with a password shown once. They can change a judge's name, role and tasks, send a new
link, and reset a password without email. This replaces the seed script for everyone but the first head judge.

## Current State Analysis

Accounts and roles are written only by `tools/seed-judges` with the Admin SDK. The Functions runtime has one
function, `health`. The app never calls a function. See `research.md`.

## Desired End State

On the emulators, a head judge invites a judge, the judge sets a password from the emailed link, signs in and has
the right role. With no email at all, the head judge creates or resets access and the judge signs in with the
password shown. Nobody but a current head judge can do any of this.

### Key Discoveries:

- Firebase Auth sends password emails itself, so no email provider is needed (`research.md`).
- Emails must be marked verified: Google sign-in and run assignment depend on it.
- A new password signs the judge out on other devices. Scores in `LocalScores` stay on the device and go out
  after the same account signs in again.

## What We're NOT Doing

- No SMTP provider and no invite text of our own. The email is Firebase's password email; its subject and sender
  name are set in the Firebase console.
- No new meaning for tasks yet. They are stored and shown; the schedule still decides who scores a run. S-11
  and S-13 use them.
- No deleting of accounts: scores name their judge. "No access" removes the role instead.
- No changing of a judge's email: runs name judges by it.
- No Firestore collection of judges and no change to `firestore.rules`.
- No production deploy; the runbook is prepared for the owner.

## Implementation Approach

Four callable functions work directly on Firebase Auth, which stays the only place where accounts, roles and
tasks (`role` and `tasks` claims) are stored. The app reads the list through a function too, so accounts made by
the seed script show up without a migration. The invite email is sent from the head judge's browser with the
client SDK after the account exists.

## Critical Implementation Details

- **Authorization:** an ID token stays valid for up to an hour after a role is taken away. Each function therefore
  reads the caller's account and checks the role there, and refuses a token issued before a revocation.
- **Self-lockout:** a head judge can't change their own role or reset their own password here, so there is
  always one left.
- **Invited accounts always get a random password**, also for an email invite. It replaces any password set
  by someone else, and makes the reset email work for every account. Inviting an existing account again also unlinks
  its Google account and ends its sessions.
- **A verified email is never assumed:** only an invite vouches for an email. A reset refuses an unverified one,
  because runs name judges by email and a user can change their own.
- **State sequencing:** when the email fails, the account exists. The page must say so and offer to send again.

## Phase 1: Functions for judge accounts

### Overview

The contract and the functions, proven against the Auth emulator.

### Changes Required:

#### 1. Contract

**File**: `libs/data-access/src/lib/judge-access.ts` (+ spec), exported from `src/index.ts`

**Intent**: One definition of what the app sends and the functions accept.

**Contract**: Types for `JudgeAccount` (`uid`, `email`, `name`, `role | null`, `tasks`, `lastSignInAt | null`),
the requests and answers of each function; `parseInvite`, `parseUpdate` returning the cleaned request or a list of
problems; `MAX_JUDGE_TASKS = 20`. Pure, erasable TypeScript, like `roles.ts`. Email lowercase. Tasks only for `judge` and
`taskMainJudge`.

#### 2. Functions

**File**: `apps/functions/src/judges.ts`, `apps/functions/src/password.ts` (+ specs), `apps/functions/src/main.ts`

**Intent**: The privileged operations.

**Contract**: Callables `listJudges`, `inviteJudge`, `updateJudge`, `resetJudgeAccess`. `inviteJudge` refuses an email
that already has a role (`already-exists`). `updateJudge` with `role: null` removes access and revokes sessions. Claims
of other slices are kept. Passwords have 12 characters without look-alikes, come from `node:crypto`, and are never logged.

#### 3. Emulator test

**File**: `apps/functions/smoke/judges.smoke.spec.ts`, `firebase.functions-test.json`, `apps/functions/project.json`

**Intent**: Prove the built bundle over HTTP with real tokens from the Auth emulator.

**Contract**: The Auth emulator joins the Functions emulator on its own port (9390).

### Success Criteria:

#### Automated Verification:

- Unit and emulator tests pass: `npx nx test functions`
- Contract tests pass: `npx nx test data-access`
- The generated `package.json` lists only what the functions use: `npx nx build functions`

---

## Phase 2: Judges page and password link

### Overview

The head judge's page, and a way for a judge to get a new link.

### Changes Required:

#### 1. Functions client

**File**: `libs/data-access/functions/src/index.ts` (+ spec, `ng-package.json`), `firebase-app.ts`, `tsconfig.base.json`,
`apps/erc-mission-control/src/environments/*`, `firebase.json`

**Intent**: A `FUNCTIONS` token like `FIRESTORE`, in its own entry point, for `europe-central2`, with an emulator address.

**Contract**: Import path `@erc-mission-control/data-access/functions`. Local emulator port 5001.

#### 2. Judges page

**File**: `apps/erc-mission-control/src/app/judges/` (`judges-gateway`, `judges-page`, `judge-form`), `app.routes.ts`, `home/home.html`

**Intent**: List, invite, edit, send link, reset. A password is shown once in a panel until dismissed.

**Contract**: When an answer gets lost (`internal`, `deadline-exceeded`, `unavailable`), the page says that the result is
unknown, loads the list again and points to "Reset access"; calls time out after 30 s. Route `/judges`,
`signedInAsHeadJudge`. Loading, empty-tasks, error and saving states. Focus moves to
what replaces a used button. Tasks come from the current edition; a stored task it doesn't have stays selectable.

#### 3. Password link on the login page

**File**: `auth/password-link.ts`, `login/`

**Intent**: A judge whose link has expired, or who forgot the password, asks for a new one.

**Contract**: The answer is the same whether or not the email has an account. The link, here and in the invite, returns
to `<origin>/login`. Changes the four `login` baselines.

#### 4. Signed out from outside

**File**: `auth/auth-session.ts`, `app.ts`, `login/`

**Intent**: A reset ends a judge's session within an hour, maybe while they score. Today the page stays open and stops
saving.

**Contract**: When the session ends without the judge signing out, the app goes to login and says that scores on
this device are kept.

#### 5. Kitchen sink

**File**: `kitchen-sink/judges-state.ts`, `kitchen-sink.ts`, `kitchen-sink.html`

**Intent**: Every state of the page, fed by a fake gateway.

**Contract**: States: list, form, password, loading, error.

### Success Criteria:

#### Automated Verification:

- Unit tests pass: `npx nx run-many -t test -p erc-mission-control data-access`
- Lint passes: `npx nx run-many -t lint`
- The production build stays within its budgets: `npx nx build erc-mission-control`

---

## Phase 3: End-to-end proof and documentation

### Overview

The flows across app, functions and Auth, the screenshot gate, and the owner's runbook.

### Changes Required:

#### 1. E2E

**File**: `apps/erc-mission-control-offline-e2e/` (`src/judges.spec.ts`, `playwright.config.mts`, `project.json`), `firebase.e2e.json`,
`src/visual.spec.ts-snapshots/`

**Intent**: On-site create, email invite through the emulator's link, reset, and removal, on both browsers.

**Contract**: Functions emulator on 5190, with its Eventarc and Tasks ports pinned; the e2e target builds the functions first
and its cache depends on them; global setup waits for the functions. Emails are unique per project and retry, and
seeded accounts are never changed.

#### 2. Documentation

**File**: `AGENTS.md`, `context/deployment/deploy-plan.md`, `context/foundation/infrastructure.md`, `context/foundation/roadmap.md`

**Intent**: The rules for the next agent, the deploy runbook, and the settled email question.

**Contract**: The runbook covers the service account's rights, the console's email template, deploy order and rollback.

### Success Criteria:

#### Automated Verification:

- The whole CI gate passes: `npx nx run-many -t lint test build e2e`

#### Manual Verification:

- After the production deploy, an invited judge gets the email, sets a password and signs in on a phone
- After the production deploy, the head judge resets a judge's access and the judge signs in with the password shown

---

## Testing Strategy

### Unit Tests:

- Request parsing, password alphabet, page states and error messages, the login link.

### Integration Tests:

- Callables over HTTP: every role and a signed-out caller refused, a demoted head judge with an old token refused,
  own role and own password refused, foreign claims kept, old password and sessions dead after a reset.

## Migration Notes

None. Seeded accounts appear in the list as they are, without tasks. Rollback: deploy the older Hosting release and
delete the four functions; accounts and claims stay valid.

## References

- Research: `context/changes/judge-invites-and-access-reset/research.md`
- Similar view: `apps/erc-mission-control/src/app/qualification/`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Functions for judge accounts

#### Automated

- [x] 1.1 Unit and emulator tests pass: `npx nx test functions` — a5fd4aa
- [x] 1.2 Contract tests pass: `npx nx test data-access` — a5fd4aa
- [x] 1.3 The generated `package.json` lists only what the functions use: `npx nx build functions` — a5fd4aa

### Phase 2: Judges page and password link

#### Automated

- [x] 2.1 Unit tests pass: `npx nx run-many -t test -p erc-mission-control data-access` — acda6d9
- [x] 2.2 Lint passes: `npx nx run-many -t lint` — acda6d9
- [x] 2.3 The production build stays within its budgets: `npx nx build erc-mission-control` — acda6d9

### Phase 3: End-to-end proof and documentation

#### Automated

- [x] 3.1 The whole CI gate passes: `npx nx run-many -t lint test build e2e` — c33f60b

#### Manual

- [ ] 3.2 After the production deploy, an invited judge gets the email, sets a password and signs in on a phone
- [ ] 3.3 After the production deploy, the head judge resets a judge's access and the judge signs in with the password shown
