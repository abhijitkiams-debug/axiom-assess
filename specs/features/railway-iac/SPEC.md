# FEATURE SPECIFICATION

Status: Approved
<!-- Set to "Status: Approved" only after the human approves this spec.
     Code edits are blocked until then. Set "Status: Done" when shipped. -->

## 1. Feature Name
Move Railway deploy settings from `railway.json` to `.railway/railway.ts`.

## 2. Problem
Railway stops reading `railway.json` on **2027-01-01**, a hard cutoff
([docs](https://docs.railway.com/infrastructure-as-code)). The docs do not say
whether deploys fail or stored settings take over after that.

What was found on 2026-12-25 (read-only checks, CLI 5.77.1):

| Setting | `railway.json` | Live deploy | Stored on Railway without the file |
|---|---|---|---|
| Builder | Dockerfile | Dockerfile | Railpack (docs: a Dockerfile, if found, is always used) |
| Health check | `/login` | `/login` | `/login` |
| Health check timeout | 300 s | not shown | not set (default 300 s) |
| Replicas | 1 | 1, Singapore | 1, Singapore |
| Restart | on failure, 10 | on failure, 10 | not set (default: on failure, 10) |

- So if the file is simply ignored, the stored values and documented defaults
  should give the same result. The date is close but not an emergency.
- No Config File path is set on Railway, so `railway config migrate cutover`
  has nothing to switch. The real switch is `railway config apply`, then
  removing `railway.json`.
- The generated file **leaves out the restart policy**. It must be added by hand.
- The generated file covers only the `axiom-assess` service (a "partial"). It
  does not declare Postgres or its volume.
- The service is connected to GitHub `main`, and some past deploys were built
  from a commit there. `apply` may therefore deploy whatever is on `main`.

## 3. User Story
As the platform owner,
I want the deploy settings kept in the format Railway supports,
So that a new version still has to answer on `/login` before it replaces the
old one.

## 4. Scope
### In Scope
- `.railway/railway.ts` for `axiom-assess`, with variables unmanaged.
- A read-only `railway config plan` against live.
- Runbook steps in `docs/DEPLOYMENT.md`: apply, check, undo.
- After the switch: remove `railway.json`; update CHANGELOG and memory.

### Out of Scope
- Postgres, its volume, variables, domains, region or size changes.
- Changing how releases are deployed (`railway up` stays).
- CI for Railway settings.

## 5. Functional Requirements
FR-001: `.railway/railway.ts` declares all five settings in the table,
including the restart policy.
FR-002: It sets `variables: { managed: false }` and contains no variable values.
FR-003: The `railway` npm package, needed only to run `plan` and `apply`, is
installed with `npm install --no-save`. `package.json` and the lockfile do not
change.
FR-004: `railway.json` stays until the new settings are applied and checked.

## 6. Business Rules
BR-001: `apply`, deploys, commits and pushes each need the owner's clear OK.
BR-002: Never at the same time as a release, and never during a test drive.
Release 3 must be live and settled first.
BR-003: Stop if the plan shows a delete, or any change to Postgres, a volume,
a variable or the domain.

## 7. Steps
Prepare (covered by approving this spec, changes nothing on Railway):
1. Generate the file with `railway config migrate --variables unmanaged --apply`
   on the separate branch `railway-iac`; add the restart policy.
2. Run `railway config plan --verbose` and record the result in TESTS.md.

Switch (needs a second OK, given after reading the plan):
1. Check that `main` is the version already live.
2. `railway config apply`. Read the plan again before confirming.
3. Check the stored settings with `railway config pull --json --variables unmanaged`,
   and that `/login` answers.
4. Remove `railway.json`; it ships with the next normal release. After that
   deploy, check that it waited for `/login`.

Undo:
- **Before `railway.json` is removed:** the file still overrides the stored
  settings until 2027-01-01. `railway config partials release axiom-assess`
  drops the new file's ownership without touching the service.
- **After it is removed:** until 2027-01-01, restore it with `git revert` and
  redeploy. After that, correct `railway.ts` and apply, or set the values in
  the Railway dashboard.
- **If a bad version goes live:** Deployments, previous deployment, Redeploy.
- `railway config migrate undo` does not help here, because there is no
  cutover to undo.

## 8. Edge Cases
- `apply` starts a deploy from `main`: step 1 of the switch makes that the same
  version.
- 2027-01-01 passes before the switch: expected to be harmless (section 2). Set
  the health check in the dashboard if a check shows otherwise.
- Someone changes a setting in the dashboard: the next plan shows the difference.

## 9. Data Requirements
None.

## 10. API Requirements
None.

## 11. Acceptance Criteria
AC-001: `.railway/railway.ts` holds the five settings and no variable values.
AC-002: The plan shows no deletes and no change to Postgres, volumes, variables
or the domain; every change it does show is explained in TESTS.md.
AC-003: `npm run typecheck`, `npm run lint`, `npm test` and `npm run build` pass
with the new file present.
AC-004: The runbook has the switch and undo steps.
AC-005 (after the switch): the stored settings match the table, and the first
deploy without `railway.json` waits for `/login`.

## 12. Non-Functional Requirements
- Security: no variable value is printed, stored or committed.
- Reliability: the old version keeps serving until the new one answers.

## 13. Dependencies
- Release 3 live and settled (HRMS foundation).
- Railway CLI, and the `railway` npm package (local use only).

## 14. Open Questions
None blocking. The plan will show whether `apply` starts a deploy, if Railway
reports it; the docs do not say.

## 15. Definition of Done
AC-001 to AC-004 verified for the preparation. AC-005 verified after the owner
approves the switch.
