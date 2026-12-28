# DESIGN: Openings

Status: Approved by the owner, 2026-12-28
Spec: [SPEC.md](SPEC.md) (approved 2026-12-28). Plan: [PLAN.md](PLAN.md). New decision: [ADR-009](../../../docs/decisions/ADR-009-openings-run-on-drives.md).

## 1. The idea
**An application is a letter in a tray, not a person in the system.** Anyone can put one in. It becomes a candidate only when HR moves it into round 1. From there it is a hiring drive, and everything that works for drives works for it.

The test room itself does not change. The rule for who may open a test does, by one line, and that line is what we test hardest.

## 2. Data
Every table carries `companyId`, the lock and link checks, like all others.

**Part A, migration `9_openings`**

| Table | Holds |
|---|---|
| `Opening` | Its drive, description, entity, location, department, employment type, places, last day to apply, state, when it first opened and last closed. Title and role stay on the drive, so there is one copy |
| `Application` | Opening, name, email, phone, link, note, source, the consent wording shown and when, a one-time form key, the status link's fingerprint; when moved in, by whom, the account, whether we made that account; when turned down, by whom, reason and note; when withdrawn; the application it duplicates; the date it is deleted |
| `ApplicationFile` | The resume: kind, name, size, fingerprint, encrypted bytes. Apart from the application, so lists never load it |

`Comment` learns to be about an application, until the person has an account (FR-A11). Moving them in hands the comments over to the account. *(Added while building task 7: comments could only be about an account before.)*

`Company` gains permission for its own admin to change its name and address. **Today your company is stored as "Our company" at `/c/home`,** and a public page would show that. Settings gets two boxes, and no job can open until they are filled in.

**Part B, migration `9a_referrals`:** `Referral` (opening, employee, a random code) and the referral on `Application`. The name matters: migrations run in name order, and `10_…` would run before `2_…`.

**States**

```
Opening:      draft -> open <-> paused
                        |          |
                        +-> closed <+     (closed -> open again)

Application:  received --move in--> in the rounds --> selected -> offer
                 |                      |
                 +--> turned down <-----+      (can be undone until closing)
              withdrawn, from anywhere, by the person
```

- **Past its last day, an open job reads as closed to applicants.** Worked out from the date, never stored, like an offer's expiry.
- **A turned-down round decision and a turned-down application are saved together,** with the reason, so the two can't disagree. Undoing one undoes the other.

**What the applicant sees** is worked out in one place, for the status page, the HR list and the referrer.

| Stage | When |
|---|---|
| Received | Not read, or read and not answered |
| In progress | In the rounds, **also while an offer is being prepared or approved** |
| Offer | The offer has been sent to them, accepted, or they joined |
| Not going ahead | Turned down, or their offer was declined, withdrawn or closed |

The second row matters. Offer-and-join promises that nobody can tell an offer exists before it is approved.

## 3. Who sees what

| Person | Openings, applicants | Resume | Can do |
|---|---|---|---|
| Company Admin, HR | All | Yes, logged | Everything, except on people they referred, or themselves (Part B) |
| Interviewer booked for them | That person, on the interview page | Yes, logged | Score |
| On the team of that test | That person, once they have taken it | Yes, logged | As today |
| College Admin | **Nothing** | No | Nothing |
| Applicant | Job, date, stage | No | Withdraw |
| Employee (Part B) | Open jobs, and the name and stage of people they referred | No | Share a link |

**College Admins, the side door.** They see their own students' tests across the console and in exports. If a student applies for a job here, that test would show there and tell the college. One shared condition leaves out attempts made through an opening, and a test lists every place that needs it. A campus test that is also used in an opening still shows for campus students.

## 4. Applying
A public address that takes a file is the riskiest thing here. In order, cheapest check first:
1. **Limits,** before anything is read: 20 an hour from one internet address, 300 an hour for a company. Both high enough for a college lab or a busy launch.
2. **Size,** from the request, before reading it. No more than 20 fields, and 5 files checked at once; past that, "Wait a minute, then press Apply again." (added in review)
3. The job is open, today is not past its last day, consent is ticked, fields are the right length.
4. **The file's type is read from its bytes.** PDFs are opened in the separate worker that letters use: damaged, locked and scripted ones are refused.
5. The opening's row is held, its state checked again, and the application, resume and log are saved together, or none.

- **Pressed twice:** the form carries a random key. The same key gives the same application and the same link.
- **Known email:** nothing about it is checked or said. A second application is simply stored; HR sees them side by side.
- **Status link:** `/c/<company>/application/<code>`. 32 random bytes; we keep only the fingerprint. HR can replace it, and never sees the old one.
- **The page is not indexed** by search engines and sends no address onward. Job pages are indexed.
- **A full disk would stop tests too.** So the Openings page shows how full the database is, warns at 70%, and at 85% stops taking new applications with "Try again later". The disk size is a setting, 5 GB today.

**If this limit is used against us:** someone could fill 300 an hour and block real people for that hour. HR can pause the job, and delete junk in one go. A puzzle for humans can be added if it ever happens.

## 5. Moving into round 1
HR ticks up to 100 people and presses **Move to round 1**. Axiom sorts them first and shows the result before doing anything:

| Found | What happens |
|---|---|
| Nobody has that email | A new candidate account |
| A candidate has it | HR sees who, their college if any, and confirms it is the same person |
| Staff or an employee sign-in has it | Refused, with whose kind of account it is |
| No email (added by hand, phone only) | HR adds one |
| Same person applied twice | HR picks one. The other points to it. Its own status link keeps saying "Received" and can withdraw only itself: anyone can type someone else's email, so a link never speaks for another application (changed after the security review, 2026-12-28) |

- Emails are compared whole and exactly, ignoring only capitals. Never by pattern.
- The rounds must be ready: a published test, or an interview. If a test's window has ended, HR is told first.
- The opening's drive starts running on the first move. HR never needs to know there is a drive.
- Everything for one person is saved together. If person 40 fails, 39 are in and HR sees who isn't.
- HR downloads one file of sign-ins, as for employees, and gets a message to copy. Passwords are kept nowhere else.
- **The resume is not copied.** It stays encrypted with the application, and the candidate page opens it from there. Student resumes are unencrypted today; copying would lose the protection.

## 6. Interviews without Google
Booking gains **Set it yourself**: interviewer, date, time, and a meeting link (https only) if there is one.
- Clashes inside Axiom are still refused. Google is not asked.
- The interviewer sees it under My interviews and scores it when it starts, as today.
- Moving or cancelling it never calls Google. Interviews booked through Google stay as they are.
- Nothing is emailed. HR gets a message to copy.
- No table changes: a booking without a Google event is already allowed.

## 7. Clean-up
Added to the hourly job that exists.

| When | What goes |
|---|---|
| The person withdraws, before the rounds | Application and resume, at once |
| The person withdraws, in the rounds | Resume, phone (also on an account made for this job), link and note, at once. They leave the rounds page and can't get an offer. "Withdrew" and the date stay until the opening's own date |
| 12 months after the job closed | Application, resume, and an account made only for it, with its tests |
| 12 months with nothing happening | The job closes by itself, logged. HR sees a warning in month 11 |

- **The deletion date is fixed when the job first closes.** Opening it again does not extend it for people who applied before.
- **An account goes only if** we made it for an application and it has no offer, no other application, no college, no employee record and no other test. The check and the delete are one step.

## 8. Screens
Existing cards, tables, forms and badges.

| Screen | Address | Who |
|---|---|---|
| Jobs, one job, apply | `/c/<company>/jobs`, `/c/<company>/jobs/<id>` | Anyone |
| Where you stand | `/c/<company>/application/<code>` | Whoever holds the link |
| Openings | `/console/openings` | Company Admin, HR |
| One opening: applicants, details | `/console/openings/[id]` | The same |
| One applicant | `/console/openings/[id]/[applicationId]` | The same |
| Rounds and results | `/console/drives/[id]`, as today, without its college parts | The same |
| Refer someone (Part B) | `/my/refer` | Employees |

```
Accounts Executive · Pune                         Open
2 places, 0 filled · 40 applied     [Copy job address v]
---------------------------------------------------------
 Applicants (40) | Rounds and results | Details
 Stage [Received v]  Source [All v]  [ Search          ]
 [ ] Meera Joshi     28 Dec   LinkedIn   Received
 [ ] Rahul Verma     28 Dec   Naukri     Received
 [x] Sana Khan       27 Dec   Our site   Possible duplicate
---------------------------------------------------------
 1 chosen   [Move to round 1]  [Turn down v]
```

- **Copy job address** offers one for each place it will be posted (`?from=linkedin`), which is how the source is known.
- **Turn down** states its effect: "They'll see 'Not going ahead' on their status page."
- **On a phone** tables become stacked rows. The form is one column, and a failed upload keeps what was typed.
- **The menu** gains Openings, above Drives. Drives lists campus drives only.

**States.** No openings: "No jobs yet. Create one and share its address." No jobs to the public: "No open jobs right now." A closed job's address: "This job is closed", with the others below.

## 9. What existing parts must change

| Part | Change |
|---|---|
| Who is in round 1 | Five places work it out separately today. They become one rule, then learn about applications |
| Round decisions | For an opening, stopping someone asks for a reason and updates the application |
| Drive pages, export, share link | No college columns, filters or comparison for an opening. Campus drives leave openings out |
| College Admin's pages and exports | Section 3's condition |
| Offer form | Filled in from the opening: title, entity, location, department, type |
| Interview booking | Section 6 |
| Candidate page | Shows the application and its resume |
| Sign-in check in front of `/api` | One new public address, for applying |
| Two-company test | Every new page, action, route and table joins it, or it fails |

**Way back.** Both migrations only add. Release 9 keeps running on them, but it does not know who entered by applying: those people would lose their round 1 test, and openings would show as drives without colleges. So once anyone is moved in, fix forward rather than go back.

## 10. Part B
- **A referral link** is the job's address with the employee's code. The page shows "Dev Rao referred you", with **Remove**. The form says Dev will see their name and stage.
- **First referral stands.** HR can correct it, with a reason, logged.
- **Your own application,** by work or personal email or your own sign-in, takes no referral. HR who referred someone, or who is the applicant, can't move, turn down or decide on them. One check guards every action.
- **Numbers** come from the same stage rule as the list, so a number and the list it opens can't differ.
- An employee who leaves no longer shows on the job page. The record keeps who referred.

## 11. Alternatives rejected
- **A puzzle (captcha) on the form from day one.** An outside service that watches applicants, for a problem we don't have yet.
- **A code by email to prove the address.** Right in the end; email is on hold.
- **Changing student resumes to encrypted in this release.** Worth doing, but it touches live data that has nothing to do with openings.
- **Job listings marked up for Google's job search.** Cheap, but it posts your jobs elsewhere, which the spec leaves out. Easy to add when you want it.
