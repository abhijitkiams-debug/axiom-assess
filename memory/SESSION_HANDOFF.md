# Session handoff

Where the last session stopped. Overwritten at the end of every session.
Last updated: 2027-01-02

## Was working on
- Release 33 is live since 2027-01-02: fb3637e, Railway deploy 92ce34a6. Nobody has a made role yet, and nobody has used it signed in on live. It brings roles a Company Admin makes, and the new Add user page, `specs/features/roles-and-users`, migration `9q_roles`, ADR-016. Results in TESTS.md, reviews and what stays shut in REVIEW.md. Way back: `before-going-back.sql`, then the release before (docs/DEPLOYMENT.md). Walk-ins need their own spec.
- Release 32, "Organisation" instead of "College" everywhere people read it, is built and waits for the owner's yes to release: `specs/features/organisations-not-colleges`. Words only, no migration. Way back: redeploy fb3637e.
- Release 31 is live since 2027-01-02: fdccda5, Railway deploy ddb3a232: the employee timeline (`specs/features/employee-timeline`, migration `9p_story`) and field hiring without its switch (`specs/features/field-hiring-always-on`). Way back: redeploy ef3a8a4 (docs/DEPLOYMENT.md). Next, no spec yet: creating jobs, employees, drives and so on by writing in a chat (owner, 2027-01-01): a draft the person checks and saves, with the same rules as the form. Needs an AI provider.
- Towards no HR team (owner, 2027-01-01): four steps: the agent chases, managers decide, clear cases settled by written policy, the agent answers. The manager makes the decisions about people; a person presses send in WhatsApp, no Business account; email stays on hold. `specs/features/agent-chases/SPEC.md` is approved (2027-01-01); DESIGN (every message's wording in section 3), PLAN and TASKS are approved (2027-01-01) as release 30; being built, see TASKS.md. ADR-015. It goes before release 27.
- Field hiring: DESIGN, PLAN, TASKS and ADR-013 approved by the owner 2026-12-31; release 24 (mandates and people, TASKS.md 1 to 10) is live: a0515b6, Railway deploy 2fccd314, 2026-12-31, migration `9l_mandates`. It is off until switched on in Settings. Way back: docs/DEPLOYMENT.md. Release 25 (offers and the end, tasks 11 to 17) is live: 1a5a283, Railway deploy 762cc7f7, 2026-12-31. Migration `9m_field_offers`. Way back: deploy a0515b6, which runs on the new database (docs/DEPLOYMENT.md, off-role people). Part A is complete. Next: release 26 (Part B). Planned 2026-12-31 (DESIGN-PART-B.md, PLAN.md, TASKS.md 18 to 26, LAWYER-QUESTIONS.md), approved the same day, being built. It goes live switched off; only the switch waits for the lawyer. Railway has 4.1 GB free, room for about 1,500 people's papers. Six releases, 24 to 29; only 24 and 25 (Part A) are planned task by task.
- Planning what follows time and exit: `run-the-day` spec approved 2026-12-29; plan approved the same day. Release 16 (policies and letters) and release 17 (assets) are live since 2026-12-29, release 18 (helpdesk) since 2026-12-30. Then 19 (reports). `harassment-cases` is a draft.
- Time and exit, release 15 (rosters). Live since 2026-12-29.
- Three specs approved by the owner 2026-12-30, in this order: hr-home, hiring-plan, field-hiring; no code yet; hr-home design and plan approved 2026-12-30, release 19 (menu and dashboard) is live since 2026-12-30; release 20, the organisation chart (tasks 9 to 15), is live since 2026-12-30; `hiring-plan` design and plan approved the same day, releases 21 and 22 are live: `hiring-plan` (a role's rounds, automatic moves, interviews both sides confirm; replaces two earlier rules, see its section 5), `hr-home` (menu in sections, dashboard, organisation chart; proposed as releases 19 and 20, with reports moving to 21) and `field-hiring` (the owner's field officer document, checked point by point in its COVERAGE.md; the owner's answers are in).

## State
- Release 30 (the agent chases, `specs/features/agent-chases`) is live, switched off: c123053, Railway deploy eb5427fc, 2027-01-01. Migration `9o_agent`. It goes live switched off. To switch it on: save the company's name (still "Our company" on live) and name two people in Settings, then switch on the agent and each kind on the Agent page; candidates' kinds wait for the lawyer. Way back: deploy c5f07e7, which runs on the new database.
- Release 26 (papers and the audit pack, field-hiring tasks 18 to 26) is live: 0c1e0a3, Railway deploy bacec2c9, 2027-01-01. Migration `9n_papers`. It is switched off; Company Admin switches it on under Mandates, Setup, once the lawyer has answered LAWYER-QUESTIONS.md. Way back: deploy 1a5a283, which runs on the new database but doesn't delete papers on their day (docs/DEPLOYMENT.md).
- Release 22 (interviews that arrange themselves, tasks 11 to 17) is live: f094cc3, Railway deploy 8b58d735, 2026-12-31. Migration `9k_interview_times`. Nothing happens until a role has a plan with an interview round set to arrange itself, and its interviewers have given their hours (My interviews). Next: release 23 (Google Calendar), only when the owner switches the calendar on; then `field-hiring`. Way back: `release-held.sql`, deploy 20cc9f9, the script once more.
- Release 21 (hiring plan, Part A) is live: 20cc9f9, Railway deploy b85702eb, 2026-12-30. Migration `9j_hiring_plan`. A plan does nothing until HR sets one on a role (Candidates, Job roles) or on a job's rounds. The owner accepted on 2026-12-30 that nobody proves an email is theirs until email starts (SECURITY_REVIEW). Next: release 22, tasks 11 to 17. Way back: deploy c746b60, which runs on the new database.
- Release 20 (organisation chart) is live: c746b60, Railway deploy 39cf7e12, 2026-12-30. Migration `9i_org_chart`. Live has no employees yet, so the chart is empty. Next: HR brings people in and chooses heads (Structure, Departments). Way back: deploy f8f3b46, which runs on the new database; the undo refuses once there is a photo or a head.
- Release 19 (menu and dashboard) is live: f8f3b46, Railway deploy 62b2a47e, 2026-12-30. No migration. Live has no jobs or employees yet, so the dashboard says what to add. Way back: deploy bb5daee.
- Release 18 (helpdesk) is live: bb5daee, Railway deploy 55496840, 2026-12-30. Take care: saving a Railway variable deploys `main`. Next: Company Admin fills in who to contact about harassment (Settings, Help) and HR adds kinds of question to desks; until a desk has one, Help says there is no helpdesk yet. Way back: deploy fa657c6.
- Release 17 (assets) is live: fa657c6, Railway deploy 28922499, 2026-12-29. No desk is set up yet. Next: HR sets up desks and kinds, then brings in the asset sheet. The exit checklist's own task "Collect the laptop, ID card and keys" then says the same as the desks' lines; HR can remove it. Way back: give desk tasks to HR first, then deploy b17cb66.
- Release 16 (policies and letters) is live: b17cb66, Railway deploy 901b690f, 2026-12-29. No policy is published yet, and no letter can be asked for until HR opens a template for it.
- Release 15 (rosters) is live: 1d49bed, Railway deploy ed0e7ca6, 2026-12-29. No roster is published yet.
- Release 14 (attendance) is live: e88c6dc, Railway deploy 20795f78, 2026-12-29. Nobody marks until HR adds a rule.
- Release 13 (probation and exit) is live: d21cfc7, Railway deploy 80a498c7, 2026-12-29. Probation isn't switched on and there are no exits yet.
- Release 12 (leave) is live: b74ee64, Railway deploy 1fb98ecc, 2026-12-28. No policy is switched on yet.
- Release 11 (referrals and numbers) is live: 6ececce, Railway deploy 9aae582a, 2026-12-28.
- Release 10 (openings) is live: 58b6ac0, Railway deploy 04e88a6b, 2026-12-28. The wrong-person fix is live too: 1198c7a, deploy 63a2a308.
- Release 9 (joining) is live: be1f075, Railway deploy 7f6b3577, 2026-12-28. Offer and join is complete.
- Release 8 (offers) is live: 1f0d1a0, Railway deploy 386c20c3, 2026-12-27.
- Releases 1, 2, 3, 5, 6 and 7 are live (release 7: e088587, Railway deploy 38e26f39, 2026-12-25). Deploy settings are in `.railway/railway.ts` instead of `railway.json` since 2026-12-26 (DEPLOYMENT 8.7).
- Live runs Postgres 18 and its login is a superuser.
- Three live backups (real student data) are kept in `~/axiom-backups`, outside the repo: `axiom-live-20270101-1103.dump` from before release 26 and `axiom-live-20270101-2212.dump` from before release 30, `axiom-live-20270102-1434.dump` from before releases 31 and 33. The 24 older ones were deleted on 2027-01-01 (owner).

## Next step
1. The owner moves their own people in and compares the check sheet (task 42 stays open until then). The four HRMS layouts still need checking against real exports. Then give people sign-ins (Employees, Sign-ins).
2. Ask the owner whether the older live backup (11:03) can go, now that the one of 22:12 is there.
3. Release 4 waits for a customer; the owner names the Platform Owner before it.
4. The owner makes a first offer on live: it needs one legal entity, one location and two people who can approve. The lawyer still has to say whether signing in Axiom is enough.
5. The next HRMS part is leave, exit and attendance (owner, 2026-12-28: all three, in that order). `specs/features/time-and-exit/SPEC.md` is approved (2026-12-28). DESIGN, PLAN, TASKS and ADR-010 are approved (2026-12-28). Release 12 is live; release 13 is live; release 14, attendance, is live; it still needs a try on a real phone and a sample file from the attendance device. Release 15, rosters, is live. Left: task 31, one full month beside the old sheet, with the owner. Before a policy is switched on, the owner's written policy and a labour lawyer's read of SPEC section 9 are needed. Four releases: 12 leave, 13 probation and exit, 14 attendance, 15 rosters. Before HR shares a first job address, the owner sets the public name and web address in Settings, adds a location and a job role, and has a lawyer read the consent wording.

## Watch out for
- Restoring a backup onto a new Postgres server: create the login `axiom_app` first (DEPLOYMENT section 6).
- Saving a variable in the Railway dashboard deploys whatever is on GitHub `main`. A push alone does not. Keep `main` releasable.
- A local database older than release 1 (such as the `iq-platform_pgdata` volume) may be refused as "does not match". Start commit b537987 on it once, then the current version.
- Throwaway stacks: this directory is named iq-platform, the same as the live compose project, so always pass `-p <name>` and use `ports: !override` to avoid port 3100.
- Never `down -v` the `iq-platform` project: its `pgdata` holds real data. Verify on a separate `-p` project.
- Keep 10+ GB free on the host: with ~1 GB free, `docker compose up --build` failed with an I/O error and Docker Desktop stopped.
- The login page is statically prerendered, so `SHOW_DEMO_ACCOUNTS=1` in docker-compose has no effect in the built image (pre-existing).
- A session cookie for a deactivated or deleted user loops /console <-> /login (pre-existing; P2-2 in SECURITY_REVIEW).
- Default `AUTH_SECRET` in docker-compose is public; set `AUTH_SECRET` and `SETTINGS_KEY` for real use.
- The seed adds staff demo users only on an empty database; existing databases need staff created on the Users page.
- The resume worker loads `src/lib/resume.ts` through Node type stripping: needs Node >= 22.18 (`engines` in package.json).
- Phase 2 "people" is Done and committed (9a59b50, pushed on axiom-assess).
