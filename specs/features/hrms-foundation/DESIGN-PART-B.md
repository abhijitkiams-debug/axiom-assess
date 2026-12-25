# DESIGN: Part B, Employees

Status: Approved by the owner, 2026-12-25. Spec: [SPEC.md](SPEC.md), FR-B1 to FR-B24 (approved 2026-12-24). Plan: [PLAN-PART-B.md](PLAN-PART-B.md).
Builds on the company lock ([DESIGN.md](DESIGN.md)). Expands its section 8.

## 1. The idea
**Nothing is overwritten; everything has a date.** A person's department, manager or grade is a list of dated facts. "Today", "last March" and "from 1 April" are the same question with a different date. So future changes need no nightly job, and history is always there.

## 2. Data
Every table carries `companyId`, the lock and link checks, like all others.

| Table | Holds |
|---|---|
| `OrgItem` | Legal entities, locations, departments, grades, designations and cost centres: kind, name, code, parent (departments only), retired date. One table, because all six behave the same. Unique per company, kind and name |
| `Employee` | Number (unique in the company, never reused), name, work email, link to a sign-in, link to the candidate they came from, version, import that created them |
| `EmploymentPeriod` | Joined, notice from, last day, reason. A rehire adds a row (BR-7) |
| `EmploymentChange` | Employee, field, value, starts on, reason, who, when, and the row it corrects |
| `EmployeePrivate` | Personal email, phone, date of birth, address, emergency contact. Separate, so a list can never load it by accident |
| `EmployeeAccess` | Which HR user may see employees: all, or chosen entities and locations |
| `PeopleGroup` | Name and rules |
| `ImportBatch`, `ImportMapping` | An import in progress or done; saved column and word matches |

- **Dated fields:** legal entity, location, department, grade, designation, cost centre, manager, employment type.
- **Not dated:** name, work email, joining date. A correction records the old and new value in the audit log.
- **Status is worked out from dates,** never stored: before joining is *joining*, after notice starts is *on notice*, after the last day is *left*, otherwise *active*. It cannot go stale.
- **Value on a date:** the latest uncorrected row starting on or before it. No row means "not known here".
- **Two rows for one field on one date** are refused by the database unless one corrects the other.
- **"Today"** is the date in the company's time zone.

One database function, `employees_as_of(date)`, returns everyone with their values. It runs under the caller's rights, so the lock applies. Lists, search, groups, exports and access all use it.

## 3. Who sees what
One function decides, in `src/lib/people/access.ts`:

```ts
type Seen = "none" | "directory" | "work" | "full";
export function seen(viewer: Viewer, target: { id: string; entityId: string | null; locationId: string | null }): Seen;
export function peopleWhere(viewer: Viewer): Prisma.Sql; // the same rule for lists, counts, search and exports
```

`Viewer` holds the user, their employee record, their HR scope and everyone who reports to them today, directly or not. A test compares the two functions for every viewer and person in the fixture, so a page and a list can never disagree.

**HR access starts switched off.** Today's HR accounts run hiring. Once employees are in, the same accounts would open everyone's address and date of birth. So Company Admin chooses, per HR user: no employee access, chosen entities and locations, or everyone. This is stricter than the spec's "all, or chosen"; approved by the owner, 2026-12-25.

- Outside someone's access: "not found", the same as an ID that never existed.
- Private details load only when someone presses **Show private details**. That writes the audit entry first; if it cannot be written, nothing is shown.
- Nobody edits their own work details, scope or role (BR-5), Company Admin included.
- HR with any employee access may choose a manager from the whole company, by number and name only (BR-6, the directory exception). The manager's record stays closed.
- Interviewers, viewers and College Admins get no employee pages unless they are also linked to an employee record.

## 4. Changes that must not clash
- **Two people editing:** each save names the version it started from. If it moved, the second person sees the newer record and saves again.
- **Reporting loops:** manager changes in one company run one at a time. The check covers every date on which any manager in the chain changes, so a loop that would appear next month is refused today.
- **Leaving:** blocked while anyone reports to them after their last day (BR-4). The page lists those people with a way to move them together.
- **Retiring a department:** blocked while anyone is in it, today or in a future change.

## 5. Moving in
1. **Upload.** Excel or CSV, up to 5 MB and 5,000 rows. Existing size and zip-bomb checks apply. The file is stored encrypted.
2. **Match columns.** We suggest from the heading and a few sample values. HR picks the heading row, corrects matches and confirms the date order. Saved for next time.
3. **Match words.** "Perm" to permanent, "Blr" to Bengaluru. Missing departments and so on are listed; HR ticks which to create.
4. **Preview.** New, changed, unchanged, missing from the file, and rows with a problem, each with its reason. Bad rows are skipped or fixed in the file.
5. **Confirm.** All of it saves, or none.
6. **Check sheet.** Totals in the file against totals here, by entity, department, location and status, with each difference explained. HR marks it checked.

- After step 2 the stored file is replaced by the matched columns only. Salary, bank and PAN values are gone from then on, and are never logged.
- Anything unfinished is deleted after 7 days by the hourly job that already runs.
- A re-upload matches on employee number. Each imported value is remembered, so we can tell "changed in the old system" from "changed here", and ask only when both changed.
- Undo works until someone changes one of the imported records.
- **Export** writes structure, employees and history as one workbook that the importer reads back. Formula-like cells are written as text. Private details are included only for people the exporter may see in full, and the export is logged.

## 6. Sign-ins
New role `EMPLOYEE`. HR turns on people one by one or in bulk, and downloads their one-time passwords as with students today. **Nothing is emailed** (FR-B23). Existing staff are linked to their record and keep their role.

Someone who once took a test here may already have an account under that email. Emails are unique, so HR is told and either links it or uses another email. Test results stay visible to HR only (FR-B12).

When someone's last day has passed, their sign-in stops on their next click.

## 7. Screens
All use the existing cards, tables, forms and badges.

| Screen | Address | Who |
|---|---|---|
| Employees: search, filters, "as of" date, count | `/console/employees` | HR, Company Admin |
| Employee: work, private details, history, hiring | `/console/employees/[id]` | HR, Company Admin |
| Structure: six short lists | `/console/structure` | HR, Company Admin |
| Move in: the six steps above | `/console/employees/import` | HR with full access, Company Admin |
| Groups: rules with a live preview | `/console/groups` | HR, Company Admin |
| My record | `/my` | Anyone linked |
| My team | `/my/team` | Anyone with reports |
| Directory | `/my/directory` | Anyone employed |

**Employee record**
```
Priya Nair                       Active      [Make a change]
E-0142 · Senior Analyst · Bengaluru          As of [25 Dec 2026]
-----------------------------------------------------------------
 Pune from 1 January 2027 · new manager Arun Shah   [Undo]
-----------------------------------------------------------------
 Work                         | History
 Legal entity   Acme India    | 1 Jan 2027  Location: Bengaluru to Pune
 Department     Risk          |             "Team move" · R. Iyer
 Manager        Meera Rao     | 1 Apr 2026  Grade: G3 to G4
 Grade          G4            |             "Annual review" · R. Iyer
 Joined         12 Jun 2023   | Before 12 Jun 2023: not known here
-----------------------------------------------------------------
 Private details              [Show private details]  This is logged.
```

**Make a change:** what changes, the new value, from when, why. The page states the effect before saving: "From 1 January, Arun Shah sees Priya's record and Meera Rao does not."

**On a phone:** tables become stacked rows, history sits under work, and the change form is one column. The menu gains one "People" group instead of five more links.

**States.** Empty Employees: "No employees yet. Move in from a spreadsheet, or add one person." Every list, form and import step has loading, error and success states.

## 8. Alternatives rejected
- **A full copy of the employee for every change.** Simple to read, but two future changes to different fields overwrite each other.
- **A nightly job that applies changes.** One missed night means wrong access.
- **Six separate structure tables.** Six copies of the same page and rules.
- **Storing status.** It would need a job, and could contradict the dates.
