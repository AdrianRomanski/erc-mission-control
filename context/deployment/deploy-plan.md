---
project: erc-mission-control
deployed_at: 2026-12-12
platform: Firebase (Hosting + Firestore)
firebase_project_id: erc-mission-control
firebase_project_number: 616767265519
billing_plan: Blaze (pay-as-you-go, billing account 014EDE-83CFC8-872349, PLN)
hosting_url: https://erc-mission-control.web.app
firestore_location: europe-central2
sources:
  - context/foundation/infrastructure.md
  - context/foundation/tech-stack.md
---

# First production deploy

Approved via Plan Mode on 2026-12-12; executed the same day. This file is the audit trail of what was supposed to happen and what actually happened.

## What is live

| Resource         | State                                                                                                                                                                                                                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Firebase project | `erc-mission-control` (display name "ERC Mission Control"), owner adrian.romanski1992 Google account                                                                                                                                                                                                                     |
| Hosting          | Default site `erc-mission-control`, live at https://erc-mission-control.web.app (also `.firebaseapp.com`). Serves the app: sign-in, day schedule and competition import.                                                                                                                                                             |
| Firestore        | `(default)` database, Native mode, **`europe-central2` (Warsaw) — permanent**                                                                                                                                                                                                                                            |
| Security rules   | Since 2026-12-22 (`909b3a2`): judges with a `role` claim read `editions` and `config/currentEdition`; only the head judge creates an edition. Everything else is denied |
| Indexes          | None (`firestore.indexes.json` empty)                                                                                                                                                                                                                                                                                    |
| APIs enabled     | `firestore.googleapis.com` (enabled with `gcloud services enable`)                                                                                                                                                                                                                                                       |
| Blaze            | On since 2026-12-13 (console upgrade by the owner); one budget alert of 50 PLN                                                                                                                                                                                                                                           |
| Cloud Functions  | `health` (2nd gen, `nodejs24`, `europe-central2`, 256 MB, `maxInstances: 1`) at https://europe-central2-erc-mission-control.cloudfunctions.net/health                                                                                                                                                                    |
| Auth             | Email/Password enabled (2026-12-14); public sign-up **disabled** (`client.permissions.disabledUserSignup`), accounts only via Admin SDK (`seed-judges`); Google provider enabled and used since S-01 Phase 6 (invited, seeded emails only); 2 seeded accounts (head judge, one judge); all seeded emails marked verified |
| Web app          | `ERC Mission Control`, appId `1:616767265519:web:0f206ce9f1f87efcd4991a`; public config committed in `apps/erc-mission-control/src/environments/environment.ts`                                                                                                                                                          |
| Browser API key  | Restricted (2026-12-14): referrers `https://erc-mission-control.web.app/*`, `https://erc-mission-control.firebaseapp.com/*`; APIs identitytoolkit, securetoken, firestore, firebaseinstallations                                                                                                                         |

Hosting release history (for rollback):

- `versions/97b363bc2575ab14` — 2026-12-12 08:38 UTC — first release (index.html cached `max-age=3600`, superseded)
- `versions/1e51d1d0cfa24983` — 2026-12-12 08:39 UTC — fixed `no-cache` on the app shell (Nx welcome page)
- `versions/4ea21c135a6bbf55` — 2026-12-14 18:28 UTC — S-01 judge sign-in (Email/Password)
- `versions/143fae22f90160ff` — 2026-12-14 19:19 UTC — S-01 Phase 6 Google sign-in (`authDomain` web.app)
- `versions/cef8451324777f3f` — 2026-12-22 16:37 UTC — **current**, S-07 day schedule and S-08 competition import (`909b3a2`)

## Repo files added

- `firebase.json`: hosting public dir `dist/apps/erc-mission-control/browser`, predeploy `npx nx build erc-mission-control`, SPA rewrite `** → /index.html`, headers (`**` → `no-cache`, `**/*.@(js|css)` → `public, max-age=31536000, immutable`; later rule wins), Firestore config, emulators (firestore 8080, hosting 5000, UI).
- `.firebaserc`: default project `erc-mission-control`.
- `firestore.rules`, `firestore.indexes.json`.
- `firebase-tools@^15` (15.39.0) as a dev dependency. Always call the CLI with `npx firebase`, not the global 14.x binary.
- `.gitignore`: `.firebase/`, `firebase-debug.log`, `firestore-debug.log`, `ui-debug.log`.

## Commands that were run

```bash
npm i -D firebase-tools@^15
npx firebase projects:create erc-mission-control --display-name "ERC Mission Control"
#   GCP project created; addFirebase poll timed out client-side (network), but a retry returned
#   409 ALREADY_EXISTS. Firebase had been attached; projects:list lagged.
gcloud services enable firestore.googleapis.com --project erc-mission-control
npx firebase firestore:databases:create "(default)" --location=europe-central2 --project erc-mission-control
npx firebase deploy --only hosting,firestore:rules,firestore:indexes --project erc-mission-control --non-interactive
#   first attempt failed on a transient network error at the indexes endpoint; the retry succeeded
npx firebase deploy --only hosting --project erc-mission-control --non-interactive   # header fix
```

## Deviations from the approved plan

1. Plan specified `Cache-Control: no-cache` on source `/index.html`. Firebase header rules match the **request path**, so `/` and SPA deep routes still got the default `max-age=3600`. Changed the source to `**` with the immutable JS/CSS rule after it, then redeployed.
2. The Firestore API had to be enabled explicitly before `firestore:databases:create`.

## Verification (passed 2026-12-12)

- `GET /` → 200, `cache-control: no-cache`
- `GET /some/deep/route` → 200, body contains `<app-root>` (SPA rewrite works)
- `GET /main-<hash>.js` → 200, `cache-control: public, max-age=31536000, immutable`
- Unauthenticated Firestore REST read → 403 (deny-all rules active)
- `firestore:databases:get` → `Location: europe-central2`, `FIRESTORE_NATIVE`
- `hosting:channel:list` → `live` channel at https://erc-mission-control.web.app

## Routine operations

- Deploy: `npx firebase deploy --only hosting,firestore:rules,firestore:indexes --non-interactive` (predeploy builds the app)
- Rollback Hosting: `npx firebase hosting:clone erc-mission-control:<version-id> erc-mission-control:live`, or use the console's Release history
- Rollback rules: `git checkout <sha> -- firestore.rules && npx firebase deploy --only firestore:rules`
- Local: `npx firebase emulators:start`

## Deferred (not deployed yet)

- Nothing from the first deploy remains deferred. Blaze, the budget and Functions are recorded below.
- **Cloud Functions** (`nodejs24`, Nx `generatePackageJson`, `functions.source` in `firebase.json`).
- **Firebase Auth** + role custom claims; real security rules plus `@firebase/rules-unit-testing` in CI.
- **`firebase` SDK in `app.config.ts`** with `persistentLocalCache` + `persistentMultipleTabManager`.
- **Staging project** (`erc-mission-control-staging`) for PR preview channels, so previews don't share prod data.
- **CI auto-deploy on merge** (`tech-stack.md` `ci_default_flow`): needs a deploy service account or Workload Identity Federation plus a GitHub secret (a human approves key creation).
- Custom domain; SMTP provider for invite emails.

## Functions deploy (2026-12-13)

Change `cloud-functions-runtime` (roadmap F-02); plan in `context/changes/cloud-functions-runtime/plan.md`. The deploy was approved by the owner before it ran.

### Billing

- The owner upgraded to Blaze in the Firebase console; `gcloud billing projects describe erc-mission-control` reports `billingEnabled: true`.
- Budget: **one budget of 50 PLN**, created by the owner in the console. The billing account is in PLN, not EUR.
- **Deviation:** the plan had two budgets, EUR 5 and EUR 20. The owner chose a single 50 PLN budget (about EUR 12). Budgets alert only; they do not cap spend.

### Commands that were run

```bash
npx firebase deploy --only functions --project erc-mission-control --non-interactive
#   enabled: cloudfunctions, cloudbuild, artifactregistry, firebaseextensions, run, eventarc
#   created health(europe-central2), Node.js 24 (2nd Gen)
#   exited 1 only because no Artifact Registry cleanup policy existed (the function was already live)
npx firebase functions:artifacts:setpolicy --project erc-mission-control --location europe-central2 --days 1 --force
#   gcf-artifacts in europe-central2 deletes container images older than 1 day
```

### Deviations

1. The deploy exited 1 after creating the function, because it could not set the Artifact Registry cleanup policy non-interactively. The owner approved the 1-day policy, which was set separately. Future deploys should exit 0.
2. The CLI also enabled `firebaseextensions.googleapis.com`. It wasn't in the plan's API list, and nothing uses it yet.

### Verification (passed 2026-12-13)

- `GET /health` returns `HTTP/2 200` with `{"status":"ok","version":"0.0.1"}`.
- `POST /health` returns `405`.
- `npx firebase functions:list` shows `health`, v2, https, `europe-central2`, 256 MB, `nodejs24`.

### Routine operations (Functions)

- **Deploy** (manual, needs owner approval): `npx firebase deploy --only functions --project erc-mission-control --non-interactive`. The predeploy step runs `npx nx build functions`.
- **Rollback:** `git checkout <sha> && npx firebase deploy --only functions`, or remove the function with `npx firebase functions:delete health --region europe-central2`.
- **Logs:** `npx firebase functions:log --only health --project erc-mission-control`.

## Judge sign-in rollout (2026-12-14, S-01)

Change `judge-sign-in`, Phase 5. Owner-approved; console steps by the owner, CLI steps from this repo.

### What was done

1. Console (owner): Authentication → Get started; Email/Password and Google providers enabled.
2. `npx firebase apps:create WEB "ERC Mission Control" --project erc-mission-control`, config from `apps:sdkconfig` committed to `environment.ts` (public by design, `context/foundation/infrastructure.md`).
3. Browser API key restricted: `gcloud services api-keys update 7eccda5e-1861-4e3d-a8d2-104c17fe4763 --allowed-referrers=… --api-target=service=…` (4 APIs, 2 referrers). Without the app referrer the key now gets `403`.
4. Sign-up disabled: `PATCH identitytoolkit.googleapis.com/admin/v2/projects/erc-mission-control/config?updateMask=client.permissions.disabledUserSignup` with `{"client":{"permissions":{"disabledUserSignup":true}}}`. A public `accounts:signUp` now returns `400 ADMIN_ONLY_OPERATION`.
5. ADC: `gcloud auth application-default login` + `gcloud auth application-default set-quota-project erc-mission-control`.
6. Seed (owner, password never left their machine): `npx nx run seed-judges:seed -- --file=tools/seed-judges/judges.prod.local.json --project=erc-mission-control` → `created … role=headJudge`. The `--` is required; a bare `--project` is consumed by Nx.
7. `npx firebase deploy --only hosting,firestore:rules --project erc-mission-control --non-interactive` → release `4ea21c135a6bbf55` (rules unchanged, deny-all).

### Verification (2026-12-14)

- Live `index.html` serves `main-BRRZ6YMR.js`, which contains the production Firebase config.
- Unauthenticated Firestore REST read → `403`.
- Head judge sign-in on the live site, and session after closing and reopening the phone browser: owner manual check (plan Progress 5.5, 5.6).

### Routine operations (Auth)

- **Add/update judges** until S-10: edit a gitignored `tools/seed-judges/*.local.json`, then the seed command above (idempotent; claim changes apply after the judge signs in again).
- **Rollback Hosting:** `npx firebase hosting:clone erc-mission-control:live erc-mission-control:live --version 1e51d1d0cfa24983` (or redeploy an older commit).
- **Re-enable sign-up** only together with a slice that needs it; the app relies on admin-created accounts.

### Google sign-in (2026-12-14, S-01 Phase 6)

1. OAuth web client ("Web client (auto created by Google Service)"): owner added the authorized redirect URI `https://erc-mission-control.web.app/__/auth/handler`. This was needed because `authDomain` is now `erc-mission-control.web.app`, so the popup handler is same-site on mobile Safari. It must exist before any deploy that uses this authDomain.
2. Seed (owner): same command as above. The seed now sets `emailVerified: true` on every account; Google sign-in onto an unverified password account would delete its password. Head judge re-seeded as verified, plus the owner's Google email as `judge`. `"password": null` creates a Google-only judge.
3. `npx firebase deploy --only hosting --project erc-mission-control --non-interactive` → release `143fae22f90160ff` (the first attempt hit a transient Hosting API error; the retry succeeded).
4. Verified: `/__/auth/handler` → 200; seeded Google account signed in on the owner's phone onto the same uid with role `judge` intact (`google.com` linked, verified password kept); no uninvited account created. Details in `context/changes/judge-sign-in/spike-google-linking.md`.
5. Rollback: `npx firebase hosting:clone erc-mission-control:live erc-mission-control:live --version 4ea21c135a6bbf55` (email-only build). Google linking already done stays linked; that is harmless.

## Day schedule rollout (S-07) — released with S-08 on 2026-12-22

**Superseded:** S-07 went live together with S-08 (next section). The seed steps below were not run
and the rules described here never went live: the schedule now belongs to an imported edition.

Change `next-team-and-day-schedule` (PR #9). Kept for the record.

### What goes live

- `firestore.rules`: `schedule/{slotId}` readable by any signed-in user whose ID token carries a
  `role` claim (`judge`, `taskMainJudge`, `headJudge`); no client writes. Everything else stays
  deny-all.
- Hosting: home shows the judge's next team (countdown) and the day schedule.
- No index: the app queries one field (`startsAt` range + `orderBy('startsAt')`).

### Steps

1. Deploy app and rules (predeploy builds the app):
   `npx firebase deploy --only hosting,firestore:rules --project erc-mission-control --non-interactive`
2. Write the day to a gitignored file, e.g. `tools/seed-schedule/day-1.local.json`, in the format of
   `tools/seed-schedule/schedule.emulator.json` (judge emails must match the seeded accounts,
   lowercase).
3. Seed it with venue times (ADC with quota project `erc-mission-control`, as for `seed-judges`):
   `TZ=Europe/Warsaw npx nx run seed-schedule:seed -- --file=tools/seed-schedule/day-1.local.json --project=erc-mission-control --date=YYYY-MM-DD`
   The run replaces every slot that starts on that date; re-running the same file is a no-op.

### Verification

- Unauthenticated REST read is refused:
  `curl -s -o /dev/null -w '%{http_code}\n' 'https://firestore.googleapis.com/v1/projects/erc-mission-control/databases/(default)/documents/schedule'` → `403`.
- A seeded judge signs in on a phone and sees their next team with the right minutes and the
  other judge; a judge without runs that day sees "You have no runs today."
- `npx firebase firestore:indexes --project erc-mission-control` still lists no composite index.

### Rollback

- Hosting: `npx firebase hosting:clone erc-mission-control:live erc-mission-control:live --version 143fae22f90160ff`
- Rules: restore the deny-all rules from the commit before PR #9
  (`git show 409ace9:firestore.rules > firestore.rules`), then
  `npx firebase deploy --only firestore:rules --project erc-mission-control`.
- Data: re-seed the date with an empty array (`[]`) to delete that day's slots.

## Competition import rollout (S-08) — deployed 2026-12-22

Change `competition-import` (issue #7, PR #20). Owner approved the deploy; run from `main` at
`909b3a2`. App and rules went out in one command, release `cef8451324777f3f`. No competition has been
imported yet (step 2).

Checked after the deploy: the live site serves the new build; a signed-out visit to
`/competition/import` ends on the login page without errors in desktop Chromium and iPhone WebKit;
signed-out reads of `config/currentEdition`, `editions` and `schedule`, and a signed-out write, return
`403`. Still open: the owner signs in as head judge on a phone and opens home and the import page.

### What goes live

- `firestore.rules`: `editions/{id}` with `teams`, `tasks` and `schedule`, and
  `config/currentEdition`. Readable with a `role` claim. Only the head judge creates an edition,
  with all its content at once; nothing in an edition can be changed or deleted.
- The old flat `schedule` collection is no longer readable or read. **If the S-07 runbook above was
  already run**, its slots stop showing: import the competition, or seed the day again.
  The seed works only until the first import; after that it refuses to run.
- Hosting: "Import competition" on the head judge's home. No index and no Cloud Function.

### Steps

1. Deploy the app and the rules together:
   `npx firebase deploy --only hosting,firestore:rules --project erc-mission-control --non-interactive`
2. The head judge signs in, opens Import competition, downloads the template, fills it in and
   imports it. Judge emails must be the ones they sign in with.

### Verification

- Unauthenticated read is refused (`403`):
  `curl -s -o /dev/null -w '%{http_code}\n' 'https://firestore.googleapis.com/v1/projects/erc-mission-control/databases/(default)/documents/config/currentEdition'`
- A judge with a run on the day sees it on home, with the right minutes.

### Rollback

- A wrong import: correct the file and import it again; the newest import is the current edition.
- To return to an earlier edition: in the Firebase console, set `config/currentEdition` to that
  edition's `editionId` and `name`.
- App and rules, back to the 14 December release (sign-in only, deny-all rules). Do both:
  `npx firebase hosting:clone erc-mission-control:live erc-mission-control:live --version 143fae22f90160ff`,
  then `git show 409ace9:firestore.rules > firestore.rules` and
  `npx firebase deploy --only firestore:rules --project erc-mission-control`.

## Competition editing rollout (S-09) — prepared, not yet run

Change `competition-editing` (issue #8). Owner runs every step; nothing below has been executed.

### What goes live

- `firestore.rules`: the head judge can correct the current edition's teams, tasks and runs. Every
  edit raises the edition's `revision` by one; a changed rule raises the task's `rulesVersion`.
  Past editions stay unchangeable. No index, no Cloud Function and no data migration.
- Hosting: "Edit competition" on the head judge's home.

### Steps

1. Deploy the app and the rules together:
   `npx firebase deploy --only hosting,firestore:rules --project erc-mission-control --non-interactive`
2. After the first import, the head judge renames a task that has many runs, then renames it back.
   One such edit writes every run of the task, and that size is proven only on the emulator.

### Verification

- Both renames report "Saved", and a judge's open schedule shows each new name without a reload.
- A judge who isn't head judge sees no "Edit competition", and `/competition/edit` sends them home.

### Rollback

- Roll back both together: clone the Hosting release that was live before this one, and deploy
  `firestore.rules` from its commit. The older app can read edited data.
- A wrong edit: correct it again in the app. There is no edit history.

## Science tasks rollout (S-04) — prepared, not yet run

Change `science-tasks-scoring` (issue #12). Hosting only: rules, indexes, functions and stored data don't
change. It needs S-02's rollout below, and can go out together with it.

- Before importing, the head judge downloads the new template or adds three columns to the Items sheet: Unit,
  Bands, Compare with. A file without them still imports, but its bands stay marks that judges work out.
- Check: score a Sampling run with 30 g of regolith and a rover reading of 37 g; it gives 10 and 6 points.
- Rollback: as for S-02. An older app can't open a competition with the new item types, so also set
  `config/currentEdition` back to an edition without them.

## Navigation and remaining tasks rollout (S-05) — prepared, not yet run

Change `navigation-and-remaining-tasks-scoring` (issue #13). Hosting only, like S-04, and can go out together with it.

- Before importing, the head judge downloads the new template or adds two columns to the Items sheet: Formula and
  Lowest points. A file without them still imports, but distance and mass stay marks that judges work out.
- Each waypoint is an item of its own. Additional Points needs a run in the schedule for each team.
- Check: a waypoint at 1.5 m gives 21 points, a rover of 70.5 kg gives 19 and one of 80 kg gives -10.
- Rollback: as for S-04. An older app can't open a competition with a `formula` item.

## Probing scoring rollout (S-02) — prepared, not yet run

Change `probing-run-scoring` (issue #10). Owner runs every step; nothing below has been executed. It can
go out together with S-09.

### What goes live

- `firestore.rules`: a judge writes and reads their own score of a run they are assigned to, in the
  current edition. A change of points needs the head judge's answer, stored with it. A run with a score
  can't be deleted. No index, no Cloud Function and no data migration.
- Hosting: "Score this run" on home, the scoring screen, and a **service worker**, so that the app opens
  without a network. A device needs one visit online after the deploy before that works.

### Steps

1. Deploy the app and the rules together:
   `npx firebase deploy --only hosting,firestore:rules --project erc-mission-control --non-interactive`
2. On each kind of judge device: sign in, wait on home for half a minute, switch on airplane mode, close
   the app and open it again. Score a run, submit it ("Waiting to sync"), then switch airplane mode off
   ("Sent to the jury").

### Verification

- `curl -sI https://erc-mission-control.web.app/ngsw-worker.js` shows `cache-control: no-cache`.
- Google sign-in still works on a phone that has the service worker (`/__/auth/handler` bypasses it).
- Unauthenticated read of `editions/<id>/scores/<any>` → `403`.

### After later deploys

An open app keeps its version until it is reloaded. Home shows "A new version of the app is ready" once
the new one is on the device. Avoid deploys during runs.

### Rollback

- **Don't clone a Hosting release from before the service worker.** Devices would keep the version they
  have: the SPA rewrite answers `ngsw.json` with a page, so the worker never learns that it is gone.
  Instead, deploy the older commit with Angular's `safety-worker.js` in it, named `ngsw-worker.js`:
  `git checkout <sha>`, copy `node_modules/@angular/service-worker/safety-worker.js` to
  `apps/erc-mission-control/public/ngsw-worker.js`, add the `ngsw-worker.js` header from this
  `firebase.json`, then deploy Hosting. It removes the worker from each device at its next visit.
- Rules: deploy `firestore.rules` from the same commit. Scores already stored stay, but no app reads
  them. Scores still waiting on phones are refused; they stay on the device.

## Judge invites and access rollout (S-10) — prepared, not yet run

Change `judge-invites-and-access-reset` (issue #15). Owner runs every step; nothing below has been executed. Functions and
Hosting; no rules, index or data migration. Deploy the functions first: the new page calls them.

### What goes live

- Functions `listJudges`, `inviteJudge`, `updateJudge`, `resetJudgeAccess`. They answer anybody's request (callables are
  public by design) and refuse everyone but a current head judge.
- Hosting: "Judges and access" on the head judge's home, "Email me a link to set a password" on the login page, and a
  way to the login page when a session is ended from outside.

### Before the deploy (Firebase console, Authentication)

1. Templates → Password reset: set the sender name and a subject that also fits an invite, e.g. "Set your password for
   ERC Mission Control". Until then an invite reads like a password reset.
2. Settings → Authorized domains: `erc-mission-control.web.app` is listed. The link returns there; without it no email is sent.
3. Settings → User actions: email enumeration protection is on, so nobody can find out who is invited, and record it here.

### Steps

1. `npx firebase deploy --only functions --project erc-mission-control --non-interactive`
2. `npx firebase functions:list --project erc-mission-control` shows the four functions and `health`.
3. The functions' service account must be allowed to manage users. Which account:
   `gcloud run services describe listjudges --region europe-central2 --project erc-mission-control --format='value(spec.template.spec.serviceAccountName)'`.
   If the page can't load the judges and the logs show a missing permission, grant it `roles/firebaseauth.admin`.
4. `npx firebase deploy --only hosting --project erc-mission-control --non-interactive`

### Verification

- A signed-out call is refused (`401`):
  `curl -s -o /dev/null -w '%{http_code}\n' -X POST -H 'Content-Type: application/json' -d '{"data":{}}' https://europe-central2-erc-mission-control.cloudfunctions.net/listJudges`
- The head judge sees the seeded accounts, invites an address of their own by email, sets a password from the link on a phone
  and signs in. Look in the spam folder too.
- The head judge resets that account and signs in with the password shown. Then set it to "No access".

### Rollback

- Hosting: as for S-02, never clone a release from before the service worker.
- `npx firebase functions:delete listJudges inviteJudge updateJudge resetJudgeAccess --region europe-central2 --project erc-mission-control`.
  Accounts, roles and passwords stay valid; `seed-judges` works as before.
