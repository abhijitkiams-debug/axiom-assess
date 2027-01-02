# SPEC: Candidates with experience, added one by one

Status: Approved
<!-- From the owner's words of 2027-01-02: "Candidates addition seems linked with college. What about experienced candidates. They also need to be catered and seems this use case not covered well. Also how to add candidate one by one". Proposed as release 34. Approved by the owner on 2027-01-02. -->

## 1. Problem
The Candidates page can only take a file, and every row needs an organisation and a roll number. An experienced person has neither. They can be added today, one at a time, but only inside an open job (Openings, the job, Add someone), and nothing on Candidates says so. Until they enter round 1 they are not on Candidates at all. A good person with no job for them yet has no place. A list from an agency has to be typed in.

## 2. User story
As HR or a recruiter, I want one place to add anyone I may hire, student or experienced, one by one or from a file, so that nobody needs a college to be a candidate.

## 3. Scope
**In:** an Add candidate button; experienced people on the Candidates list; people with no job yet; a file of experienced people; the facts one asks an experienced person.
**Out:** walk-in days (queue and token, own spec); reading a resume into fields by AI; job boards; sending email or WhatsApp; field hiring, which keeps its own form; any change to how students are uploaded.

## 4. Requirements
- **FR-1 Add candidate.** A button on Candidates. First question: **Student** or **Experienced**.
- **FR-2 Student, one by one.** Organisation, name, roll number; optional email, branch, batch and job roles. Same rules and same sign-in as one row of today's file.
- **FR-3 Experienced, one by one.** Name; email or phone; how they came to you; the tick that they agreed. Optional: resume, link, note, and FR-4. Then the job: an open job they reach, or **No job yet**. With a job it is exactly today's Add someone.
- **FR-4 Experience.** Total years, current company, current title, current city, notice period in days. All optional. No salary.
- **FR-5 One list.** Candidates shows Students, Experienced or All. Experienced people show from the day they are added, with years, company, job and stage. Filters that only fit students (organisation, branch, batch) show only for students.
- **FR-6 No job yet.** They wait on the same list. **Add to a job** puts them into an open job, with their resume and details, without typing again.
- **FR-7 A file.** Excel or CSV of experienced people, up to 500 rows, into one job or No job yet. The template has FR-3 and FR-4's columns. Nothing is saved before a check screen: new, already here, and refused with the reason.
- **FR-8 From the job.** Add someone in a job stays, with FR-4's fields and a link to the file upload.

## 5. Rules
- **BR-1** No sign-in is made when an experienced person is added. They get one when they enter round 1, as today.
- **BR-2** Same email or phone as somebody here: HR sees who it may be and decides. Nothing is merged by itself. A person who may not see that somebody is told only that the details are in use.
- **BR-3** Who agreed, to which words and when is kept. Somebody with no job is deleted with their resume 12 months after they agreed, unless they join a job before.
- **BR-4** For a file, the one uploading confirms that everyone in it agreed.
- **BR-5** A role sees and adds only what it may today: experienced people need Openings, students need Campus drives or Candidates, and only in the jobs and organisations the person was given. No job yet is seen by those who have all openings. Organisation Admins see students of their own organisation only.
- **BR-6** Resumes stay encrypted, and each opening of one is logged.

## 6. Edge cases
The job closes while the form is open: nothing is lost, they can pick another job or No job yet. The same person twice in one file. A file with a college's columns: told which upload it belongs to. No organisations at all in the company: Student says so, Experienced works. Pressing Add twice adds one. A student applies for an experienced job: one person, shown under both.

## 7. Acceptance
- **AC-1** In a company with no organisations, HR adds an experienced person, with and without a job, and finds them on Candidates.
- **AC-2** HR adds one student without a file; the result is the same as a file with that one row.
- **AC-3** A person waiting with no job goes into a job and to round 1 without anything typed again.
- **AC-4** A file of 500 is checked and saved; a second upload of it adds nobody.
- **AC-5** Another company, an Organisation Admin and a role without Openings see none of them.
- **AC-6** After 12 months with no job, the person and the resume are gone.
- **AC-7** Everything works by keyboard and at 375 px; all existing tests pass.

## 8. For the owner to decide
1. May people wait without a job (No job yet), for 12 months? Assumed yes.
2. Is any fact missing in FR-4? Expected salary is left out: salary is under your answer of 2026-12-30 kept only once it is offered.
