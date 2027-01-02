# FEATURE SPECIFICATION

Status: Approved
<!-- Approved by the owner on 2027-01-02. The design, the new ADR and the release each still need the owner's OK. From the owner's words of 2027-01-02: "Create a UMS so that module access can be configurable based on roles within User. Since it will be given to multiple organisations who will use it for both campus drive, walk-in and experienced recruitment. How the user creation should look like". -->

## 1. Feature Name
Roles and users.

## 2. Problem
Axiom has eight roles, fixed in the code. A Company Admin can give somebody a role, but can't say what the role may open. HR gets all of hiring or none of it: nobody can be given campus drives alone. A customer with its own way of working can't change that without us.

## 3. User Stories
- As a Company Admin, I want to choose what each role may open, so that people see their own work and nothing else.
- As a Company Admin, I want to add a person in one step and see what they will get before I save.
- As a campus recruiter, I want a menu with campus work only.

## 4. Words
- **Company**: a customer who uses Axiom. It sees only its own data.
- **Organisation**: a place candidates come from, such as a college (today's College; see `organisations-not-colleges`). Never a customer, so the two are not mixed up.
- **Role**: a name and, for each module, No access, See or Manage.
- **Reach**: whose records a person gets inside those modules. It belongs to the person, not to the role.

## 5. Scope
**In:** roles a Company Admin can change, add and remove; the new Add user and Edit user pages; reach; every page, action and download asking the role.
**Out, each its own piece of work:**
- **A second company.** Its own sign-in address, a Platform Owner who adds companies, support access: already approved as release 4 of `hrms-foundation`, on hold until there is a customer. Needed before anybody outside our company gets in.
- **Walk-ins.** Axiom has no walk-in drive today (registering at the door, a token, a queue). The module appears in the list only once it is built.
- Single sign-on, groups of users, several roles for one person, access that ends by itself.

## 6. Requirements
- **FR-1 Modules.** Campus drives, Openings (experienced hiring), Field hiring, Candidates, Tests and results, Question bank, Interviews, Offers, Joining, Employees, Time and leave, Letters and policies, Assets and desks, Probation, Exits, Users and settings. Walk-ins joins them when built.
- **FR-2 Levels.** No access: not in the menu, and its address says not found. See: read only. Manage: everything the module does today.
- **FR-3 Three things are never part of a module** and have a line of their own, off in a new role: salary offered, personal papers (PAN, Aadhaar, police verification), downloading lists.
- **FR-4 Starter roles.** Company Admin, HR, Campus recruiter, Experienced recruiter, Field recruiter (today's Recruiter), Interviewer, Viewer, Organisation Admin. A company may change them, except Company Admin, and add its own by copying one.
- **FR-5 Add user.** Name, work email, role, reach. Beside it, in plain words, what they will be able to open. Saving shows a temporary password once, to pass on; they choose their own at first sign-in. No email is sent while email is on hold.
- **FR-6 Reach follows the role.** Only the questions that matter are asked:
  - Campus: all organisations, or chosen ones. An Organisation Admin: always exactly one.
  - Openings: all, or only those given to them.
  - Field hiring: all mandates, or only those given to them.
  - Employees: nobody, everyone, or chosen legal entities and locations. It starts at nobody, as today.
  - Interviewer and Viewer: only what they are put on, as today.
- **FR-7 Users list.** Name, role, reach, last sign-in, status. Search, and filter by role.
- **FR-8 A change works at the person's next click,** without signing in again.
- **FR-9** Every change to a role or a user is in the log: who, what, before and after.

## 7. Business Rules
- **BR-1** On the day of the release nobody gains or loses anything. Everyone moves to the starter role that matches their role today.
- **BR-2** Only a Company Admin makes users and roles. That right can't be given to another role, so nobody can raise their own access.
- **BR-3** Nobody changes their own role or reach. There is always at least one active Company Admin.
- **BR-4** Hiding the menu is not protection. The server asks the role each time.
- **BR-5** A role gives no approval. Who approves an offer, leave or an exit is decided as today.
- **BR-6** A manager's view of their team, and a person's own record, don't come from a role and stay as they are. Candidates and employees without a role are not on this page.
- **BR-7** Harassment cases stay with the people named for them. No role opens them.
- **BR-8** Roles belong to one company. No company sees or uses another's.

## 8. Edge Cases
- A role in use can't be removed. The page says how many people have it.
- A change to a role touches several people: before saving, the page says how many.
- The email is already an employee's sign-in: that account gets the role, as today. Already a candidate's or a user's: refused.
- Manage for Offers without Candidates: the page adds See for what a module needs, and says so.
- A chosen organisation or location is retired: the person keeps its past records and nothing new.
- Two admins save the same role at once: the second is told and loses nothing typed.

## 9. Acceptance Criteria
- **AC-1** For every page, action and download a test tries No access, See and Manage. One without a module fails the test.
- **AC-2** Before and after the release each of today's roles opens exactly the same addresses.
- **AC-3** A Campus recruiter with one chosen organisation can't read a candidate of another: not by list, search, address or download.
- **AC-4** A person whose role loses a module gets "not found" at the next click.
- **AC-5** Add user works by keyboard and at 375 px.
- **AC-6** A security review finds nothing serious open.

## 10. Risk
This changes the check in front of every page, in about 400 places. A mistake opens records to the wrong person. So it goes live by itself, with AC-2 as the gate. The ADR that chose fixed roles (ADR-003) is replaced by a new one, which the owner approves with the design.

## 11. Order
1. Release 31, built and waiting for the owner's OK.
2. Release 32, "Organisation" instead of "College", so the new pages start with the right word.
3. This, as one release.
4. The second company (release 4 of `hrms-foundation`).
5. Walk-ins, with its own spec.
