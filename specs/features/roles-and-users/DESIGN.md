# DESIGN: Roles and users

Status: Approved by the owner, 2027-01-02
Spec: [SPEC.md](SPEC.md) (approved 2027-01-02). Plan: [PLAN.md](PLAN.md). Tasks: [TASKS.md](TASKS.md). Decision record: [ADR-016](../../../docs/decisions/ADR-016-company-made-roles.md).

## 1. The idea
**A new role opens nothing until a page lets it in by name.**

Today's roles stay exactly as they are, in the code. Every role a company makes is one new kind of account, `STAFF`. No list in the code contains it, so all existing checks refuse it. Then each page, action and download names its module, and only there can `STAFF` get in. A place we forget stays shut. It never opens by mistake.

The other way, giving people the HR role and hiding parts of it, was rejected in ADR-013 and again here: one forgotten check shows everything.

## 2. What changes from the spec
The owner agreed to these with the design, 2027-01-02. They narrow what the spec says.

| # | The spec | The design | Why |
|---|---|---|---|
| D1 | A company may change every starter role except Company Admin | HR, Interviewer, Viewer, Organisation Admin and Field recruiter stay fixed. To change one, press **Copy** and change the copy. Campus recruiter and Experienced recruiter are the company's own from the start | It makes "nobody's access changes on release day" nearly certain, and nobody can spoil the HR role for everyone with one click |
| D2 | A role gives no approval | Made exact: offers, leave, attendance corrections and resignations are answered by Company Admin, HR with access to that person, or their manager. A company-made role can prepare them, not answer them | This is who answers today. So recording leave, settling days and employees' sign-ins also stay with HR and a Company Admin: each is a way to answer (security review, 2027-01-02) |
| D3 | Not said | Company-made roles get no company-wide figures on the dashboard and no Agent page. They see what waits for them, in their modules | A figure over everything gives away what their reach hides |

The drawing showed an Organisation Admin with "See". They manage their own organisation's candidates and tests today, and keep that.

## 3. Modules and levels
`src/lib/modules.ts`, pure: the list, and what each needs.

| Module | Reach that applies | Needs at least See of |
|---|---|---|
| Campus drives | Organisations | Candidates |
| Openings | Openings | Candidates |
| Field hiring | Mandates | |
| Candidates | Organisations and openings | |
| Tests and results | Organisations and openings | Candidates |
| Question bank | | |
| Interviews | Organisations and openings; always one's own | Candidates |
| Offers, Joining | Employees' places | Candidates |
| Employees, Time and leave, Letters and policies, Assets and desks, Probation, Exits | Employees' places | Employees, for the last five |

Three ticks, each off in a new role: **salary offered**, **personal papers**, **downloads**. A tick works only inside a module the role has.

Users, roles, settings and pilot requests are for the Company Admin. They are not in the list, so they can't be given (BR-2).

Structure, groups and bringing employees in need Employees: Manage and the reach "everyone", as today.

## 4. Data: migration `9q_roles`

| Change | Holds |
|---|---|
| `Role` gets `STAFF` | The one kind for all company-made roles |
| `StaffRole` (new) | Name (once per company), levels as `{ "CAMPUS": "MANAGE", … }`, ticks, revision |
| `StaffAccess` (new) | One row per `STAFF` user: role; organisations (all, or a list); openings (all, or given); mandates (all, or given) |
| `OpeningPerson` (new) | Who an opening is given to |
| `EmployeeAccess` | No change. It already says whose employee records HR reaches, and now does so for `STAFF` too |

- All three tables are behind the company lock, with links that can't cross companies.
- Levels are checked twice: in code against the list, and in the database as an object of known words.
- An account is `STAFF` exactly when it has a `StaffAccess` row. Both are written in one transaction, and a database rule refuses a `StaffRole` that is still used.
- Nothing existing is changed. The two starter roles are made when a Company Admin first opens Users, as the field hiring lists are.

## 5. The check
`src/lib/auth.ts`:

- `requireAccess(module, level, ...roles)` lets in the roles named, as `requireRole` does now, **or** a `STAFF` user whose role has that level. Everyone else gets "not found". `apiAccess` is the same for downloads and uploads.
- `getSession` reads the role with the user, one join. So a change works at the next click (FR-8).
- `tick(u, "SALARY" | "PAPERS" | "DOWNLOADS")`: true for today's roles wherever they get in, and the role's own word for `STAFF`.

Today's roles go through the same line as before, with the same names in it.

**Reach**, each at the gate that exists today:

| Whose | Gate | Change |
|---|---|---|
| Organisations | `collegeScope` | Gives a list instead of one id. The type changes, so the compiler shows every caller |
| Openings | new `openingsOf(u)` in `src/lib/openings/` | All, or those given. Every function behind an opening page takes the reader first |
| Mandates | `reachOf` (ADR-013) | `STAFF` with Field hiring: all, or given |
| Candidates | `candidateView` | Theirs if from a reached organisation, or in a reached opening. Someone in neither needs "all" for both |
| Employees | `viewerFor` | Takes the module. Without one, a `STAFF` user looks after nobody, so the pages under `/my` stay as they are for everyone |

`requirePeople(module, level)` replaces `requirePeople()`. The compiler shows all 84 callers.

**Lists of people are also access.** Who can be picked as interviewer: also `STAFF` with Interviews. Who can be given a mandate or an opening: also `STAFF` with that module at Manage. Who could approve an offer: no change (D2).

## 6. See
The server refuses every change below Manage, whatever the page shows. So that nobody meets a button that says no, the layout tells the page it is read-only, and the shared form, button and upload components draw nothing. About a dozen components with their own form ask the same thing. Search and filters stay.

## 7. Screens
In the existing components only.

**Users** (`/console/admins`, the address stays): search, filter by role; name, role, reach in words, last sign-in, status. Each name opens the edit page. Two tabs: Users, Roles.

**Add user** and **Edit user**: name, work email, role; then only the reach questions this role needs; beside it "Asha may open", from the same list the server uses. Editing also has new password and deactivate. Employee access for HR moves here from its card. Nothing is sent by email.

**Roles**: name, how many people, Copy. Fixed roles can be looked at. **A role**: a row per module with No access, See, Manage as radio buttons; the three ticks; who has it. Choosing Offers adds See for Candidates and says so. Saving a role that people have says how many it touches. Two admins at once: the second keeps what they typed and is told.

**On an opening**: "Given to", for whoever manages openings with the reach "all".

**Menu**: each item asks its module. Empty sections go, as today.

Loading, empty, error and saved states as elsewhere. 375 px: the preview goes under the form.

## 8. Changing people
- Creating and changing go through one function, in the turn that already guards the last Company Admin.
- From HR to a company-made role: employee access is not carried over. It is chosen again in the same form.
- From Interviewer or Viewer: their test teams end, as today.
- An employee who gets a role also gets a new password, as today.
- Away from a role: openings given to them are taken back, mandates show as not given.
- Each is in the log with before and after (FR-9).

## 9. Security
- **Raising oneself:** only a Company Admin writes roles, access or openings' people, and never their own. Manage for Openings with the reach "given" can't give openings away.
- **Direct requests:** levels are checked on the server by page, action and download. Ids from the page are checked against reach again.
- **Resetting passwords:** a `STAFF` user resets only candidates they reach, and not ones who have an offer letter behind their sign-in, as HR today.
- **Employees' sign-ins:** giving, resetting and ending one is HR's and a Company Admin's. Whoever has somebody's password can approve as them.
- **Making oneself a manager:** a `STAFF` user can't put anybody under themself or their own team, by hand, in an offer or by a file, nor themself on a help desk.
- **Letters that say the pay:** offer, appointment and promotion letters on a record need the salary tick; "something else" needs the papers tick.
- **The record's timeline:** what Probation or Exits decided, and why, needs that module.
- **Stale sign-ins:** the cookie says only the kind of account. What the role opens is read each time.
- An entry in `docs/SECURITY_REVIEW.md`, and a review by somebody other than the writer before release.

## 10. Speed
One join more per request. Reach is a list of ids in the same query, never a question per row. Measured with 1,000 users, 50 roles and 20,000 applicants: no page more than 10% slower.

## 11. Going back
- **Before the first company-made role is given to somebody:** redeploy the release before. It ignores the new tables.
- **After:** the release before doesn't know `STAFF`. `before-going-back.sql` first turns those accounts into employees where they are employees, and otherwise into deactivated Viewers. They lose access; nobody gains any. The same was done for recruiters.
- `undo.sql` refuses while there is a `STAFF` account or a role of the company's own.

## 12. How we know
| Criterion | Proof |
|---|---|
| AC-2, nobody gains or loses | Before any change, the test that calls every page, route and action as every role writes down each answer on release 31. The same run on the new code must match, line by line |
| AC-1, each level at each place | The same test runs as `STAFF` with a module at No access, See and Manage. A page, route or action without a module or a written reason fails the test |
| AC-3, reach | Two organisations, two openings, two places: list, search, address, download, action |
| AC-4 | Level taken away between two clicks |
| AC-5, AC-6 | Browser at 375 px and by keyboard; security review |

## 13. Not in it
Several roles for one person, access that ends by itself, single sign-on, turning modules off for a whole company, a role for walk-ins (it comes with walk-ins).
