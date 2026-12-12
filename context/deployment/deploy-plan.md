---
project: erc-mission-control
deployed_at: 2026-12-12
platform: Firebase (Hosting + Firestore)
firebase_project_id: erc-mission-control
firebase_project_number: 616767265519
billing_plan: Spark (free, no card)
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
| Functions / Auth / Blaze | **Not set up** |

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

- **Blaze plan + budget alerts (EUR 5 / EUR 20)**: needed for Cloud Functions and the email extension. This is a human-only console action.
- **Cloud Functions** (`nodejs24`, Nx `generatePackageJson`, `functions.source` in `firebase.json`).
- **Firebase Auth** + role custom claims; real security rules plus `@firebase/rules-unit-testing` in CI.
- **`firebase` SDK in `app.config.ts`** with `persistentLocalCache` + `persistentMultipleTabManager`.
- **Staging project** (`erc-mission-control-staging`) for PR preview channels, so previews don't share prod data.
- **CI auto-deploy on merge** (`tech-stack.md` `ci_default_flow`): needs a deploy service account or Workload Identity Federation plus a GitHub secret (a human approves key creation).
- Custom domain; SMTP provider for invite emails.
