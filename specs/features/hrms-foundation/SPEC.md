# FEATURE SPECIFICATION (two shippable parts)

Status: Approved
<!-- Approved by the owner on 2026-12-24, including moving in from another HRMS. -->

Parent: [docs/HRMS_PRD.md](../../../docs/HRMS_PRD.md), Release 1, Foundation (FR-001 to FR-006, FR-008, FR-009, FR-103, FR-106, FR-107).

## 1. Feature Name
HRMS foundation: companies, employees, structure and access.

## 2. Problem
Axiom serves one organisation. It has no company, employee or department in its data, and HR sees everything. The HRMS will hold salaries and IDs for several companies, including our own, so two things must be true before anything else is built:
1. One company can never see another's data.
2. An employee has one record, in a real structure, seen only by the right people.

**Part A** separates companies. **Part B** adds employees. Part A goes live and settles before Part B starts.

## 3. User Stories
- As a platform owner, I want to add a company, so that a new customer starts with its own private space.
- As a company admin, I want to set up departments, locations and grades, so that the system matches how we work.
- As HR, I want one record per employee with dated changes, so that I know what was true on any day.
- As HR moving from another HRMS, I want to bring our people across from its own export, so that we don't retype or lose anything.
- As a manager, I want to see my team and nobody else's.
- As an employee, I want to see my own record and keep my contact details current.

## 4. Scope

### In scope
**Part A: Companies**
- Company record, sign-in address, status, settings.
- Every existing record placed in our company, with no loss and no change for current users.
- Separation enforced in the app **and** in the database.
- Platform owner role; support access by approval.
- Reviewed, repeatable database migrations.

**Part B: Employees**
- Legal entities, locations, departments, grades, designations, cost centres.
- Employee record, reporting line, dated changes, status.
- Access by role, scope and field. Rule-based groups.
- Moving in from a spreadsheet or another HRMS, using its export file. Taking everything out again.
- Change history.

### Out of scope
- Openings, offers and joining (next Release 1 specs). Turning a candidate into an employee is specified there; this spec only leaves room for it (FR-B12).
- Positions and headcount budgets, approval chains, attendance, leave, payroll.
- Salary, bank and government ID fields. They arrive with the features that need them, on top of the access rules built here.
- Direct connections to other HRMSs. Files cover the first customers; a connector is worth building once several come from the same product.
- Leave balances, salary, tax to date, loans and documents. Each moves with the feature that owns it, through this same importer (PRD, section 10).
- Billing, self-serve signup, custom domains, single sign-on.
- Any change to email or calendar features. They move into our company as they are.

## 5. Decisions

**From the owner**
- The HRMS is both for our own company and a product to sell (2026-12-24).
- Our company has up to 1,000 employees and more than one legal entity (2026-12-24).
- Employees (Part B) is built before the second-company release. Part B starts once release 3 is live; release 4 waits for a customer (2026-12-25).
- Our employee data is in a spreadsheet today. Moving from another HRMS must also be easy, for us or a client (2026-12-24).

**Proposed, to approve with this spec**

| # | Decision | Why |
|---|---|---|
| D1 | All companies share one database; each record carries its company. | One system to run and upgrade. The database refuses cross-company reads as a second lock. |
| D2 | An account belongs to one company. The same person at two companies has two accounts. | Simple and private. Neither company learns about the other. |
| D3 | Each company signs in at its own address, such as `/c/acme/login`. | Emails and login IDs can repeat across companies, so sign-in must know which one. |
| D4 | Colleges belong to a company. Two companies hiring from the same college each keep their own copy. | Contacts, students and results are private to each. |
| D5 | Axiom's own question bank is shared and read-only. Questions a company writes stay with that company. | The bank is part of the product; custom questions are not. |
| D6 | Today's `/login` stays ours. | No printed link, saved bookmark or student instruction breaks. |
| D7 | The database moves to reviewed migrations first. | Replaces ADR-001. Startup changes are not safe for this. |
| D8 | Moving in works from files, not connectors. HR matches the columns once and the match is saved. | Works with any HRMS that can export a spreadsheet, and needs no passwords or keys to the old system. |

**Alternatives rejected**
- *A database per company.* Strongest separation, but every upgrade, backup and report multiplies. Revisit if a customer's contract demands it.
- *Checks in the app only.* The app has 365 data calls in 70 files. One missed filter would be a leak.
- *One account across companies.* Convenient for students, but it reveals who else is testing them and makes deletion requests hard.

## 6. Functional Requirements

### Part A: Companies
- **FR-A1** A company has a name, a unique short address, a status (active, suspended), a time zone and its own settings.
- **FR-A2** Every record belongs to exactly one company, directly or through its parent. The only shared items are Axiom's question bank, platform-level settings, pilot requests and request limits.
- **FR-A3** Every read, write, export, search, file download and background job is limited to one company. With no company known, the request fails; it never falls back to "all".
- **FR-A4** The database applies the same limit on its own, so a query that forgets the filter returns nothing.
- **FR-A5** Links between records of different companies are refused by the database.
- **FR-A6** Sign-in happens at the company's address. An unknown or suspended company shows one neutral message.
- **FR-A7** Email, login ID, college code, subject name and job role name are unique within a company, not across all of them.
- **FR-A8** Today's Super Admin becomes **Company Admin** of our company, with the same powers over it.
- **FR-A9** A new **Platform Owner** can create, suspend and restore companies and see counts only. They cannot open a company's records.
- **FR-A10** Support access: requested with a reason, approved by that company's admin, read-only, 60 minutes by default and 8 hours at most. It can be ended at any time and appears in the company's audit log.
- **FR-A11** Creating a company also creates its first admin with a one-time password. It starts empty, with no demo data.
- **FR-A12** Public pages keep working: certificate checks, shared shortlists, the landing page. A public link shows only the one item it was made for.
- **FR-A13** Audit entries carry the company. Each company sees only its own.

### Part B: Employees
- **FR-B1** Company Admin and HR manage legal entities, locations, departments (nested), grades, designations and cost centres. Items in use can be retired, not deleted.
- **FR-B2** An employee record holds: employee number, name, work email, joining date, employment type (permanent, fixed-term, intern, contractor), legal entity, location, department, grade, designation, cost centre, manager and status.
- **FR-B3** Private details are kept apart: personal email, phone, date of birth, address, emergency contact.
- **FR-B4** Status is one of: joining, active, on notice, left.
- **FR-B5** Changes to department, location, grade, designation, manager, legal entity, cost centre or employment type have a start date and a reason. Future changes take effect on their own at midnight in the company's time zone.
- **FR-B6** HR can view any employee "as of" a date.
- **FR-B7** Past values are never overwritten. A mistake is fixed by a correction that names who made it and why.
- **FR-B8** An employee may exist without a sign-in. HR can give one, linked to the record. Existing staff can be linked to their employee record.
- **FR-B9** Access:

| Role | Whose records | Work details | Private details | Can change |
|---|---|---|---|---|
| Company Admin | All | Yes | Yes | All, plus roles |
| HR | None until Company Admin allows it; then all, or chosen entities and locations (owner, 2026-12-25) | Yes | Yes | Within their scope |
| Manager | Direct and indirect reports | Yes | No | Nothing yet |
| Employee | Own | Yes | Own | Own phone, personal email, address, emergency contact |
| Anyone employed | Directory | Name, designation, department, location, work email | No | No |

- **FR-B10** Manager access comes from the reporting line. It moves the day the line changes, with nothing to maintain.
- **FR-B11** Groups are defined by rules on department, location, grade, employment type and legal entity, and update as people change. HR can preview who is in a group.
- **FR-B12** The record can point to the candidate it came from, with their test results and scorecards visible to HR only.
- **FR-B13** Import from a spreadsheet (Excel or CSV): template, preview, errors by row, and nothing saved until HR confirms. One import can be undone until any of its records is changed.
- **FR-B14** Opening private details is logged, as well as every change.
- **FR-B15** Pages: Structure, Employees (search, filter), Employee record with history, My record, My team, Directory. Each has loading, empty, error and success states and works on a phone.

**Moving from another HRMS**
- **FR-B16** HR can upload the old system's own export, with its own column names. The importer suggests which column is which, HR corrects it, and the match is saved for next time.
- **FR-B17** The old system's words are matched to ours ("Perm" to permanent, "Blr" to Bengaluru). Missing departments, locations, grades, designations and cost centres are listed, and created only if HR agrees.
- **FR-B18** Employee numbers are kept. Managers are matched by employee number or work email. People who have left can be imported too.
- **FR-B19** Past job changes can come in as a second file. Without one, history starts on the import date, and any earlier date shows "not known here", never a guess.
- **FR-B20** Uploading a newer export updates the same people instead of duplicating them. HR sees each difference first. Where someone has also changed the record here, HR picks which to keep. Someone missing from the new file is listed, never removed.
- **FR-B21** Columns we don't hold yet, such as salary, bank or PAN, are named and skipped. Their values are never stored, and the uploaded file is deleted once the import is confirmed or cancelled, or after 7 days.
- **FR-B22** After an import, HR gets a check sheet: people in the file against people here, by legal entity, department, location and status, plus every row skipped or changed. HR marks the move as checked.
- **FR-B23** Importing gives nobody a sign-in and sends nothing. HR switches people on when ready.
- **FR-B24** Company Admin can export all employees, structure and history as spreadsheets at any time, in a form this importer can read back. Every export is logged. Customers are free to leave.

## 7. Business Rules
- **BR-1** A company always has at least one active Company Admin.
- **BR-2** Employee numbers are unique in a company and never reused.
- **BR-3** Nobody reports to themselves, directly or in a loop, on any date.
- **BR-4** Someone who still has direct reports cannot be marked as left until those reports have a new manager.
- **BR-5** Nobody changes their own role, scope, manager or work details.
- **BR-6** HR limited to one location cannot see, count, search or export people outside it. The directory is the one exception, and it shows directory fields only.
- **BR-7** A rehire reopens the same record with a new employment period.
- **BR-8** Suspending a company stops sign-in and running sessions at once and deletes nothing.
- **BR-9** Employee records are never hard-deleted here, except by undoing an import (FR-B13). Deletion and retention rules arrive with exit.

## 8. User Journeys
1. **Us, on the day Part A goes live.** HR signs in at the usual page. Everything is where it was.
2. **A new customer.** Platform Owner adds "Acme" → its admin signs in at `/c/acme/login`, sets a password → sees an empty console → adds a college or a department.
3. **Setting up staff.** HR adds structure → downloads the template → uploads → fixes three flagged rows → confirms → employees appear in the directory.
4. **Moving from another HRMS.** HR downloads the employee report from the old system → uploads it as it is → confirms the column match → fixes flagged rows → imports → compares the check sheet. The old system stays in charge while they try it. On the chosen day HR uploads a last export, sees only what changed, confirms, and this becomes the record.
5. **A transfer.** HR moves Priya to Pune from the 1st → until then her page shows "Pune from 1 January" → on the 1st, her new manager sees her and her old one does not.
6. **Support.** We ask to look into a problem → Acme's admin approves 60 minutes → we look, read-only → access ends → Acme can read what we opened.

## 9. Edge Cases
- Guessing another company's record ID, in a link, form, export or file download: "not found", the same as an ID that never existed.
- A session used at a different company's address: that address asks for sign-in and shows no data.
- The same email or login ID in two companies: both work independently.
- A test in progress when Part A is released: answers, timer and proctoring carry on.
- A migration that stops halfway: the old version keeps serving, and the change can be run again.
- Two HR users edit one employee at once: the second is told and shown the newer version.
- Two changes to one field on the same start date: the second needs an explicit correction.
- A start date before joining or after leaving: refused with the reason.
- An import with a manager who is lower in the same file: accepted, in any order.
- An import with a loop, a duplicate number or an unknown department: those rows are flagged.
- An export with title rows above the headings, merged cells, or two columns with the same name: HR picks the heading row; anything unclear is asked, not guessed.
- Dates such as 03/04/2026: HR confirms the date order once per file.
- Employee numbers with leading zeros, or the same number used in two legal entities: zeros are kept; the clash is flagged for HR to resolve.
- A cell that starts like a formula: stored and exported as plain text.
- A connection lost during an import: all of it is saved or none of it.
- A department retired while a future change points to it: blocked, listing who is affected.
- The company's last admin leaves: blocked until another is named.

## 10. Data Requirements
Shape only; DESIGN.md settles the detail.
- **Part A:** Company, CompanySetting, SupportAccess. A company on every top-level record: users, colleges, assessments, company-owned questions, subjects, job roles, drives, settings, audit and email logs.
- **Part B:** LegalEntity, Location, Department, Grade, Designation, CostCentre, Employee, EmploymentPeriod, EmploymentChange (dated), EmployeePrivate, RoleScope, Group, ImportBatch, ImportMapping.

**Moving the live data**
1. Turn the current schema into the first migration, proven identical on a copy.
2. Add Company and an optional company on each record. Create our company and fill it in.
3. Check that row counts match and nothing is unassigned.
4. Release the app version that uses it. Then make it required and switch on the database lock.

Each step has a tested way back. It is rehearsed on a restored copy first, with a fresh backup, and never during a test window.

## 11. API Requirements
Existing routes keep their addresses and answers for our company. Company comes from the signed-in session, never from the request; the sign-in page is the one place an address chooses it. Refusals follow today's pattern: 401 when signed out, 404 for anything outside the caller's access. New pages use server actions, as the console does now. Inputs are checked on the server.

## 12. Acceptance Criteria

### Part A
- **AC-A1** With two companies holding similar data, an automated test calls **every** page, action, export and download as each role of company 1, using company 2's IDs. None returns or changes company 2's data. A new route without this test fails the build.
- **AC-A2** A database query run without a company returns no rows from any private table, using the app's own database user.
- **AC-A3** After migration on a restored copy, every table has the same row count and each record belongs to our company. Results, ranks and certificates match for a fixed sample.
- **AC-A4** Existing staff, College Admins and students sign in at `/login` with their current passwords and see the same pages as before.
- **AC-A5** The same email and login ID work in two companies, each opening its own account.
- **AC-A6** A suspended company's open session stops working on its next request.
- **AC-A7** A Platform Owner gets "not found" on every company record without support access. With it, they can read, cannot write, and lose access when it ends.
- **AC-A8** Every migration step is run, undone and run again on a copy, without loss.
- **AC-A9** A student mid-test during the release finishes with all answers kept.
- **AC-A10** All existing tests still pass.

### Part B
- **AC-B1** For each role in FR-B9, a test confirms what can be seen and changed, by record and by field, on pages, search and exports.
- **AC-B2** A change dated tomorrow leaves today's record and access as they are, and applies tomorrow with no one signed in.
- **AC-B3** "As of" any date since the import, or covered by imported history, shows the values that were true then, including after a correction.
- **AC-B4** Reporting loops are refused, including one created only by a future change.
- **AC-B5** Importing 1,000 employees with 20 bad rows flags exactly those 20 and saves nothing until confirmed. Undo removes them all.
- **AC-B6** HR limited to one location gets no records or counts from another outside the directory.
- **AC-B7** An employee can change their own contact details and nothing else.
- **AC-B8** Opening private details writes an audit entry with who, whose and when.
- **AC-B9** Every page in FR-B15 works at 375 px wide and by keyboard alone.
- **AC-B10** Files laid out like Keka, Darwinbox, greytHR and Zoho People exports, with made-up people, each import without editing the file. The layouts are confirmed against a real export before we claim support for that product.
- **AC-B11** A second upload of the same file changes nothing. A newer file changes only what differs, and never overwrites a change made here unless HR chooses to.
- **AC-B12** With no history file, "as of" a date before the import shows "not known here".
- **AC-B13** A file with salary, bank and PAN columns imports, and none of those values are found in the database, logs or stored files afterwards.
- **AC-B14** The check sheet's totals match the file, and each difference is explained by a listed row.
- **AC-B15** A full export imported into an empty company gives the same people, structure and history.

## 13. Non-Functional Requirements
- **Speed:** existing pages no more than 10% slower than before Part A. Employee search under 1 second with 10,000 employees. A 1,000-row import previews within 30 seconds.
- **Concurrency:** the existing test-day load target still holds after Part A.
- **Security:** a separate security review before each part goes live, recorded in docs/SECURITY_REVIEW.md. A new decision record replaces the parts of ADR-003 that let HR see everything.
- **Privacy:** only the fields listed here are collected.
- **Accessibility:** WCAG 2.2 AA for new pages.

## 14. Dependencies and Risks

| Risk | Answer |
|---|---|
| Part A touches almost every data call on a live system | Ships alone; database lock behind the app checks; rehearsed on a copy |
| Changes run at startup today, with no history | Migrations come first, as their own step |
| Caches and background jobs that assume one organisation | Listed and tested in DESIGN.md (rankings, retention, settings, question selection) |
| A student's account is tied to a college | College keeps its place, now inside a company |
| Another HRMS changes its export, or a customer has edited it | Columns are matched by HR, not fixed in code |
| An old system gives no job history | Say so on the record; accept a second file |
| Part B grows into a full HR suite | Section 4 is the limit; anything else is its own spec |

Needs a recent, restorable backup of the live database.

## 15. Open Questions
Each has a default, so none blocks design. A different answer changes the build.
1. **Should one student have one account across all companies?** Default: no, separate accounts (D2).
2. **Which states do we have people in?** Needed before payroll, not before this.
3. **May managers see their team's phone numbers?** Default: no.

## 16. Definition of Done
Every acceptance criterion verified and recorded in TESTS.md. Security review and code review recorded in REVIEW.md. Part A's releases 1 to 3 running live before Part B goes live.
