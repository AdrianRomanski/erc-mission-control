---
project: erc-mission-control
researched_at: 2026-12-08
recommended_platform: Firebase (Hosting + Firestore + Auth + Cloud Functions 2nd gen)
runner_up: Cloudflare (Workers static assets + D1 + Durable Objects)
context_type: mvp
tech_stack:
  language: TypeScript
  framework: Angular 22 (client-side SPA, no SSR) in an Nx 24 workspace
  runtime: Browser (SPA) + Node.js 24 (Cloud Functions)
---

## Recommendation

**Deploy on Firebase.**

**Decision (2026-12-12):** proceed with the leader (Firebase); cross-check risks absorbed into the Risk Register. First deploy recorded in @context/deployment/deploy-plan.md.

Firebase is the only candidate that ships the PRD's hardest requirements as managed, GA primitives: offline-first writes with automatic sync (Firestore persistent local cache), realtime updates (Firestore listeners), invite-only auth with admin-created accounts (Firebase Auth + Admin SDK), and a Warsaw region (`europe-central2`) for both data and functions. It tied Cloudflare on the five agent-friendly criteria (5/5 Pass) and won the tie on the interview answers: cost minimization (expected ~EUR 0/month at ~25 judges, inside every free quota) and existing hands-on familiarity with Firebase. Persistent connections are satisfied by Firestore's managed realtime channel, so no always-on server process is needed.

This choice settles the open backend/data-layer decision in @context/foundation/tech-stack.md (which listed NestJS or hosted Postgres as options and "self-host" as the target). Re-run `/10x-tech-stack-selector` or amend `tech-stack.md` so both contracts agree.

## Platform Comparison

Interview answers (2026-12-08): persistent connections **required**; **minimize cost**; familiar with **Google Firebase**; **single region** (EU venue); **external providers fine**.

Hard filter (persistent connections required) dropped Vercel and Netlify. Firebase was added to the default pool because of the familiarity answer.

| Platform | CLI-first | Managed/Serverless | Agent-readable docs | Stable deploy API | MCP / Integration | Total | Est. cost/mo |
|---|---|---|---|---|---|---|---|
| Firebase | Pass | Pass | Pass | Pass | Pass | 5/5 | ~EUR 0 (Blaze, inside free quotas) |
| Cloudflare | Pass | Pass | Pass | Pass | Pass | 5/5 | $0–5 |
| Railway | Partial | Pass | Pass | Pass | Pass | 4.5/5 | ~$5–8 (Hobby) |
| Render | Partial | Pass | Pass | Pass | Pass | 4.5/5 | ~$14–15 |
| Fly.io | Pass | Partial | Pass | Pass | Partial | 4/5 | ~$3–4 net of $5 credit |
| Vercel | Pass | Partial | Pass | Pass | Pass | filtered | ~$20 (Pro; Hobby is non-commercial) |
| Netlify | Partial | Pass | Pass | Pass | Pass | filtered | $0–20 |

**Firebase** — `firebase deploy`, preview channels, `hosting:clone` rollback and `functions:log` cover the loop from CLI; fully serverless with Firestore, Auth, Functions and Hosting in one project; `firebase.google.com/llms.txt` plus `.md.txt` per page; non-interactive CLI and Hosting REST API; MCP server built into firebase-tools (GA per Oct 2025 blog post; docs page carries no GA label). Classic Hosting (not App Hosting) is the documented fit for a no-SSR SPA.

**Cloudflare** — `wrangler deploy` / `rollback` / `tail` / `versions`; D1 (EU jurisdiction), Durable Objects with WebSocket Hibernation, Queues, Cron all GA; `llms.txt` and `/index.md` per page; official hosted MCP servers. Gaps for this PRD: no auth service (must be built), Email Sending is **beta** (checked 2026-12-08) and Free plan sends only to verified addresses, offline sync must be built by hand. Pages is effectively superseded by Workers static assets for new projects.

**Railway** — `railway up` / `logs` / `redeploy`, but rollback is dashboard-only. Postgres, Redis, cron, volumes GA; hosted MCP GA. Only EU region is Amsterdam (Hobby/Trial required); no static host (SPA served from a Caddy container); Nx not auto-detected.

**Render** — strong MCP (GA; Blueprint tools **public alpha**) and llms.txt, Frankfurt region, Postgres/cron/workers co-located. Rollback is API/dashboard only; Free web services sleep after 15 min and Free Postgres expires after 30 days, so the usable setup costs ~$14–15/mo — penalized under cost minimization.

**Fly.io** — excellent `flyctl` and docs (GitHub source); WebSockets GA; cheapest Postgres route (MPG Developer $4/mo). Managed Postgres v2 GA **unconfirmed** (announced "heading to GA" 2026-07-20); no Warsaw region (use `fra`); no native rollback command (redeploy previous image); hosted MCP possibly **beta** (unconfirmed).

**Vercel** (filtered) — WebSockets exist (public beta 2026-06-22, docs now unlabelled) but each connection is cut at function max duration (300 s Hobby / 800 s Pro); Queues and Schedules **beta**; Hobby forbids commercial use.

**Netlify** (filtered) — Functions cannot hold WebSockets; long-running **Netlify Server is Early Access** (2026-11-10), scales to zero after ~5 min idle, 30 min connection cap on Free; EU function region needs Pro.

### Shortlisted Platforms

#### 1. Firebase (Recommended)

Covers offline-first scoring, realtime, invite-only auth and a Warsaw region with GA managed services and zero ops; expected bill rounds to zero; the developer already knows it. Trade-off: NoSQL data model and vendor lock-in versus the stated PostgreSQL leaning.

#### 2. Cloudflare

Equal on agent-friendliness and nearly equal on cost, with a SQL database (D1, SQLite-based) and true WebSockets via Durable Objects. Second because auth, offline sync and email delivery would all be custom-built, and Email Sending is still beta — a large slice of a 10-week after-hours budget.

#### 3. Railway

Cheapest path that keeps the conventional NestJS + PostgreSQL architecture with persistent processes. Third because rollback is dashboard-only, the only EU region is Amsterdam, the SPA needs its own container, and offline sync/auth remain custom work.

## Anti-Bias Cross-Check: Firebase

### Devil's Advocate — Weaknesses

1. Firestore's offline persistence is a cache, not a guaranteed outbox: pending writes live in IndexedDB and are lost if the user clears site data, uses private browsing, or the browser evicts storage (Safari is aggressive). The PRD requires that no entered score or feedback is ever lost.
2. Workflow invariants (feedback required before submit, approval locks a submission, submitted → approved transitions) end up in Firestore security rules. When a judge writes offline against a submission that was approved meanwhile, the server rejects the write on sync and the client silently rolls back the local change.
3. Totals, rankings and export are aggregations over a NoSQL store — done client-side or in Functions — and abandoning Firestore later for the preferred PostgreSQL means migrating data and rewriting every rule.
4. Functions and the email extension require the Blaze plan with a card attached; budgets only alert, and spend-cap budgets are **Preview** (checked 2026-12-08) and do not cover Firestore — a runaway listener or write loop bills before anyone notices.
5. AngularFire has no stable Angular 22 release (latest 21.0.0 supports `^21.2`; 22.0.0 is rc), so the modular `firebase` SDK must be wired into Angular by hand, and the Firestore SDK weighs on the 1 MB initial-bundle error budget in @apps/erc-mission-control/project.json.

### Pre-Mortem — How This Could Fail

At the finals the venue Wi-Fi dropped for forty minutes. Judges kept scoring, exactly as designed. Two of them used iPads in Safari, in a normal tab rather than an installed app, and their pending writes sat in IndexedDB that nobody had tested under storage pressure. One device reloaded; its scores came back, but the task main judge had bulk-approved the task in the meantime, so the security rules rejected the late writes on reconnect and the UI showed nothing. The discrepancy surfaced only at results export, when totals disagreed with the paper backup. Rankings had been computed client-side from partially synced data, so different judges saw different leaderboards during the event. Afterwards the team tried to move to PostgreSQL for proper reporting, and exporting Firestore documents plus rewriting the rules logic consumed the remaining budget. The wrong assumptions: that Firestore's offline cache is a durable outbox, that security rules are a sound place for workflow state, and that an outage drill on real venue devices was optional.

### Unknown Unknowns

- A Firestore write made offline never resolves its promise until the server acknowledges it; `await`-ing `setDoc` in an offline flow hangs the UI. Treat the local snapshot (`hasPendingWrites`) as the confirmation signal instead.
- Firestore's database location is permanent: it must be created in `europe-central2` (Warsaw) from day one for GDPR — it cannot be moved later.
- Firebase does not send email itself: the Trigger Email extension (`firestore-send-email` v0.2.11) needs an external SMTP provider, and Auth emails come from `noreply@<project>.firebaseapp.com` until a custom domain is configured.
- `firebase deploy` for Functions expects a self-contained directory with its own `package.json`; in an Nx workspace the functions project must build to an output that includes a generated `package.json` (Nx `generatePackageJson`), and the Functions runtime must be pinned to `nodejs24` (GA; `nodejs26` is beta, Node 20 deprecated 2026-04-30).
- Firestore web offline persistence is off by default and must be enabled with `persistentLocalCache` + `persistentMultipleTabManager`; it is supported only in Chrome, Safari and Firefox.

## Operational Story

- **Preview deploys**: `firebase hosting:channel:deploy pr-<number> --expires 7d` produces a temporary preview URL per PR (via the `FirebaseExtended/action-hosting-deploy` GitHub Action or CLI); preview channels share the production Firestore/Auth, so point previews at a separate Firebase project (staging) before exposing real data; fork PRs get no secrets and therefore no preview.
- **Secrets**: CI deploy credential is a service-account key or Workload Identity Federation stored in GitHub Secrets; runtime secrets (SMTP credentials for email) live in Cloud Secret Manager via `firebase functions:secrets:set SMTP_PASSWORD`; Firebase web config is public by design and is committed in the Angular environment file; rotate by setting a new secret version and redeploying functions.
- **Rollback**: Hosting — `firebase hosting:clone <site>:<previous-version-id> <site>:live` (or one click in the console), takes seconds; Functions — redeploy the previous git commit (`git checkout <sha> && firebase deploy --only functions`), minutes; Firestore data and security rules changes are not rolled back by a Hosting rollback — redeploy rules from the previous commit with `firebase deploy --only firestore:rules`, and data fixes need a script.
- **Approval**: a human approves production deploys (merge to `main`), changes to `firestore.rules`, deleting or creating Firestore databases/indexes, upgrading the billing plan, rotating the service-account key, and creating judge accounts in production; an agent may unattended run the emulators, deploy preview channels to the staging project, and read logs.
- **Logs**: `firebase functions:log --only <fn>` for recent function logs; `gcloud logging read 'resource.type="cloud_run_revision"' --project <id> --limit 50` for live/filtered logs; GitHub Actions logs via `gh run view --log`; the Firebase MCP server (`npx firebase-tools@latest mcp`) exposes project, Firestore and Auth read tools.

## Risk Register

| Risk | Source | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| Pending offline scores lost to storage eviction, cleared data or private mode | Devil's advocate | M | H | Ship as an installable PWA, call `navigator.storage.persist()`, block private-mode use, and run an airplane-mode + reload drill on each judge device type before the event. |
| Offline write rejected on sync after approval lock; client silently rolls back | Pre-mortem | M | H | Detect rejected writes via `onSnapshot` error/metadata and surface a visible "not saved — needs task main judge" state; cover the lock rule with emulator tests. |
| Workflow logic spread across security rules becomes untestable | Devil's advocate | M | M | Keep rules thin (role + ownership); enforce state transitions in a callable Function; require `@firebase/rules-unit-testing` emulator tests in CI. |
| Rankings inconsistent across judges from partially synced data | Pre-mortem | M | M | Compute totals server-side (Firestore trigger writing a `results` document) and show "last synced" time beside rankings. |
| Firestore created in the wrong region (immutable) | Unknown unknowns | L | H | Create the database with `--location=europe-central2` and record the location in the deploy plan before any data is written. |
| Unbounded bill on Blaze (no hard cap; spend caps Preview and exclude Firestore) | Devil's advocate | L | M | Set a budget alert at EUR 5 and EUR 20; add a listener-count/read-count check in emulator tests; review usage dashboard after each event day. |
| AngularFire lacks stable Angular 22 support | Research finding | H | L | Use the modular `firebase` JS SDK directly behind a thin Angular service; lazy-load Firestore to stay under the 1 MB initial budget. |
| Invite emails fail or land in spam | Unknown unknowns | M | M | **Settled 2026-12-30 (S-10):** no provider. The invite is Firebase Auth's own password email, sent from the project's `firebaseapp.com` address; a judge can ask for a new link on the login page. The on-site "create/reset access" path works without email. An SMTP provider can be added in the Firebase console later, without code. |
| Nx Functions build not deployable by `firebase deploy` | Unknown unknowns | M | L | Generate the functions project with `generatePackageJson: true`, set `functions.source` in `firebase.json` to the Nx output dir, pin `nodejs24`. |
| NoSQL lock-in conflicts with PostgreSQL preference; costly migration later | Devil's advocate | L | M | Keep the scoring domain model in plain TypeScript, isolate Firestore access in one data-access library; revisit SQL Connect (Postgres-backed) if reporting needs outgrow Firestore. |
| `tech-stack.md` still lists NestJS/Postgres and "self-host" | Research finding | H | L | Update `tech-stack.md` (or re-run `/10x-tech-stack-selector`) to record Firebase as the backend/data layer. |

## Getting Started

1. Install the CLI as a workspace dev dependency and log in: `npm i -D firebase-tools` then `npx firebase login` (firebase-tools 15.x as of 2026-12-08).
2. Create the project and Firestore in Warsaw: `npx firebase projects:create erc-mission-control-<suffix>` then `npx firebase firestore:databases:create "(default)" --location=europe-central2 --project <id>`; upgrade to Blaze in the console only when Functions are needed.
3. `npx firebase init hosting firestore emulators` — set the public directory to `dist/apps/erc-mission-control/browser` (Angular `@angular/build:application` output), answer "Yes" to single-page app rewrites, and do not choose App Hosting (it targets SSR).
4. Add the modular SDK, not AngularFire: `npm i firebase`; initialise it in `app.config.ts` with `initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })`.
5. First deploy: `npx nx build erc-mission-control && npx firebase deploy --only hosting,firestore:rules`; verify the live URL, then confirm offline behaviour in Chrome DevTools (Network → Offline → submit → reload → reconnect).

## Out of Scope

The following were not evaluated in this research:
- Docker image configuration
- CI/CD pipeline setup
- Production-scale architecture (multi-region, HA, DR)
