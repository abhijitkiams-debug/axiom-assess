# DESIGN: candidates with experience, added one by one (release 34)

Status: Approved by the owner, 2027-01-02

## 1. What is kept where

| | Today | After |
|---|---|---|
| Student | An account with an organisation | The same |
| Someone in a job | `Application` | The same, plus five facts |
| Someone with no job yet | Nowhere | New: `Prospect`, and `ProspectFile` for the resume |

**Why a table of their own** (ADR-017): an application always has a job. About 30 places rely on it: who may see it, when it is deleted, the rounds, the numbers. Letting it have none would mean checking all of them, and one missed check shows a person to somebody who may not see them.

Migration `9r_prospects`, adding only:
- `Application` and `Prospect`: `years` (0 to 60, one decimal), `company`, `title` (`jobTitle` in the database, so that no query confuses it with the job’s own), `city`, `noticeDays` (0 to 365). All may be empty.
- `Prospect`: name, email, phone, link, note, source, the words they agreed to and when, who added them, `deleteOn`.
- `ProspectFile`: the resume, sealed like an application's (ADR-008).
- Both new tables are locked to their company like every other (ADR-007).

## 2. Who may do what

| | Sees | Adds or changes |
|---|---|---|
| Student | As today | Who may upload students today |
| Someone in a job | Who reaches that job today | Who manages that job today |
| No job yet | HR, Company Admin, a made role with Openings and all jobs | The same, with Openings at Manage |

Organisation Admins, interviewers, viewers, and roles without Openings see only what they see now. Asked on the server by every page and action.

## 3. Screens (existing parts only)

- **Candidates.** Tabs All, Students, Experienced. **Add candidate** at the top; the upload moves from the side of the page to its own page, so the list gets the full width. Students keep their columns and filters. Experienced shows name, years, company, notice, job and stage, or "No job yet". One row per person: with an account, they are one row whatever they applied for. The tick boxes stay for whoever has an account.
- **Add candidate.** Student or Experienced, then only the boxes that kind needs. Someone who may add only one kind doesn't see the question. Experienced ends with the job; "No job yet" is the last choice.
- **Somebody with no job yet** has a page: details, resume, **Add to a job**, edit, delete, and the day they will be deleted.
- **Upload.** Student or Experienced. Experienced: job, file, check, save.
- **Add someone** in a job gets the five facts, and a link to the upload.

Every page has its empty, loading and error state, and works by keyboard.

## 4. How it works

- **Student, one by one** is sent through the code of the file upload as one row, so the rules can't drift apart. The sign-in is shown once, as after an upload.
- **Experienced, with a job** is today's `addByHand`. Without one, the same checks save a `Prospect`.
- **Add to a job** makes the application with their details, resume, words and date, and removes the waiting record, both or neither. It says so if they are already in that job.
- **Already here?** Email without case, and the last ten digits of the phone, against people with no job, people in jobs, accounts and employees. One by one: "This may be …", with **Add anyway**. Whoever may not see that person reads only "These details are already in use here". Two accounts never share an email, as today.
- **The file** uses what other uploads use: kept sealed until saved or cancelled, gone after 7 days. The check lists new, already here (left out unless ticked) and refused with why. Saving works all of it out again. Resumes are not in a file; a link may be.
- **Twice** is once: each opened form carries a key.
- **The wrong file.** A student file put in the experienced upload, or the other way round, is known by its headings. Nothing is read further, and the page says which upload it belongs to.
- **The same person twice in one file:** the first row counts, the later one is refused and says which row it repeats.
- **No organisations yet:** Student says to add an organisation first, with a link for whoever may. Experienced works without any.
- **The job closes while the form is open:** nothing is saved, what was typed stays, and another job or "No job yet" can be chosen.
- **Deleting.** The hourly clean-up removes people with no job 12 months after they agreed. Once in a job, that job's rules count.

The words kept: "Someone in HR added these details, and confirmed that the person agreed to being considered for jobs here and to us keeping them. If they don’t join, it is all deleted: within 12 months of the job closing, or 12 months from that day if they have no job yet." (Changed after the security review: the first wording said "up to 12 months", which isn’t so once they are in a job.)

## 5. Security

Personal details of people with no account. Every read and change is checked on the server, and the two-company test covers the new pages and actions for every role. Each opening of a resume is logged; the log holds no name, email or phone. Formula characters in our template and downloads are made harmless, as today. An entry in docs/SECURITY_REVIEW.md, and a security review before release.

## 6. Risks and the way back

- **The Candidates page changes for everyone.** Students keep the same columns, filters and buttons, one tab away.
- **Speed.** The list joins three kinds of people in one query. Measured with 20,000 students and 5,000 others before release.
- **Going back to release 32:** the added columns and tables may stay, unused. People with no job are then out of sight and not deleted on their day, so the way back first lists how many there are. The migration's undo is refused while there are any.
