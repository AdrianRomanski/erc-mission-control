# Judge Invites and On-Site Access Reset — Plan Brief

> Full plan: `context/changes/judge-invites-and-access-reset/plan.md`
> Research: `context/changes/judge-invites-and-access-reset/research.md`

## What & Why

The head judge invites judges by email with a role and tasks, and creates or resets access on site without email
(FR-003, issue #15). Today only the owner can do it, with a script.

## Starting Point

Roles are claims on Firebase Auth accounts, written by `tools/seed-judges`. Cloud Functions run, but do nothing yet.

## Desired End State

A "Judges and access" page. An invited judge gets an email and sets a password; at the venue the head judge reads out a
password shown once.

## Key Decisions Made

| Decision | Choice | Why | Source |
| --- | --- | --- | --- |
| Email provider | None: Firebase Auth's own password email | Removes the blocker, costs nothing; the text is only partly ours | Research |
| Where roles and tasks live | Claims on the account | One source, readable by rules without a document read, seeded accounts included | Plan |
| On-site access | A generated password, shown once | Works without email and on the judge's own device | Plan |
| Expired link | The judge asks for a new one on the login page | Invites go out days before they are used | Research |
| Taking access away | "No access" instead of deleting | Scores name their judge; also the remedy for an invite to a wrong address | Plan |
| What tasks do | Stored and shown, not enforced | The schedule decides who scores; S-11 needs them | Plan |

## Scope

**In scope:** invite, on-site create, reset, edit name, role and tasks, remove access, new link on login.

**Out of scope:** SMTP, own email text, changing an email, deleting accounts, enforcing tasks, the production deploy.

## Architecture / Approach

App → callable functions → Firebase Auth. Each function checks the caller's role on their account, not only on the
token. The invite email is sent by the head judge's browser once the account exists.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Functions | Four callables, tested on the emulator | Authorization holes |
| 2. App | Page, login link, kitchen sink | Losing a password that is shown once |
| 3. Proof and docs | E2E, baselines, runbook | A third emulator in the e2e set-up |

**Prerequisites:** S-01 and F-02 (done).

## Open Risks & Assumptions

- The Functions service account must be allowed to manage users in production; checked in the runbook.
- A changed role reaches a signed-in judge at the next sign-in or within an hour.
- Until the owner sets the email template in the console, the invite reads like a password reset.

## Success Criteria (Summary)

- A judge can be let in with and without email, and nobody but the head judge can do it.
