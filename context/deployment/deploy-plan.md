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

| Resource | State |
|---|---|
| Firebase project | `erc-mission-control` (display name "ERC Mission Control"), owner adrian.romanski1992 Google account |
| Hosting | Default site `erc-mission-control`, live at https://erc-mission-control.web.app (also `.firebaseapp.com`). Serves the Nx welcome page (no feature code yet). |
| Firestore | `(default)` database, Native mode, **`europe-central2` (Warsaw) — permanent** |
| Security rules | Deny-all (`allow read, write: if false`) — no client access until Auth + role claims ship |
| Indexes | None (`firestore.indexes.json` empty) |
| APIs enabled | `firestore.googleapis.com` (enabled with `gcloud services enable`) |
| Blaze | On since 2026-12-13 (console upgrade by the owner); one budget alert of 50 PLN |
| Cloud Functions | `health` (2nd gen, `nodejs24`, `europe-central2`, 256 MB, `maxInstances: 1`) at https://europe-central2-erc-mission-control.cloudfunctions.net/health |
| Auth | **Not set up** |

Hosting release history (for rollback):
- `versions/97b363bc2575ab14` — 2026-12-12 08:38 UTC — first release (index.html cached `max-age=3600`, superseded)
- `versions/1e51d1d0cfa24983` — 2026-12-12 08:39 UTC — **current**, fixed `no-cache` on the app shell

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
