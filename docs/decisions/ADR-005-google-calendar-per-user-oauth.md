# ADR-005: Google Calendar through per-user OAuth and plain fetch

- Status: Accepted (owner, 2026-12-12)
- Date: 2026-12-12

## Context
Interview scheduling (specs/features/interview-scheduling) must block interviewers' Google Calendars
automatically, check free/busy, and add a Meet link. The owner chose: Google only, each interviewer connects once,
HR books.

## Options Considered
1. Per-user OAuth (each interviewer approves once): the app touches only calendars of people who opted in; no
   Workspace-wide grant. One click per interviewer; an internal OAuth app skips Google's verification.
2. Domain-wide delegation (service account): no interviewer step, but the app could write to every calendar in the
   company and needs a Workspace super admin.
3. Client library `googleapis` vs plain `fetch`: the library is large for four endpoints; `fetch` with a 10 s
   timeout covers token refresh, freeBusy, and events insert/patch/delete.

## Decision
Option 1 with plain `fetch`. Refresh tokens are encrypted with the existing `seal()` (`SETTINGS_KEY`, purpose
`google-refresh`, bound to the owner's user id). Scopes: `openid email calendar.events calendar.freebusy`.

## Consequences
- New env vars: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI. Unset means the feature is off.
- Interviewers who have not connected cannot be booked.
- If interviewers are outside the company Workspace, the OAuth app must be "External" and pass Google's
  verification before more than 100 users connect.
- Rotating SETTINGS_KEY forces every interviewer to reconnect.
