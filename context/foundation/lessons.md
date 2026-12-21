# Lessons Learned

> Append-only register of recurring rules and patterns. Re-read at start by /10x-frame, /10x-research, /10x-plan, /10x-plan-review, /10x-implement, /10x-impl-review.

## Cached role is a UI hint, never authorization

- **Context**: apps/erc-mission-control/src/app/auth/auth-session.ts:170-184 (offline role fallback in `localStorage['erc.role.<uid>']`)
- **Problem**: When the ID token can't be refreshed offline, the role comes from localStorage. Any user can edit it to see another role's UI, and a demoted judge keeps the old role until back online. Harmless while `firestore.rules` is deny-all, but it becomes a silent-failure path once data slices write offline.
- **Rule**: Treat the cached role only as a UI routing hint. Every Firestore rule authorizes on `request.auth.token.role` (the claim), never on client state, and every slice that writes offline must show the user when a queued write is rejected on sync.
- **Applies to**: `firestore.rules` and every data slice that adds role-scoped reads/writes (S-02, S-08 and later); `/10x-plan` and `/10x-impl-review` for those slices.
